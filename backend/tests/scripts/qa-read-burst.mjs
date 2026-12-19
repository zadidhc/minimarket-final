/* Diagnóstico reproducible de lectura, no prueba de capacidad de producción.
   Ejecutar solo desde una base de QA local y efímera preparada con los seeds del repositorio. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Client } from 'pg';

const database = new URL(process.env.DATABASE_URL ?? 'postgresql://invalid');
const origin = new URL(process.env.MINIMARKET_API_URL ?? 'http://invalid');
const password = process.env.DEV_SEED_PASSWORD;
const loopback = new Set(['localhost','127.0.0.1','[::1]']);
assert(process.env.MINIMARKET_QA_CONFIRM === 'solo-base-aislada', 'confirmar base de QA aislada');
assert(loopback.has(database.hostname) && loopback.has(origin.hostname), 'solo servidores locales');
assert(/^\/minimarket_(demo|revision|it_[a-zA-Z0-9_]+)$/.test(database.pathname), 'nombre de base de QA no válido');
assert(origin.protocol === 'http:' && password, 'solo API de QA con credencial de seed presente');

const roles={ADMINISTRADOR:'admin',ALMACENERO:'almacenero',CAJERO:'cajero'};
const actorRole=[...Array(8).fill('ADMINISTRADOR'),...Array(6).fill('ALMACENERO'),...Array(6).fill('CAJERO')];
const namespace='qa_'+randomUUID().replaceAll('-','').slice(0,12);
const actors=actorRole.map((role,i)=>({role,username:namespace+'_'+(i+1)}));
const db=new Client({connectionString:database.href});
await db.connect();

async function login(username){
  const r=await fetch(new URL('/api/auth/login',origin),{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username,password}),signal:AbortSignal.timeout(15000),
  });
  assert.equal(r.status,200,'login de la cuenta de ensayo');
  const body=await r.json();
  assert.equal(typeof body.token,'string');
  return body.token;
}

async function wave(name, path, group){
  const samples=await Promise.all(group.map(async ({token})=>{
    const started=performance.now();
    try{
      const r=await fetch(new URL(path,origin),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});
      await r.arrayBuffer();
      return {status:r.status,ms:performance.now()-started};
    }catch{return {status:0,ms:performance.now()-started};}
  }));
  const sorted=samples.map(row=>row.ms).sort((a,b)=>a-b);
  const round=x=>Number(x.toFixed(1));
  const counts={};for(const row of samples)counts[row.status]=(counts[row.status]??0)+1;
  return {wave:name,parallel:group.length,minMs:round(sorted[0]),p95Ms:round(sorted[Math.ceil(sorted.length*.95)-1]),maxMs:round(sorted.at(-1)),statuses:counts};
}

try{
  // Comprobar que la API corresponde a este fixture antes de medir.
  await login(roles.CAJERO);
  for(const actor of actors){
    const r=await db.query(
      `INSERT INTO public.users(branch_id,role_id,username,name,last_name,password_hash,status)
       SELECT branch_id,role_id,$1,'Ensayo','Local',password_hash,'ACTIVO'
       FROM public.users WHERE username=$2 AND status='ACTIVO'`,
      [actor.username,roles[actor.role]]);
    assert.equal(r.rowCount,1,'el seed de ensayo debe estar disponible');
    actor.token=await login(actor.username);
  }
  const catalog=await wave('catalogo','/api/products?page=1&pageSize=10',actors);
  const inventory=await wave('inventario','/api/workspace/inventory',actors.filter(a=>a.role!=='CAJERO'));
  const overview=await wave('panel/reportes','/api/admin/overview',actors.filter(a=>a.role==='ADMINISTRADOR'));
  console.log(JSON.stringify({sessions:actors.length,sample:'solo lecturas, una ráfaga por endpoint, datos ficticios',results:[catalog,inventory,overview]},null,2));
  for(const row of [catalog,inventory,overview])assert.equal(row.statuses[200],row.parallel,row.wave+' respuestas HTTP 200');
}finally{
  try{await db.query('DELETE FROM public.users WHERE username=ANY($1::varchar[])',[actors.map(a=>a.username)]);}
  finally{await db.end();}
}
