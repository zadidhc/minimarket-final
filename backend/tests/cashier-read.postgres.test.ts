import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from 'pg';
import { createApp } from '../src/app.js';
import { disconnectPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';

const uri=process.env.CASHIER_READ_IT_DATABASE_URL;
const password=process.env.DEV_SEED_PASSWORD;
const suite=uri&&password ? describe : describe.skip;

suite('Caja: consultas HTTP acotadas (solo BD PostgreSQL aislada con seeds)', ()=>{
  let db:Client,server:Server,base:string,token:string,another:string,admin:string,branch:string,product:string,shift:string;
  let completed:string,cancelled:string,receipt:string,number:string,today:string,yesterday:string;
  const savedEnv={DATABASE_URL:process.env.DATABASE_URL,PERSISTENCE:process.env.PERSISTENCE,AUTH_SECRET:process.env.AUTH_SECRET};
  async function req(path:string, method='GET',body?:unknown,auth=token) {
    const response=await fetch(base+'/api'+path,{method,headers:{
      'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})
    },...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
  }
  async function login(username:string) {
    const result=await req('/auth/login','POST',{username,password},'');
    expect(result.status).toBe(200);
    return result.body.token as string;
  }
  beforeAll(async()=>{
    process.env.DATABASE_URL=uri!;process.env.PERSISTENCE='prisma';process.env.AUTH_SECRET??='isolated-checkout-fixture-32-character-secret';
    db=new Client({connectionString:uri});await db.connect();
    server=await new Promise(resolve=>{const listener=createApp().listen(0,'127.0.0.1',()=>resolve(listener))});
    base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
    const [owner]=(await db.query("SELECT id, branch_id FROM users WHERE username='cajero'")).rows;
    branch=owner.branch_id;
    await db.query(`INSERT INTO users(branch_id,role_id,username,name,last_name,password_hash)
      SELECT branch_id,role_id,'cajero_consultas_qa','Persona','De prueba',password_hash FROM users WHERE id=$1`,[owner.id]);
    token=await login('cajero');another=await login('cajero_consultas_qa');admin=await login('admin');
    const [fixture]=(await db.query(`INSERT INTO products(category_id,code,name,sale_price,status,tracks_expiration,default_vat_affectation)
      SELECT min(id),'QA-CAJA-CONSULTA','Consulta QA',10.00,'ACTIVO',false,'EXONERADO' FROM categories RETURNING id::text`)).rows;
    product=fixture.id;
    await db.query('INSERT INTO inventories(branch_id,product_id,quantity_on_hand,average_unit_cost) VALUES($1,$2,12,2.00)',[branch,product]);
    const register=(await db.query('SELECT cash_register_id::text AS id FROM cash_register_assignments WHERE user_id=$1 ORDER BY cash_register_id LIMIT 1',[owner.id])).rows[0].id;
    const opened=await req('/cash-shifts/open','POST',{registerId:register,openingCash:'20.00'});
    expect(opened.status).toBe(201);shift=opened.body.shift.id;
    const draft=await req('/sales','POST',{items:[{productId:product,quantity:'1'}]});
    expect(draft.status).toBe(201);completed=draft.body.id;
    const confirm=await req('/sales/'+completed+'/confirm','POST',{receiptType:'BOLETA',itemIds:draft.body.items.map((item:{id:string})=>item.id),
      payments:[{method:'EFECTIVO',amount:'6.00',cashReceived:'10.00'},{method:'TARJETA',amount:'4.00',verified:true}]});
    expect(confirm.status).toBe(200);number=confirm.body.number;
    receipt=(await db.query('SELECT d.id::text FROM receipt_documents d JOIN receipts r ON r.id=d.receipt_id WHERE r.sale_id=$1',[completed])).rows[0].id;
    const old=await req('/sales','POST',{items:[{productId:product,quantity:'1'}]});
    expect(old.status).toBe(201);cancelled=old.body.id;
    expect((await req('/sales/'+cancelled+'/cancel','POST',{})).status).toBe(200);
    await db.query("UPDATE sales SET occurred_at=(((now() AT TIME ZONE 'America/Lima')::date-1)::timestamp AT TIME ZONE 'America/Lima') WHERE id=$1",[cancelled]);
    ({today,yesterday}=(await db.query("SELECT ((now() AT TIME ZONE 'America/Lima')::date)::text AS today, ((now() AT TIME ZONE 'America/Lima')::date-1)::text AS yesterday")).rows[0]);
  },20000);
  afterAll(async()=>{
    if(server) await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(db) await db.end();
    await disconnectPrismaClient();
    for(const [name,value] of Object.entries(savedEnv)) {
      if(value===undefined) delete process.env[name]; else process.env[name]=value;
    }
  });

  it('devuelve métricas del turno y de hoy sin sumar vuelto ni ventas anuladas',async()=>{
    const result=await req('/sales/dashboard');
    expect(result.status).toBe(200);
    expect(result.cache).toBe('no-store');
    expect(result.body).toMatchObject({today:{completedSales:1,total:'10.00'},shift:{id:shift,completedSales:1,total:'10.00',pendingSales:0,openingCash:'20.00',expectedCash:'26.00',
      methods:[{method:'EFECTIVO',total:'6.00'},{method:'TARJETA',total:'4.00'}]}});
    expect(result.body.recentSales.map((s:{id:string})=>s.id)).toEqual([cancelled,completed]);
  });
  it('filtra fechas Lima, estado, métodos y correlativo y pagina sin duplicados',async()=>{
    const first=await req('/sales/history?limit=1');
    expect(first.body).toMatchObject({next:cancelled,items:[{id:cancelled,status:'CANCELADA',methods:[]}]});
    expect((await req('/sales/history?limit=1&before='+first.body.next)).body).toMatchObject({next:null,items:[{id:completed,methods:['EFECTIVO','TARJETA']}]});
    expect((await req('/sales/history?status=COMPLETADA&method=TARJETA&from='+today+'&to='+today+'&q='+number)).body.items.map((s:{id:string})=>s.id)).toEqual([completed]);
    expect((await req('/sales/history?from='+yesterday+'&to='+yesterday)).body.items.map((s:{id:string})=>s.id)).toEqual([cancelled]);
    expect((await req('/sales/history?method=PLIN')).body.items).toEqual([]);
    for(const invalid of ['?from=2025-02-29','?limit=51','?status=FAKE','?limit=1&limit=2','?before=9223372036854775808'])
      expect((await req('/sales/history'+invalid)).status).toBe(400);
  });
  it('lista y consulta el documento interno real por su ID sin datos de emisión electrónica',async()=>{
    const {body}=await req('/sales/receipts?type=BOLETA&status=PENDIENTE&from='+today+'&to='+today);
    expect(body.items).toHaveLength(1);
    const row=body.items[0];
    expect(row).toMatchObject({id:receipt,saleId:completed,type:'BOLETA',status:'PENDIENTE',total:'10.00'});
    expect((await req('/sales/receipts?q='+row.series+'-'+row.number.padStart(8,'0'))).body.items).toEqual([row]);
    expect((await req('/sales/receipts?type=FACTURA')).body.items).toEqual([]);
    const detail=await req('/sales/receipts/'+receipt);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({...row,subtotal:'10.00',vat:'0.00',customer:null,business:{ruc:expect.any(String)},branch:{name:expect.any(String)},
      items:[{name:'Consulta QA',quantity:'1.000',unitPrice:'10.00',discount:'0.00',total:'10.00'}],
      payments:[{method:'EFECTIVO',amount:'6.00',cashReceived:'10.00',change:'4.00'},{method:'TARJETA',amount:'4.00',cashReceived:null,change:null}]});
    expect(detail.body).not.toHaveProperty('xml_reference');
    expect((await req('/sales/'+completed)).body.id).toBe(completed);
  });
  it('requiere permiso y restringe incluso a un segundo cajero en la misma sucursal',async()=>{
    for(const endpoint of ['/sales/dashboard','/sales/history','/sales/receipts','/sales/receipts/'+receipt]){
      expect((await req(endpoint,'GET',undefined,'')).status).toBe(401);
      expect((await req(endpoint,'GET',undefined,admin)).status).toBe(403);
    }
    expect((await req('/sales/dashboard','GET',undefined,another)).body).toEqual({today:{completedSales:0,total:'0.00'},shift:null,recentSales:[]});
    expect((await req('/sales/history','GET',undefined,another)).body.items).toEqual([]);
    expect((await req('/sales/receipts','GET',undefined,another)).body.items).toEqual([]);
    expect((await req('/sales/receipts/'+receipt,'GET',undefined,another)).status).toBe(404);
  });
  it('no muestra ventas o comprobantes de la sucursal anterior al reasignar al mismo cajero',async()=>{
    expect((await req('/cash-shifts/'+shift+'/close','POST',{countedCash:'26.00'})).status).toBe(200);
    const [other]=(await db.query(`INSERT INTO branches(business_id,code,name,address)
      SELECT business_id,'QA-CAJA-LECTURA','Otra sucursal QA','Dirección de prueba' FROM branches WHERE id=$1 RETURNING id::text`,[branch])).rows;
    try {
      await db.query("UPDATE users SET branch_id=$1 WHERE username='cajero'",[other.id]);
      const reassigned=await login('cajero');
      expect((await req('/sales/history','GET',undefined,reassigned)).body.items).toEqual([]);
      expect((await req('/sales/receipts','GET',undefined,reassigned)).body.items).toEqual([]);
      expect((await req('/sales/receipts/'+receipt,'GET',undefined,reassigned)).status).toBe(404);
      expect((await req('/sales/dashboard','GET',undefined,reassigned)).body.recentSales).toEqual([]);
    } finally {
      await db.query("UPDATE users SET branch_id=$1 WHERE username='cajero'",[branch]);
    }
  });
});
