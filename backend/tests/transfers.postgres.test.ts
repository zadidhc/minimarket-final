/** Requires an isolated PostgreSQL database with the existing schema and seeds. */
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import type {AuthUser} from '../src/modules/auth/domain/User.js';
import {TransferService} from '../src/modules/transfers/application/TransferService.js';
import {PrismaTransfers} from '../src/modules/transfers/infrastructure/PrismaTransfers.js';
import {disconnectPrismaClient,getPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';

import {StockReceiptService} from '../src/modules/procurement/application/use-cases/StockReceiptService.js';
import {PrismaStockReceiptRepository} from '../src/modules/procurement/infrastructure/persistence/PrismaStockReceiptRepository.js';
import {PrismaTransactionManager} from '../src/shared/infrastructure/prisma/PrismaTransactionManager.js';
import type {TransactionContext} from '../src/shared/application/ports/TransactionPort.js';

const url=process.env.TRANSFERS_IT_DATABASE_URL;
describe.skipIf(!url)('PostgreSQL: transferencias entre sucursales',()=>{
  const fixture='TR-'+randomUUID().slice(0,12);
  let db:ReturnType<typeof getPrismaClient>,svc:TransferService,from:AuthUser,to:AuthUser,admin:AuthUser;
  let business='',foreign='',plain='',tracked='',lot='',foreignBusiness='';
  const branches:string[]=[];
  const tempProducts:string[]=[];
  let supplierId='';
  const temporaryProduct=async(suffix:string,tracksExpiration:boolean)=>{
    const [product]=await db.$queryRaw<{id:string}[]>`
      INSERT INTO products(category_id,code,name,sale_price,tracks_expiration)
      SELECT category_id,${fixture+suffix},${fixture+suffix},1,${tracksExpiration}
      FROM products WHERE id=${plain}::bigint RETURNING id::text`;
    tempProducts.push(product!.id);return product!.id;
  };
  const receipt=(tx=new PrismaTransactionManager(db))=>new StockReceiptService(new PrismaStockReceiptRepository(db),tx);
  const stockIn=(productId:string,quantity:number,unitCost:number,batchCode?:string)=>
    ({supplierId,notes:fixture,items:[{productId,quantity,unitCost,...(batchCode?{batchCode,expirationDate:'2099-12-31'}:{})}]});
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
    supplierId=(await db.$queryRaw<{id:string}[]>`SELECT id::text FROM suppliers LIMIT 1`)[0]!.id;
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
      await tx.$executeRaw`DELETE FROM inventory_movements WHERE stock_receipt_item_id IN (
        SELECT i.id FROM stock_receipt_items i JOIN stock_receipts r ON r.id=i.stock_receipt_id WHERE r.notes=${fixture})`;
      await tx.$executeRaw`DELETE FROM stock_receipt_items WHERE stock_receipt_id IN (SELECT id FROM stock_receipts WHERE notes=${fixture})`;
      await tx.$executeRaw`DELETE FROM stock_receipts WHERE notes=${fixture}`;
      await tx.$executeRaw`DELETE FROM batches b USING inventories i WHERE b.inventory_id=i.id AND i.branch_id=ANY(${branches}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM inventories WHERE branch_id=ANY(${branches}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM products WHERE id=ANY(${tempProducts}::text[]::bigint[])`;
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
    try {
      await expect(svc.save(admin,{...draft(),destinationBranchId:foreign})).rejects.toMatchObject({code:'TRANSFER_BRANCH_UNAVAILABLE'});
      await expect(svc.save(to,draft())).rejects.toMatchObject({code:'TRANSFER_FORBIDDEN_BRANCH'});
      await expect(svc.save(from,draft([product(),product()]))).rejects.toMatchObject({code:'TRANSFER_DUPLICATE_LINE'});
      const [otherLot]=await db.$queryRaw<{id:string}[]>`SELECT b.id::text FROM batches b JOIN inventories i ON i.id=b.inventory_id
        WHERE i.branch_id=${to.branchId}::bigint AND i.product_id=${tracked}::bigint`;
      await expect(svc.save(from,draft([{productId:tracked,batchId:otherLot!.id,quantity:'1'}]))).rejects.toMatchObject({code:'TRANSFER_BATCH_INVALID'});
      const entry=await svc.save(from,draft());
      expect((await svc.list({...admin,branchId:foreign})).items).toEqual([]);
      await expect(svc.detail({...admin,branchId:foreign},entry.id)).rejects.toMatchObject({statusCode:404});
      await svc.action(from,entry.id,'cancel');
    } finally {
      await db.$executeRaw`DELETE FROM branches WHERE id=${foreign}::bigint`;
      await db.$executeRaw`DELETE FROM businesses WHERE id=${foreignBusiness}::bigint`;
      foreignBusiness='';
    }
  });

  it('no aplica ingresos parciales cuando el destino alcanza el límite y permite reintentar',async()=>{
    const entry=await svc.save(from,draft([{productId:plain,quantity:'1'},{productId:tracked,batchId:lot,quantity:'1'}]));
    await svc.action(from,entry.id,'dispatch');
    const beforePlain=await stock(to.branchId,plain);
    const beforeTracked=await stock(to.branchId,tracked);
    await db.$executeRaw`UPDATE inventories SET quantity_on_hand=9999.999
      WHERE branch_id=${to.branchId}::bigint AND product_id=${tracked}::bigint`;
    try {
      await expect(svc.action(to,entry.id,'receive')).rejects.toMatchObject({code:'TRANSFER_DESTINATION_LIMIT',statusCode:409});
      expect((await svc.detail(to,entry.id)).status).toBe('EN_TRANSITO');
      expect(await stock(to.branchId,plain)).toEqual(beforePlain);
      expect((await movements(entry.id)).map(m=>m.type)).toEqual(['SALIDA','SALIDA']);
    } finally {
      await db.$executeRaw`UPDATE inventories SET quantity_on_hand=${beforeTracked!.stock}::numeric
        WHERE branch_id=${to.branchId}::bigint AND product_id=${tracked}::bigint`;
    }
    expect((await svc.action(to,entry.id,'receive')).status).toBe('RECIBIDA');
    expect((await movements(entry.id)).map(m=>m.type)).toEqual(['SALIDA','SALIDA','ENTRADA','ENTRADA']);
    expect(Number((await stock(to.branchId,plain))?.stock)-Number(beforePlain?.stock)).toBe(1);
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
  it('reconstruye el costo de una recepción posterior igual al saldo real de una transferencia multilote',async()=>{
    const productId=await temporaryProduct('multilote',true);
    const receiving=receipt();
    for(const [q,b] of [[2,'origen-1'],[1,'origen-2']] as const){
      const entry=await receiving.create(from,stockIn(productId,q,0.0003,b));
      await receiving.confirm(from,entry.id);
    }
    const opening=await receiving.create(to,stockIn(productId,1,0.0001,'destino-inicial'));
    await receiving.confirm(to,opening.id);
    const batches=(await svc.options(from)).batches.filter(row=>row.productId===productId);
    const transfer=await svc.save(from,draft(batches.map(b=>({productId,batchId:b.id,quantity:String(Number(b.stock))}))));
    await svc.action(from,transfer.id,'dispatch');
    await svc.action(to,transfer.id,'receive');
    expect(await stock(to.branchId,productId)).toEqual({stock:'4.000',cost:'0.0003'});
    const next=await receiving.create(to,stockIn(productId,1,1,'destino-posterior'));
    const received=await receiving.confirm(to,next.id);
    expect(received.items[0]?.impact).toMatchObject({stockBefore:'4.000',costBefore:'0.0003'});
    expect((await receiving.get(to,next.id)).items[0]?.impact).toEqual(received.items[0]?.impact);
  });

  it('reconstruye el orden efectivo cuando una transacción que empezó primero confirma después',async()=>{
    const productId=await temporaryProduct('orden',false);
    const receiving=receipt(), first=await receiving.create(to,stockIn(productId,1,2)), second=await receiving.create(to,stockIn(productId,1,6));
    const signal=Promise.withResolvers<void>(), resume=Promise.withResolvers<void>();
    const delayed=new StockReceiptService(new PrismaStockReceiptRepository(db),{
      run:<T>(work:(tx:TransactionContext)=>Promise<T>)=>db.$transaction(async tx=>{
        await tx.$queryRaw`SELECT now() AS opened`;
        signal.resolve();await resume.promise;
        return work(tx);
      }),
    });
    const late=delayed.confirm(to,second.id);
    await signal.promise;
    try { await receiving.confirm(to,first.id); }
    finally { resume.resolve(); }
    const confirmed=await late;
    expect(await stock(to.branchId,productId)).toEqual({stock:'2.000',cost:'4.0000'});
    expect(confirmed.items[0]?.impact).toEqual({stockBefore:'1.000',stockAfter:'2.000',costBefore:'2.0000',costAfter:'4.0000'});
  });
  it('serializa dos transferencias diferentes que compiten por las mismas existencias',async()=>{
    const productId=await temporaryProduct('contencion',false);
    const receiving=receipt();
    const entry=await receiving.create(from,stockIn(productId,10,2.75));
    await receiving.confirm(from,entry.id);
    const transferA=await svc.save(from,draft([{productId,quantity:'7'}]));
    const transferB=await svc.save(from,draft([{productId,quantity:'7'}]));
    const results=await Promise.allSettled([transferA,transferB].map(x=>svc.action(from,x.id,'dispatch')));
    expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    expect(results.find(x=>x.status==='rejected')).toMatchObject({reason:{code:'TRANSFER_INSUFFICIENT_STOCK',statusCode:409}});
    expect(await stock(from.branchId,productId)).toEqual({stock:'3.000',cost:'2.7500'});
    expect(await stock(to.branchId,productId)).toBeUndefined();
    const [movesA,movesB]=await Promise.all([movements(transferA.id),movements(transferB.id)]);
    expect([...movesA,...movesB]).toMatchObject([{branch:from.branchId,type:'SALIDA',quantity:'7.000',cost:'2.7500'}]);
    expect((await Promise.all([transferA,transferB].map(x=>svc.detail(from,x.id)))).map(x=>x.status).sort()).toEqual(['EN_TRANSITO','PENDIENTE']);
  });
});
