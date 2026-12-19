import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {stat,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import pg from 'pg';

const allowedHosts=new Set(['localhost','127.0.0.1','[::1]']);
assert.equal(process.env.MINIMARKET_QA_CONFIRM,'solo-base-aislada');
const source=new URL(process.env.DATABASE_URL??'postgresql://invalid');
const api=new URL(process.env.MINIMARKET_API_URL??'http://invalid');
assert(allowedHosts.has(source.hostname)&&allowedHosts.has(api.hostname));
assert(/^\/minimarket_(demo|revision|it_[a-zA-Z0-9_]+)$/.test(source.pathname));
assert(process.env.DEV_SEED_PASSWORD && api.protocol==='http:');
source.search='';
const destination=new URL(source);
const restoredName='minimarket_restore_'+randomUUID().replaceAll('-','').slice(0,16);
destination.pathname='/'+restoredName;
const consoleDb=new URL(source);consoleDb.pathname='/postgres';
const admin=new pg.Client({connectionString:consoleDb.href});
const db=new pg.Client({connectionString:source.href});
const recovery=new pg.Client({connectionString:destination.href});
const file=join(tmpdir(),restoredName+'.dump');
let created=false, attached=false;

async function request(path,body,token) {
  const response=await fetch(new URL(path,api),{
    method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),
    signal:AbortSignal.timeout(20000),
  });
  assert(response.ok, path+' HTTP '+response.status);
  return await response.json();
}
async function compareState(client){
  return (await client.query(`
    SELECT (SELECT count(*)::int FROM stock_receipts WHERE status='RECIBIDA') AS confirmed,
      (SELECT count(*)::int FROM inventory_movements) AS movements,
      (SELECT coalesce(sum(quantity_on_hand),0)::text FROM inventories) AS quantity,
      (SELECT count(*)::int FROM cash_register_assignments) AS assignments,
      (SELECT count(*)::int FROM products) AS products
  `)).rows[0];
}
function tool(command,args) {
  const r=spawnSync(command,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.equal(r.status,0,'falló utilidad de QA: '+(r.error?.message??r.stderr?.split('\n')[0]??''));
}

await admin.connect();await db.connect();
try{
  const login=await request('/api/auth/login',{username:'almacenero',password:process.env.DEV_SEED_PASSWORD});
  const options=await request('/api/stock-receipts/options',undefined,login.token);
  const product=options.products.find(x=>!x.tracksExpiration);
  assert(product&&options.suppliers.length,'se requiere el seed oficial de QA');
  const confirm=async(quantity)=>{
    const draft=await request('/api/stock-receipts',{supplierId:options.suppliers[0].id,items:[{productId:product.id,quantity,unitCost:'3.25'}]},login.token);
    await request('/api/stock-receipts/'+draft.id+'/confirm',{},login.token);
    return draft.id;
  };
  const early=await confirm('2');
  const expected=await compareState(db);
  const dumpStart=performance.now();
  tool(process.env.PG_DUMP??'pg_dump',['--format=custom','--no-owner','--no-acl','--file='+file,source.href]);
  const dumpMs=performance.now()-dumpStart;
  const late=await confirm('1');
  assert.notEqual(late,early);

  assert(/^minimarket_restore_[0-9a-f]{16}$/.test(restoredName));
  // El nombre es generado aquí; el script nunca borra ni restaura sobre el origen.
  await admin.query('CREATE DATABASE "'+restoredName+'"');created=true;
  const restoreStart=performance.now();
  tool(process.env.PG_RESTORE??'pg_restore',['--single-transaction','--exit-on-error','--no-owner','--no-acl','--dbname='+destination.href,file]);
  const restoreMs=performance.now()-restoreStart;
  await recovery.connect();attached=true;
  const actual=await compareState(recovery);
  assert.deepEqual(actual,expected);
  const rows=(await recovery.query('SELECT id::text FROM stock_receipts WHERE id IN ($1::bigint,$2::bigint)',[early,late])).rows;
  assert.deepEqual(rows,[{id:early}]);
  const sourceAfter=await compareState(db);
  assert.equal(sourceAfter.confirmed,expected.confirmed+1);
  console.log(JSON.stringify({
    backupFormat:'PostgreSQL custom',bytes:(await stat(file)).size,
    dumpMs:Math.round(dumpMs),restoreMs:Math.round(restoreMs),
    beforeSnapshot:expected,restored:actual,
    afterSnapshotStillInSource:sourceAfter.confirmed,
    lateRecordExcluded:true,scope:'bases QA locales; no mide respaldos automáticos, off-site ni RTO/RPO de producción',
  },null,2));
}finally{
  try{
    if(attached)await recovery.end();
    if(created)await admin.query('DROP DATABASE "'+restoredName+'"');
  }finally{
    await db.end();await admin.end();await unlink(file).catch(()=>{});
  }
}
