/* Ensayo de 20 operaciones simultáneas. Solo base local de revisión descartable.
   Los preparativos crean cuentas/cajas ficticias; la ráfaga usa únicamente HTTP. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import pg from 'pg';

assert.equal(process.env.MINIMARKET_QA_CONFIRM,'solo-base-aislada');
const database=new URL(process.env.DATABASE_URL??'postgresql://invalid');
const api=new URL(process.env.MINIMARKET_API_URL??'http://invalid');
const loopback=new Set(['127.0.0.1','localhost','[::1]']);
assert(loopback.has(database.hostname)&&loopback.has(api.hostname)&&database.pathname==='/minimarket_demo'&&api.protocol==='http:');
assert(process.env.DEV_SEED_PASSWORD,'se requiere la contraseña temporal del seed local');
const fixture='qa_'+randomUUID().replaceAll('-','').slice(0,8);
const db=new pg.Client({connectionString:database.href});
await db.connect();
async function request(path,{token,body}={}){
 const start=performance.now();
 const r=await fetch(new URL(path,api),{method:body===undefined?'GET':'POST',
   headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
   body:body===undefined?undefined:JSON.stringify(body), signal:AbortSignal.timeout(24000)});
 const value=await r.json();
 return {status:r.status,duration:performance.now()-start,value};
}
async function accepted(path,options,status=200){
 const r=await request(path,options);
 assert.equal(r.status,status,'HTTP '+path+': '+JSON.stringify({error:r.value?.error,status:r.status}));
 return r.value;
}
const login=async username=>(await accepted('/api/auth/login',{body:{username,password:process.env.DEV_SEED_PASSWORD}})).token;
const tokenFor=async (seed,index)=>{
 const username=fixture+'_'+index;
 const fixtureUser=await db.query(`
  INSERT INTO public.users(branch_id,role_id,username,name,last_name,password_hash,status)
  SELECT branch_id,role_id,$1,'Ensayo','Local',password_hash,'ACTIVO'
  FROM public.users WHERE username=$2 RETURNING id::text,branch_id::text`,[username,seed]);
 assert.equal(fixtureUser.rowCount,1);
 return {...fixtureUser.rows[0],token:await login(username)};
};
const metrics=(result)=>{
 const times=result.map(x=>x.duration).sort((a,b)=>a-b);
 return {requests:times.length,p95Ms:Number(times[Math.ceil(times.length*.95)-1].toFixed(1)),statuses:result.map(x=>x.status)};
};

try{
 const warehouse=await login('almacenero');
 const options=await accepted('/api/stock-receipts/options',{token:warehouse});
 const product=options.products.find(p=>!p.tracksExpiration);
 assert(product&&options.suppliers.length);
 const receiptInput=quantity=>({supplierId:options.suppliers[0].id,items:[{productId:product.id,quantity,unitCost:'3.25'}]});
 const opening=await accepted('/api/stock-receipts',{token:warehouse,body:receiptInput('32')},201);
 await accepted('/api/stock-receipts/'+opening.id+'/confirm',{token:warehouse,body:{}});
 const cashiers=[], receipts=[], readers=[];
 for(let index=1;index<=20;index++){
   const seed=index<=8?'cajero':index<=14?'almacenero':'admin';
   const a=await tokenFor(seed,index);
   if(seed==='cajero'){
      const box=(await db.query("INSERT INTO public.cash_registers(branch_id,code,name,status) VALUES($1,$2,'Caja ensayo','ACTIVA') RETURNING id::text",[a.branch_id,fixture+'_'+index])).rows[0].id;
      await db.query('INSERT INTO public.cash_register_assignments(user_id,cash_register_id) VALUES($1,$2)',[a.id,box]);
      const opened=await accepted('/api/cash-shifts/open',{token:a.token,body:{registerId:box,openingCash:'10.00'}},201);
      const sale=await accepted('/api/sales',{token:a.token,body:{items:[{productId:product.id,quantity:'1'}]}},201);
      cashiers.push({...a,shift:opened.shift.id,sale});
   }else if(seed==='almacenero'){
      const receipt=await accepted('/api/stock-receipts',{token:a.token,body:receiptInput('2')},201);
      receipts.push({...a,receipt});
   }else{
      readers.push(a);
   }
 }
 const initial=await db.query('SELECT quantity_on_hand::text AS quantity FROM public.inventories WHERE branch_id=$1 AND product_id=$2',[cashiers[0].branch_id,product.id]);
 assert.equal(initial.rows[0].quantity,'32.000');
 const results=await Promise.all([
   ...cashiers.map(a=>request('/api/sales/'+a.sale.id+'/confirm',{token:a.token,body:{receiptType:'BOLETA',itemIds:a.sale.items.map(i=>i.id),payments:[{method:'EFECTIVO',amount:Number(a.sale.total).toFixed(2),cashReceived:Number(a.sale.total).toFixed(2)}]}})),
   ...receipts.map(a=>request('/api/stock-receipts/'+a.receipt.id+'/confirm',{token:a.token,body:{}})),
   ...readers.map(a=>request('/api/workspace/inventory',{token:a.token})),
 ]);
 for(const row of results)assert.equal(row.status,200,JSON.stringify(row.value));
 assert(results.slice(0,8).every(x=>x.value.status==='COMPLETADA'&&x.value.receipt));
 assert(results.slice(8,14).every(x=>x.value.status==='RECIBIDA'));
 const saleIds=cashiers.map(x=>x.sale.id);
 const snapshot=(await db.query(`
   SELECT (SELECT quantity_on_hand::text FROM public.inventories WHERE branch_id=$1 AND product_id=$2) AS stock,
     (SELECT count(*)::int FROM public.payments WHERE sale_id=ANY($3::bigint[])) AS payments,
     (SELECT count(*)::int FROM public.receipts WHERE sale_id=ANY($3::bigint[])) AS receipts,
     (SELECT count(*)::int FROM public.inventory_movements WHERE sale_item_id IN (SELECT id FROM public.sale_items WHERE sale_id=ANY($3::bigint[]))) AS outbound,
     (SELECT count(*)::int FROM public.inventory_movements WHERE stock_receipt_item_id IN (SELECT id FROM public.stock_receipt_items WHERE stock_receipt_id=ANY($4::bigint[]))) AS inbound
 `,[cashiers[0].branch_id,product.id,saleIds,receipts.map(x=>x.receipt.id)])).rows[0];
 assert.deepEqual(snapshot,{stock:'36.000',payments:8,receipts:8,outbound:8,inbound:6});
 const reads=await Promise.all([...cashiers,...receipts,...readers].map(a=>request('/api/products?page=1&pageSize=10',{token:a.token})));
 assert(reads.every(x=>x.status===200));
 const reportsWave=await Promise.all([
   ...readers.map(a=>request('/api/admin/reports?type=sales&lang=es',{token:a.token})),
   ...[...cashiers,...receipts].map(a=>request('/api/products?page=1&pageSize=10',{token:a.token})),
 ]);
 assert(reportsWave.every(x=>x.status===200));
 console.log(JSON.stringify({scope:'ráfagas locales de mezcla; no es carga de producción ni campaña estadística',
   distinctAccounts:20,sales:metrics(results.slice(0,8)),procurement:metrics(results.slice(8,14)),inventory:metrics(results.slice(14)),
   catalog:metrics(reads),reportSales:metrics(reportsWave.slice(0,6)),reportBackgroundCatalog:metrics(reportsWave.slice(6)),ledger:snapshot},null,2));
}finally{await db.end();}
