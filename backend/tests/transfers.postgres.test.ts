/** Requires an isolated PostgreSQL database with the existing schema and seeds. */
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import type {AuthUser} from '../src/modules/auth/domain/User.js';
import {TransferService} from '../src/modules/transfers/application/TransferService.js';
import {PrismaTransfers} from '../src/modules/transfers/infrastructure/PrismaTransfers.js';
import {disconnectPrismaClient,getPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';

const url=process.env.TRANSFERS_IT_DATABASE_URL;
describe.skipIf(!url)('PostgreSQL: transferencias entre sucursales',()=>{
  const fixture='TR-'+randomUUID().slice(0,12);
  let db:ReturnType<typeof getPrismaClient>,svc:TransferService,from:AuthUser,to:AuthUser,admin:AuthUser;
  let business='',foreign='',plain='',tracked='',lot='',foreignBusiness='';
  const branches:string[]=[];
  const product=()=>({productId:plain,quantity:'2'});
  const draft=(items:object[]=[product()])=>({originBranchId:from.branchId,destinationBranchId:to.branchId,reason:'Reposición',notes:fixture,items});
  const stock=async(branch:string,productId:string)=>(await db.$queryRaw<{stock:string;cost:string}[]>`
    SELECT quantity_on_hand::text AS stock,average_unit_cost::text AS cost FROM inventories
    WHERE branch_id=${branch}::bigint AND product_id=${productId}::bigint`)[0];
  const movements=(transfer:string)=>db.$queryRaw<{type:string;cost:string;quantity:string;branch:string;batch:string|null;actor:string}[]>`
    SELECT m.movement_type AS type,m.unit_cost::text AS cost,m.quantity::text,i.branch_id::text AS branch,
      m.batch_id::text AS batch,m.user_id::text AS actor FROM inventory_movements m JOIN inventories i ON i.id=m.inventory_id
    JOIN stock_transfer_items l ON l.id=m.stock_transfer_item_id WHERE l.stock_transfer_id=${transfer}::bigint ORDER BY m.id`;
  const qty=async(id:string)=>(await db.$queryRaw<{q:string}[]>`SELECT quantity_available::text AS q FROM batches WHERE id=${id}::bigint`)[0]?.q;
  beforeAll(async()=>{
    db=getPrismaClient(url);
    svc=new TransferService(new PrismaTransfers(db));
    const [base]=await db.$queryRaw<{id:string;business:string;branch:string}[]>`
      SELECT u.id::text,b.id::text AS business,u.branch_id::text AS branch FROM users u JOIN branches s ON s.id=u.branch_id
      JOIN businesses b ON b.id=s.business_id WHERE u.username='admin'`;
    if(!base)throw new Error('Falta seed de administrador.');
    business=base.business;
    foreignBusiness=(await db.$queryRaw<{id:string}[]>`INSERT INTO businesses(trade_name,legal_name,ruc,tax_regime)
      VALUES(${fixture},${fixture},${String(Date.now()).slice(-11)},'GENERAL') RETURNING id::text`)[0]!.id;
    for(const [label,org] of [['A',business],['B',business],['C',foreignBusiness]] as const){
      branches.push((await db.$queryRaw<{id:string}[]>`INSERT INTO branches(business_id,code,name,address)
        VALUES(${org}::bigint,${fixture+label},${fixture+label},'Prueba') RETURNING id::text`)[0]!.id);
    }
    foreign=branches[2]!;
    admin={id:base.id,branchId:base.branch,username:'admin',fullName:'Admin',role:'ADMINISTRADOR',branchName:'',permissions:['inventory:read','inventory:write']};
    const baseWarehouse=(await db.$queryRaw<{role:string;hash:string}[]>`SELECT role_id::text AS role,password_hash AS hash FROM users WHERE username='almacenero'`)[0]!;
    const createWarehouse=async(branch:string,suffix:string):Promise<AuthUser>=>{
      const username=(fixture+suffix).toLowerCase();
      const [row]=await db.$queryRaw<{id:string}[]>`INSERT INTO users(branch_id,role_id,username,name,last_name,password_hash)
        VALUES(${branch}::bigint,${baseWarehouse.role}::bigint,${username},'Prueba','Transferencia',${baseWarehouse.hash}) RETURNING id::text`;
      return {...admin,id:row!.id,branchId:branch,role:'ALMACENERO',username};
    };
    from=await createWarehouse(branches[0]!,'-a');
    to=await createWarehouse(branches[1]!,'-b');
    plain=(await db.$queryRaw<{id:string}[]>`SELECT id::text FROM products WHERE NOT tracks_expiration ORDER BY id LIMIT 1`)[0]!.id;
    tracked=(await db.$queryRaw<{id:string}[]>`SELECT id::text FROM products WHERE tracks_expiration ORDER BY id LIMIT 1`)[0]!.id;
    for(const branch of [from.branchId,to.branchId]){
      for(const id of [plain,tracked]){
        const [inv]=await db.$queryRaw<{id:string}[]>`INSERT INTO inventories(branch_id,product_id,quantity_on_hand,average_unit_cost)
          VALUES(${branch}::bigint,${id}::bigint,10,${branch===from.branchId?4:8}) RETURNING id::text`;
        if(id===tracked){
          const [batch]=await db.$queryRaw<{id:string}[]>`INSERT INTO batches(inventory_id,batch_code,expiration_date,quantity_available)
            VALUES(${inv!.id}::bigint,${fixture},'2099-12-31',10) RETURNING id::text`;
          if(branch===from.branchId)lot=batch!.id;
        }
      }
    }
  });
  afterAll(async()=>{
    if(!db)return;
    await db.$transaction(async tx=>{
      await tx.$executeRaw`DELETE FROM inventory_movements WHERE stock_transfer_item_id IN (
        SELECT i.id FROM stock_transfer_items i JOIN stock_transfers t ON t.id=i.stock_transfer_id WHERE t.notes=${fixture})`;
      await tx.$executeRaw`DELETE FROM stock_transfer_items WHERE stock_transfer_id IN (SELECT id FROM stock_transfers WHERE notes=${fixture})`;
      await tx.$executeRaw`DELETE FROM stock_transfers WHERE notes=${fixture}`;
      await tx.$executeRaw`DELETE FROM batches b USING inventories i WHERE b.inventory_id=i.id AND i.branch_id=ANY(${branches}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM inventories WHERE branch_id=ANY(${branches}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM users WHERE branch_id=ANY(${branches}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM branches WHERE id=ANY(${branches}::text[]::bigint[])`;
      if(foreignBusiness)await tx.$executeRaw`DELETE FROM businesses WHERE id=${foreignBusiness}::bigint`;
    });
    await disconnectPrismaClient();
  });

  it('mueve dos líneas con/ sin lote una sola vez; destino toma el costo histórico de salida',async()=>{
    const dto=draft([product(),{productId:tracked,batchId:lot,quantity:'5'}]);
    const transfer=await svc.save(from,dto);
    expect(transfer.status).toBe('PENDIENTE');
    expect(await movements(transfer.id)).toEqual([]);
    expect((await stock(from.branchId,tracked))?.stock).toBe('10.000');
    await expect(svc.action(to,transfer.id,'dispatch')).rejects.toMatchObject({statusCode:403});
    const outbound=await Promise.allSettled([svc.action(from,transfer.id,'dispatch'),svc.action(from,transfer.id,'dispatch')]);
    expect(outbound.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    expect(outbound.find(x=>x.status==='rejected')).toMatchObject({reason:{statusCode:409}});
    expect(await qty(lot)).toBe('5.000');
    expect(await stock(to.branchId,tracked)).toEqual({stock:'10.000',cost:'8.0000'});
    await expect(svc.action(from,transfer.id,'cancel')).rejects.toMatchObject({statusCode:409});
    await expect(svc.action(from,transfer.id,'receive')).rejects.toMatchObject({statusCode:403});
    await db.$executeRaw`UPDATE inventories SET average_unit_cost=9 WHERE branch_id=${from.branchId}::bigint AND product_id=${tracked}::bigint`;
    const inbound=await Promise.allSettled([svc.action(to,transfer.id,'receive'),svc.action(to,transfer.id,'receive')]);
    expect(inbound.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    expect(inbound.find(x=>x.status==='rejected')).toMatchObject({reason:{statusCode:409}});
    const all=await movements(transfer.id);
    expect(all.map(x=>x.type)).toEqual(['SALIDA','SALIDA','ENTRADA','ENTRADA']);
    const inboundLot=all.find(x=>x.type==='ENTRADA'&&x.batch!==null);
    expect(inboundLot).toMatchObject({cost:'4.0000',quantity:'5.000',branch:to.branchId,actor:to.id});
    expect(await qty(inboundLot!.batch!)).toBe('15.000');
    expect(await stock(to.branchId,tracked)).toEqual({stock:'15.000',cost:'6.6667'});
    expect((await svc.detail(admin,transfer.id)).status).toBe('RECIBIDA');
  });

  it('rechaza lote ajeno, cantidades duplicadas y sucursal de otro negocio',async()=>{
    await expect(svc.save(admin,{...draft(),destinationBranchId:foreign})).rejects.toMatchObject({code:'TRANSFER_BRANCH_UNAVAILABLE'});
    await expect(svc.save(to,draft())).rejects.toMatchObject({code:'TRANSFER_FORBIDDEN_BRANCH'});
    await expect(svc.save(from,draft([product(),product()]))).rejects.toMatchObject({code:'TRANSFER_DUPLICATE_LINE'});
    const [otherLot]=await db.$queryRaw<{id:string}[]>`SELECT b.id::text FROM batches b JOIN inventories i ON i.id=b.inventory_id
      WHERE i.branch_id=${to.branchId}::bigint AND i.product_id=${tracked}::bigint`;
    await expect(svc.save(from,draft([{productId:tracked,batchId:otherLot!.id,quantity:'1'}]))).rejects.toMatchObject({code:'TRANSFER_BATCH_INVALID'});
  });

  it('revierte todas las líneas si falla un saldo y permite editar/cancelar el borrador',async()=>{
    const transfer=await svc.save(from,draft([product(),{productId:tracked,batchId:lot,quantity:'999'}]));
    const before=await stock(from.branchId,plain);
    await expect(svc.action(from,transfer.id,'dispatch')).rejects.toMatchObject({statusCode:409});
    expect(await stock(from.branchId,plain)).toEqual(before);
    expect(await movements(transfer.id)).toEqual([]);
    expect((await svc.detail(from,transfer.id)).status).toBe('PENDIENTE');
    const edited=await svc.save(from,draft([product()]),transfer.id);
    expect(edited.items).toHaveLength(1);
    expect((await svc.action(from,transfer.id,'cancel')).status).toBe('CANCELADA');
    expect(await movements(transfer.id)).toEqual([]);
    await expect(svc.action(from,transfer.id,'dispatch')).rejects.toMatchObject({statusCode:409});
  });
});
