import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {Client} from 'pg';
import {createApp} from '../src/app.js';
import {getPrismaClient,disconnectPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';
import type {SaleDetail} from '../src/modules/sales/domain/Sale.js';

const url=process.env.SALES_IT_DATABASE_URL;
const password=process.env.DEV_SEED_PASSWORD;
const run=Boolean(url&&password);
const suite=run?describe:describe.skip;

suite('POS (HTTP real + PostgreSQL: ejecutar solo contra una base aislada y con seeds)',()=>{
  let db:Client,server:Server,origin:string,shift:string,branch:string,cashier:string,untracked:string,tracked:string,token:string,adminToken:string;
  let invTracked:string,invUntracked:string,ruc:string;
  let originalPersistence:string|undefined;
  let originalUrl:string|undefined;
  let originalSecret:string|undefined;
  async function req<T=unknown>(path:string,options:{method?:string;body?:unknown;as?:string}={}){
    const response=await fetch(origin+'/api'+path,{method:options.method||'GET',headers:{
      Authorization:'Bearer '+(options.as??token),'Content-Type':'application/json'
    },body:options.body===undefined?undefined:JSON.stringify(options.body)});
    return {status:response.status,body:await response.json() as T};
  }
  const login=async(username:string)=>{
    const {status,body}=await req<{token:string}>('/auth/login',{method:'POST',body:{username,password}});
    expect(status).toBe(200);
    return body.token;
  };
  const post=<T=unknown>(path:string,body:unknown={})=>req<T>(path,{method:'POST',body});
  const draft=(items:{productId:string;quantity:string}[], customerId?:string)=>post<SaleDetail>('/sales',{items,customerId});
  const reviewed=(sale:SaleDetail)=>sale.items.map(item=>item.id);
  const confirm=(sale:SaleDetail,total:string)=>post<SaleDetail>('/sales/'+sale.id+'/confirm',{receiptType:'BOLETA',itemIds:reviewed(sale),payments:[{method:'EFECTIVO',amount:total,cashReceived:total}]});
  beforeAll(async()=>{
    originalUrl=process.env.DATABASE_URL;originalPersistence=process.env.PERSISTENCE;originalSecret=process.env.AUTH_SECRET;
    process.env.DATABASE_URL=url!;
    process.env.PERSISTENCE='prisma';process.env.AUTH_SECRET??='it-sales-secret-valid-32-character-minimum';
    db=new Client({connectionString:url!});await db.connect();
    getPrismaClient(url);
    server=await new Promise<Server>(resolve=>{const active=createApp().listen(0,'127.0.0.1',()=>resolve(active))});
    origin='http://127.0.0.1:'+(server.address() as AddressInfo).port;token=await login('cajero');adminToken=await login('admin');
    const ids=await db.query("select u.id::text cashier,b.id::text branch from users u join branches b on b.id=u.branch_id where u.username='cajero'");
    ({cashier,branch}=ids.rows[0]);
    const products=await db.query(`
      INSERT INTO products(category_id,code,name,sale_price,promotional_price,promotion_start_at,promotion_end_at,status,tracks_expiration,default_vat_affectation)
      VALUES((select min(id) from categories),'QA-POS-T','Prueba lote venta',10.00,9.60,now()-interval '1 day',now()+interval '1 day','ACTIVO',true,'GRAVADO'),
        ((select min(id) from categories),'QA-POS-N','Prueba sin lote venta',5.00,null,null,null,'ACTIVO',false,'EXONERADO')
      RETURNING id::text, code`);
    [tracked,untracked]=['QA-POS-T','QA-POS-N'].map(code=>products.rows.find(p=>p.code===code).id) as [string,string];
    const inventory=await db.query(`
      INSERT INTO inventories(branch_id,product_id,quantity_on_hand,average_unit_cost)
      VALUES($1,$2,15.000,2.7500),($1,$3,10.000,1.2500) RETURNING id::text,product_id::text`,[branch,tracked,untracked]);
    [invTracked,invUntracked]=[tracked,untracked].map(id=>inventory.rows.find(p=>p.product_id===id).id) as [string,string];
    await db.query(`INSERT INTO batches(inventory_id,batch_code,expiration_date,quantity_available) VALUES
      ($1,'QA-EXP',(now() at time zone 'America/Lima')::date-1,8),
      ($1,'QA-EARLY',(now() at time zone 'America/Lima')::date,2),
      ($1,'QA-LATE',(now() at time zone 'America/Lima')::date+2,5)`,[invTracked]);
    const example='2099999899';
    const last=(11-[5,4,3,2,7,6,5,4,3,2].reduce((sum,w,i)=>sum+w*Number(example[i]),0)%11)%10;
    const result=await db.query(`INSERT INTO customers(document_type,document_number,legal_name) VALUES('RUC',$1,'QA Factura')
      ON CONFLICT(document_type,document_number) DO UPDATE SET legal_name=excluded.legal_name RETURNING id::text`,[example+last]);
    ruc=result.rows[0].id;
  },20000);
  afterAll(async()=>{
    if(server)await new Promise<void>((res,rej)=>server.close(e=>e?rej(e):res()));
    if(db)await db.end();await disconnectPrismaClient();
    for(const [key,value] of [['DATABASE_URL',originalUrl],['PERSISTENCE',originalPersistence],['AUTH_SECRET',originalSecret]] as const)
      if(value===undefined)delete process.env[key];else process.env[key]=value;
  });

  it('bloquea venta sin turno y operaciones de otro rol; muestra solo stock vendible',async()=>{
    expect((await draft([{productId:tracked,quantity:'1'}])).status).toBe(409);
    expect((await req('/sales',{as:adminToken})).status).toBe(403);
    const register=(await db.query('SELECT cash_register_id::text AS id FROM cash_register_assignments WHERE user_id=$1 ORDER BY cash_register_id LIMIT 1',[cashier])).rows[0].id;
    const opened=await post<{shift:{id:string}}>('/cash-shifts/open',{registerId:register,openingCash:'20.00'});
    expect(opened.status).toBe(201);shift=opened.body.shift.id;
    await db.query('UPDATE inventories SET minimum_stock=7 WHERE id=$1',[invTracked]);
    expect((await req('/sales/availability?ids='+tracked,{as:adminToken})).status).toBe(403);
    const stock=await req<{id:string;stock:string;low:boolean}[]>('/sales/availability?ids='+[tracked,untracked].join(','));
    expect(stock.status).toBe(200);expect(stock.body.find(p=>p.id===tracked)).toEqual({id:tracked,stock:'7.000',low:true});
    expect((await draft([{productId:tracked,quantity:'8'}])).status).toBe(409);
  });

  it('recupera y edita borrador sin pagos ni stock; aplica FEFO, precio, IGV, vuelto y un comprobante al confirmar concurrentemente',async()=>{
    const created=await draft([{productId:tracked,quantity:'1'}]);expect(created.status).toBe(201);
    const id=created.body.id;
    const edited=await req<SaleDetail>('/sales/'+id,{method:'PUT',body:{items:[
      {productId:tracked,quantity:'3'},{productId:untracked,quantity:'1'}
    ]}});
    expect(edited.status).toBe(200);expect(edited.body.total).toBe('33.80');expect(edited.body.vat).toBe('4.39');
    const saved=await req<SaleDetail>('/sales/'+id);
    expect(saved.body.status).toBe('PENDIENTE');expect(saved.body.payments).toEqual([]);
    expect(saved.body.receipt).toBeNull();
    expect((await db.query('SELECT quantity_on_hand::text stock FROM inventories WHERE id=$1',[invTracked])).rows[0].stock).toBe('15.000');
    const input={receiptType:'BOLETA',itemIds:reviewed(saved.body),payments:[{method:'EFECTIVO',amount:'20.00',cashReceived:'25.00'},{method:'YAPE',amount:'13.80',verified:true}]};
    // Una actualización de catálogo no reescribe precio, promoción ni afectación ya revisados.
    await db.query("UPDATE products SET sale_price=6.00, default_vat_affectation='GRAVADO' WHERE id=$1",[untracked]);
    const results=await Promise.all([post<SaleDetail>('/sales/'+id+'/confirm',input),post<SaleDetail>('/sales/'+id+'/confirm',input)])
      .finally(()=>db.query("UPDATE products SET sale_price=5.00, default_vat_affectation='EXONERADO' WHERE id=$1",[untracked]));
    expect(results.map(r=>r.status).sort()).toEqual([200,409]);
    const success=results.find(r=>r.status===200)!.body;
    expect(success).toMatchObject({total:'33.80',vat:'4.39'});
    expect(success.payments).toEqual([{method:'EFECTIVO',amount:'20.00',cashReceived:'25.00',change:'5.00'},{method:'YAPE',amount:'13.80',cashReceived:null,change:null}]);
    expect(success.receipt).toMatchObject({type:'BOLETA',series:'B001',number:'1',status:'PENDIENTE'});
    expect((await req('/sales/'+id)).body).toMatchObject({status:'COMPLETADA'});
    expect((await db.query(`SELECT b.batch_code code, m.quantity::text quantity, m.unit_cost::text cost
      FROM inventory_movements m JOIN sale_items si ON si.id=m.sale_item_id LEFT JOIN batches b ON b.id=m.batch_id
      WHERE si.sale_id=$1 ORDER BY m.id`,[id])).rows).toEqual(expect.arrayContaining([
      {code:'QA-EARLY',quantity:'2.000',cost:'2.7500'},{code:'QA-LATE',quantity:'1.000',cost:'2.7500'},
      {code:null,quantity:'1.000',cost:'1.2500'},
    ]));
    expect((await db.query('SELECT batch_code,quantity_available::text quantity FROM batches WHERE inventory_id=$1 ORDER BY batch_code',[invTracked])).rows).toEqual([
      {batch_code:'QA-EARLY',quantity:'0.000'},{batch_code:'QA-EXP',quantity:'8.000'},{batch_code:'QA-LATE',quantity:'4.000'},
    ]);
  });

  it('revierte pagos y salida si falta serie; cancela borrador y no procesa reintento',async()=>{
    const created=await draft([{productId:untracked,quantity:'1'}]);expect(created.status).toBe(201);
    const pending=await post<{code:string}>('/cash-shifts/'+shift+'/close',{countedCash:'40.00'});
    expect(pending).toMatchObject({status:409,body:{code:'PENDING_SALES'}});
    await db.query("UPDATE receipt_series SET is_active=false WHERE branch_id=$1 AND receipt_type='BOLETA'",[branch]);
    try{expect((await confirm(created.body,'5.00')).status).toBe(409);}
    finally{await db.query("UPDATE receipt_series SET is_active=true WHERE branch_id=$1 AND receipt_type='BOLETA'",[branch]);}
    const saved=(await req<SaleDetail>('/sales/'+created.body.id)).body;
    expect(saved.status).toBe('PENDIENTE');expect(saved.payments).toEqual([]);expect(saved.receipt).toBeNull();
    expect((await db.query('SELECT quantity_on_hand::text stock FROM inventories WHERE id=$1',[invUntracked])).rows[0].stock).toBe('9.000');
    expect((await post<SaleDetail>('/sales/'+created.body.id+'/cancel')).body.status).toBe('CANCELADA');
    expect((await confirm(created.body,'5.00')).status).toBe(409);
  });

  it('rechaza confirmar desde una vista anterior si otra vista cambió los productos al mismo importe',async()=>{
    const alternate=(await db.query(`INSERT INTO products(category_id,code,name,sale_price,status,tracks_expiration,default_vat_affectation)
      VALUES((SELECT MIN(id) FROM categories),'QA-POS-ALT','Otro producto al mismo precio',5.00,'ACTIVO',false,'EXONERADO')
      RETURNING id::text`)).rows[0].id;
    await db.query('INSERT INTO inventories(branch_id,product_id,quantity_on_hand) VALUES($1,$2,2)',[branch,alternate]);
    const seen=await draft([{productId:untracked,quantity:'1'}]);expect(seen.status).toBe(201);
    const path='/sales/'+seen.body.id;
    const updated=await req<SaleDetail>(path,{method:'PUT',body:{items:[{productId:alternate,quantity:'1'}]}});
    expect(updated.status).toBe(200);expect(updated.body.total).toBe(seen.body.total);
    const cached=await post<{code:string}>(path+'/confirm',{receiptType:'BOLETA',itemIds:seen.body.items.map(item=>item.id),
      payments:[{method:'EFECTIVO',amount:'5.00',cashReceived:'5.00'}]});
    expect(cached).toMatchObject({status:409,body:{code:'SALE_DRAFT_CHANGED'}});
    const fresh=(await req<SaleDetail>(path)).body;
    expect(fresh.status).toBe('PENDIENTE');expect(fresh.payments).toEqual([]);expect(fresh.receipt).toBeNull();
    expect((await db.query('SELECT quantity_on_hand::text stock FROM inventories WHERE branch_id=$1 AND product_id=$2',[branch,alternate])).rows[0].stock).toBe('2.000');
    expect((await post<SaleDetail>(path+'/cancel')).body.status).toBe('CANCELADA');
  });

  it('reconcilia dos cajas que compiten por una última unidad y no comparte borradores entre cajeros',async()=>{
    const other=(await db.query(`INSERT INTO users(branch_id,role_id,username,name,last_name,password_hash)
      SELECT branch_id,role_id,'cajeroqa-pos','Cajero','QA',password_hash FROM users WHERE id=$1 RETURNING id`,[cashier])).rows[0].id;
    const register=(await db.query(`INSERT INTO cash_registers(branch_id,code,name)
      VALUES($1,'QA-CAJA-POS','Caja competidora de prueba') RETURNING id::text`,[branch])).rows[0].id;
    await db.query('INSERT INTO cash_register_assignments(user_id,cash_register_id) VALUES($1,$2)',[other,register]);
    const otherToken=await login('cajeroqa-pos');
    expect((await req('/cash-shifts/open',{method:'POST',as:otherToken,body:{registerId:register,openingCash:'7.00'}})).status).toBe(201);
    const product=(await db.query(`INSERT INTO products(category_id,code,name,sale_price,status,tracks_expiration,default_vat_affectation)
      VALUES((SELECT MIN(id) FROM categories),'QA-POS-LAST','Última unidad',2.50,'ACTIVO',false,'INAFECTO')
      RETURNING id::text`)).rows[0].id;
    const inventory=(await db.query(`INSERT INTO inventories(branch_id,product_id,quantity_on_hand)
      VALUES($1,$2,1) RETURNING id`,[branch,product])).rows[0].id;
    const items=[{productId:product,quantity:'1'}];
    const left=await draft(items);
    const right=await req<SaleDetail>('/sales',{method:'POST',as:otherToken,body:{items}});
    expect(left.status).toBe(201);expect(right.status).toBe(201);
    expect((await req('/sales/'+left.body.id,{as:otherToken})).status).toBe(404);
    expect((await req('/sales/'+right.body.id)).status).toBe(404);
    const confirms=[left,right].map(({body},index)=>req<SaleDetail>('/sales/'+body.id+'/confirm',{method:'POST',as:index?otherToken:token,
      body:{receiptType:'BOLETA',itemIds:reviewed(body),payments:[{method:'TARJETA',amount:'2.50',verified:true}]}}));
    const outcomes=await Promise.all(confirms);
    expect(outcomes.map(r=>r.status).sort()).toEqual([200,409]);
    const loserIndex=outcomes.findIndex(r=>r.status===409);
    const loser=[left,right][loserIndex]!.body;
    const owner=loserIndex?otherToken:token;
    expect((await req<SaleDetail>('/sales/'+loser.id,{as:owner})).body).toMatchObject({status:'PENDIENTE',payments:[],receipt:null});
    expect((await req<SaleDetail>('/sales/'+loser.id+'/cancel',{method:'POST',as:owner})).body.status).toBe('CANCELADA');
    expect((await db.query(`SELECT i.quantity_on_hand::text AS stock,(SELECT COUNT(*)::int FROM inventory_movements WHERE inventory_id=i.id AND movement_type='SALIDA') AS movements
      FROM inventories i WHERE id=$1`,[inventory])).rows[0]).toEqual({stock:'0.000',movements:1});
  });

  it('confirma factura solo con RUC registrado; no envía comprobantes ni acepta ventas tras cerrar',async()=>{
    const created=await draft([{productId:untracked,quantity:'1'}]);expect(created.status).toBe(201);
    const path='/sales/'+created.body.id;
    const input={receiptType:'FACTURA',itemIds:reviewed(created.body),payments:[{method:'TARJETA',amount:'5.00',verified:true}]};
    expect((await post(path+'/confirm',input)).status).toBe(400);
    const updated=await req<SaleDetail>(path,{method:'PUT',body:{customerId:ruc,items:[{productId:untracked,quantity:'1'}]}});
    expect(updated.status).toBe(200);
    const result=await post<SaleDetail>(path+'/confirm',{...input,itemIds:reviewed(updated.body)});
    expect(result.status).toBe(200);expect(result.body.receipt).toMatchObject({type:'FACTURA',series:'F001',status:'PENDIENTE'});
    expect((await db.query('SELECT COUNT(*)::int total FROM receipt_send_attempts')).rows[0].total).toBe(0);
    expect(await post('/cash-shifts/'+shift+'/close',{countedCash:'39.99'})).toMatchObject({status:409,body:{code:'CASH_MISMATCH'}});
    expect(await post('/cash-shifts/'+shift+'/close',{countedCash:'40.00'})).toMatchObject({status:200,body:{shift:{status:'CERRADO',expectedCash:'40.00',countedCash:'40.00'}}});
    expect((await draft([{productId:untracked,quantity:'1'}])).status).toBe(409);
  });
});
