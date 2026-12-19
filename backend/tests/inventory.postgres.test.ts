import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import type {AuthUser} from '../src/modules/auth/domain/User.js';
import {InventoryControlService} from '../src/modules/inventory/application/InventoryControlService.js';
import {PrismaInventoryControl} from '../src/modules/inventory/infrastructure/PrismaInventoryControl.js';
import {disconnectPrismaClient,getPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';

const url=process.env.INVENTORY_IT_DATABASE_URL??process.env.RECEIPTS_IT_DATABASE_URL;
describe.skipIf(!url)('PostgreSQL: apertura, conteos y mermas de inventario',()=>{
  const fixture='INV-'+randomUUID().slice(0,10);
  let db:ReturnType<typeof getPrismaClient>,svc:InventoryControlService,actor:AuthUser,other:AuthUser,otherBranch:string;
  const products:string[]=[];
  beforeAll(async()=>{
    db=getPrismaClient(url);svc=new InventoryControlService(new PrismaInventoryControl(db));
    const [seed]=await db.$queryRaw<{id:string;branch:string;business:string;actorName:string}[]>`
      SELECT u.id::text,u.branch_id::text AS branch,b.business_id::text AS business,u.name||' '||u.last_name AS "actorName"
      FROM users u JOIN branches b ON b.id=u.branch_id WHERE u.username='almacenero'`;
    if(!seed)throw new Error('Falta el usuario almacenero de pruebas.');
    actor={id:seed.id,branchId:seed.branch,username:'almacenero',fullName:seed.actorName,role:'ALMACENERO',branchName:'',permissions:['inventory:read','inventory:write']};
    const [created]=await db.$queryRaw<{id:string}[]>`INSERT INTO branches(business_id,code,name,address)
      VALUES(${seed.business}::bigint,${fixture},${fixture},'Prueba') RETURNING id::text`;
    otherBranch=created!.id;
    const [otherUser]=await db.$queryRaw<{id:string}[]>`INSERT INTO users(branch_id,role_id,username,name,last_name,password_hash)
      SELECT ${otherBranch}::bigint,role_id,${fixture.toLowerCase()},'Operador','QA',password_hash FROM users
      WHERE id=${actor.id}::bigint RETURNING id::text`;
    other={...actor,id:otherUser!.id,username:fixture.toLowerCase(),fullName:'Operador QA',branchId:otherBranch};
  });
  afterAll(async()=>{
    if(!db)return;
    await db.$transaction(async tx=>{
      await tx.$executeRaw`DELETE FROM inventory_movements m USING inventories i WHERE m.inventory_id=i.id AND i.product_id=ANY(${products}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM batches b USING inventories i WHERE b.inventory_id=i.id AND i.product_id=ANY(${products}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM inventories WHERE product_id=ANY(${products}::text[]::bigint[])`;
      await tx.$executeRaw`DELETE FROM products WHERE id=ANY(${products}::text[]::bigint[])`;
      if(otherBranch){
        await tx.$executeRaw`DELETE FROM users WHERE branch_id=${otherBranch}::bigint`;
        await tx.$executeRaw`DELETE FROM branches WHERE id=${otherBranch}::bigint`;
      }
    });
    await disconnectPrismaClient();
  });
  async function product(suffix:string,tracked=false,unit='NIU'){
    const [row]=await db.$queryRaw<{id:string}[]>`INSERT INTO products(category_id,code,name,sale_price,tracks_expiration,unit_of_measure)
      SELECT id,${fixture+suffix},${fixture+suffix},5,${tracked},${unit} FROM categories ORDER BY id LIMIT 1 RETURNING id::text`;
    products.push(row!.id);return row!.id;
  }
  async function apply(input:object,user=actor){
    const preview=await svc.preview(user,input);
    return svc.apply(user,{...input,expected:preview.expected});
  }
  const initial=(id:string,quantity='10',unitCost='3.2700')=>({productId:id,operation:'initial',quantity,unitCost});
  const count=(id:string,quantity:string,batchId?:string)=>({productId:id,operation:'count',lines:[{quantity,batchId}]});

  it('previsualizar o cancelar no escribe; dos aperturas concurrentes solo crean un movimiento',async()=>{
    const id=await product('apertura');
    const input=initial(id), preview=await svc.preview(actor,input);
    expect(preview).toMatchObject({type:'ENTRADA',reason:'INVENTARIO_INICIAL',before:'0.000',after:'10.000',costAfter:'3.2700'});
    expect(await svc.detail(actor,id)).toMatchObject({snapshot:{id:null,stock:'0.000'},history:[]});
    const attempts=await Promise.allSettled([svc.apply(actor,{...input,expected:preview.expected}),svc.apply(actor,{...input,expected:preview.expected})]);
    expect(attempts.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    expect(attempts.find(x=>x.status==='rejected')).toMatchObject({reason:{code:'INVENTORY_STALE_PREVIEW',statusCode:409}});
    const result=await svc.detail(actor,id);
    expect(result.snapshot).toMatchObject({stock:'10.000',averageCost:'3.2700'});
    expect(result.history).toMatchObject([{type:'ENTRADA',reason:'INVENTARIO_INICIAL',quantity:'10.000',unitCost:'3.2700',actor:actor.fullName}]);
    await expect(svc.preview(actor,input)).rejects.toMatchObject({code:'INVENTORY_ALREADY_INITIALIZED'});
    expect(await svc.detail(other,id)).toMatchObject({snapshot:{id:null,stock:'0.000'},history:[]});
  });

  it('convierte conteos físicos en ajustes con signo; cambia stock y conserva costo',async()=>{
    const id=await product('conteos');
    await apply(initial(id));
    await apply(count(id,'12'));
    await apply(count(id,'6'));
    await expect(svc.preview(actor,count(id,'6'))).rejects.toMatchObject({code:'INVENTORY_NO_DIFFERENCE'});
    await expect(svc.preview(actor,count(id,'2.5'))).rejects.toMatchObject({code:'INVENTORY_INVALID_QUANTITY'});
    const result=await svc.detail(actor,id);
    expect(result.snapshot).toMatchObject({stock:'6.000',averageCost:'3.2700'});
    expect(result.history.slice(0,2)).toMatchObject([
      {reason:'DIFERENCIA_CONTEO',type:'AJUSTE',quantity:'-6.000',unitCost:'3.2700'},
      {reason:'DIFERENCIA_CONTEO',type:'AJUSTE',quantity:'2.000',unitCost:'3.2700'},
    ]);
    expect((await svc.detail(actor,id,result.history[0]!.id)).history).toHaveLength(2);
  });

  it('controla lotes por sucursal y mantiene la suma de lotes al contar y retirar mermas',async()=>{
    const id=await product('lotes',true);
    const form={productId:id,operation:'initial',unitCost:'2.3456',lots:[
      {code:'VENCIDO',expirationDate:'2000-01-01',quantity:'3'},
      {code:'VIGENTE',expirationDate:'2099-12-31',quantity:'5'},
    ]};
    await expect(svc.preview(actor,initial(id))).rejects.toMatchObject({code:'INVENTORY_INVALID_LOT'});
    await apply(form);
    const prev=(await svc.detail(actor,id)).snapshot;
    expect(prev).toMatchObject({stock:'8.000',averageCost:'2.3456',lots:[{code:'VENCIDO',quantity:'3.000'},{code:'VIGENTE',quantity:'5.000'}]});
    const [expired,fresh]=prev.lots;
    const same=await svc.preview(actor,count(id,'4',fresh!.id));
    const adjustment={productId:id,operation:'count',lines:[{quantity:'2',batchId:expired!.id},{quantity:'6',batchId:fresh!.id}]};
    const neutral=await apply(adjustment);
    expect(neutral.plan.after).toBe('8.000');
    expect(neutral.plan.lines.map(line=>line.movementQuantity)).toEqual(['-1.000','1.000']);
    // La versión detecta el cambio aunque la cantidad total terminara igual.
    await expect(svc.apply(actor,{...count(id,'4',fresh!.id),expected:same.expected})).rejects.toMatchObject({code:'INVENTORY_STALE_PREVIEW'});
    const loss=(operation:string,batchId:string,quantity:string)=>({productId:id,operation,lines:[{batchId,quantity}]});
    await expect(svc.preview(actor,loss('expired',fresh!.id,'1'))).rejects.toMatchObject({code:'INVENTORY_LOT_NOT_EXPIRED'});
    await expect(svc.preview(actor,loss('damaged',fresh!.id,'7'))).rejects.toMatchObject({code:'INVENTORY_INSUFFICIENT_STOCK'});
    await apply(loss('expired',expired!.id,'2'));
    await apply(loss('damaged',fresh!.id,'1'));
    await apply(form,other);
    await expect(svc.preview(other,count(id,'1',expired!.id))).rejects.toMatchObject({code:'INVENTORY_INVALID_LOT'});
    const final=await svc.detail(actor,id);
    expect(final.snapshot).toMatchObject({stock:'5.000',averageCost:'2.3456',lots:[{code:'VENCIDO',quantity:'0.000'},{code:'VIGENTE',quantity:'5.000'}]});
    expect(final.history.slice(0,2)).toMatchObject([
      {reason:'MERMA_ROTURA',type:'SALIDA',quantity:'1.000',batchCode:'VIGENTE',unitCost:'2.3456'},
      {reason:'MERMA_VENCIMIENTO',type:'SALIDA',quantity:'2.000',batchCode:'VENCIDO',unitCost:'2.3456'},
    ]);
    expect((await svc.detail(other,id)).snapshot.stock).toBe('8.000');
  });

  it('revierte existencias si PostgreSQL rechaza la escritura del movimiento',async()=>{
    const id=await product('rollback',true);
    const input={productId:id,operation:'initial',unitCost:'2.2',lots:[{code:'QA',expirationDate:'2099-12-31',quantity:'5'}]};
    const preview=await svc.preview(actor,input);
    // Fuerza fallo de FK en el adaptador, después de preparar inventario/lote.
    await expect(svc.apply({...actor,id:'9223372036854775807'},{...input,expected:preview.expected})).rejects.toThrow();
    expect(await svc.detail(actor,id)).toMatchObject({snapshot:{id:null,stock:'0.000',lots:[]},history:[]});
    expect((await apply(input)).plan.after).toBe('5.000');
  });

  it('rechaza límites agregados de inventario y balances no conciliados',async()=>{
    const id=await product('limites',true,'KGM');
    const input={productId:id,operation:'initial',unitCost:'9999999999.9999',lots:[
      {code:'X',expirationDate:'2099-12-31',quantity:'9999.998'},
      {code:'Y',expirationDate:'2099-12-31',quantity:'0.002'},
    ]};
    await expect(svc.preview(actor,input)).rejects.toMatchObject({code:'INVENTORY_STOCK_LIMIT'});
    await apply({...input,lots:[{...input.lots[0],quantity:'2.125'}]});
    await db.$executeRaw`UPDATE inventories SET quantity_on_hand=3 WHERE branch_id=${actor.branchId}::bigint AND product_id=${id}::bigint`;
    const snapshot=(await svc.detail(actor,id)).snapshot;
    await expect(svc.preview(actor,count(id,'2.125',snapshot.lots[0]!.id))).rejects.toMatchObject({code:'INVENTORY_LOT_BALANCE_MISMATCH'});
  });
});
