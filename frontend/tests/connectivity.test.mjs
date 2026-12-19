import test from 'node:test';
import assert from 'node:assert/strict';
import {ConnectivityGate,ConnectivityError,terminalVerification} from '../src/network/connectivity.ts';

const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const health='/api/health';
const init={method:'POST',body:'{"privatePayment":"never store this"}'};
function fixture(handler){
  let online=true,owner='5';
  const calls=[],values=new Map();
  const port={
    request:async (url,request)=>{calls.push([url,request.method??'GET']);return url===health?json({status:'ok',service:'minimarket-backend'}):handler(url,request);},
    storage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},
    owner:()=>owner,auth:()=>({Authorization:'test'}),online:()=>online,timeout:300,
  };
  return {calls,values,create:()=>new ConnectivityGate(port),setOnline:v=>{online=v},setOwner:v=>{owner=v}};
}
const kind=(expected)=>error=>error instanceof ConnectivityError&&error.kind===expected;

test('offline means no write is attempted, only public health is probed, no stored/replayed work',async()=>{
const f=fixture(()=>json({id:'1'}));const c=f.create();f.setOnline(false);
await assert.rejects(c.request('/api/customers',init),kind('offline'));
assert.deepEqual(f.calls,[]);assert.deepEqual([...f.values],[]);assert.equal(c.snapshot().online,false);
f.setOnline(true);assert.equal(await c.checkHealth(),true);
assert.deepEqual(f.calls,[[health,'GET']]);assert.equal(c.snapshot().guards.length,0);
await c.request('/api/customers',init);
assert.deepEqual(f.calls,[[health,'GET'],['/api/customers','POST']]);
});

test('committed sale with lost response is never replayed; verified stable terminal result releases only its guard',async()=>{
 const path='/api/sales/42/confirm',detail='/api/sales/42';
 let committed=false;
 const f=fixture((url)=>{
   if(url===path){committed=true;throw new TypeError('response dropped')}
   assert.equal(url,detail);
   return json({id:'42',status:committed?'COMPLETADA':'PENDIENTE',receipt:{id:1},payments:[{method:'EFECTIVO'}]});
 });
 const c=f.create();
 await assert.rejects(c.request(path,init),kind('uncertain'));
 assert.equal(c.snapshot().online,false);
 assert.deepEqual(c.snapshot().guards.map(g=>g.path),[path]);
 const disk=[...f.values.values()].join('');
 assert.match(disk,/42\/confirm/);assert.doesNotMatch(disk,/privatePayment|never store|Authorization/);
 const reloaded=f.create();
 await assert.rejects(reloaded.request('/api/sales',init),kind('blocked'));
 await reloaded.checkHealth();
 assert.deepEqual(f.calls,[[path,'POST'],[health,'GET']]);
 assert.equal(await reloaded.verify(),true);
 assert.deepEqual(f.calls,[[path,'POST'],[health,'GET'],[health,'GET'],[detail,'GET']]);
 assert.equal(reloaded.snapshot().guards.length,0);
 assert.ok(reloaded.snapshot().revision>0);
});

test('a read showing pending or wrong id cannot release guard; unrelated writes resume after recovery',async()=>{
 let returned='wrong';
 const f=fixture((url)=>{
  if(url.endsWith('/receive'))throw new TypeError('connection reset');
  if(url==='/api/stock-transfers/15')return json({id:returned==='wrong'?'14':'15',status:returned==='pending'?'PENDIENTE':'RECIBIDA'});
  return json({id:'33'});
 });
 const c=f.create();
 await assert.rejects(c.request('/api/stock-transfers/15/receive',init),kind('uncertain'));
 await c.verify();
 await assert.rejects(c.request('/api/stock-transfers',init),kind('blocked'));
 returned='pending';await c.verify();
 assert.equal(c.snapshot().guards.length,1);
 await c.request('/api/customers',init);
 returned='complete';await c.request('/api/stock-transfers/15');
 assert.equal(c.snapshot().guards.length,0);
 assert.equal(f.calls.filter(([u,m])=>u.includes('stock-transfers')&&m==='POST').length,1);
});

test('unidentifiable creation remains blocked, scoped to same account and module, without persistence of payload',async()=>{
 const f=fixture(url=>{
   if(url==='/api/cash-shifts/open')throw new TypeError('connection reset');
   return json({id:'3'});
 });
 const c=f.create();await assert.rejects(c.request('/api/cash-shifts/open',init),kind('uncertain'));
 await c.verify();assert.equal(c.snapshot().guards.length,1);
 assert.equal(c.snapshot().online,true);assert.equal(c.isSuspended('/api/cash-shifts'),true);
 await assert.rejects(c.request('/api/cash-shifts/open',init),kind('blocked'));
 f.setOwner('other');c.scopeChanged();
 assert.equal(c.snapshot().guards.length,0);assert.equal(c.isSuspended('/api/cash-shifts'),false);
 assert.deepEqual(f.calls,[['/api/cash-shifts/open','POST'],[health,'GET']]);
});

test('explicit validation does not lock; a malformed 2xx does; another concurrent submit never reaches server',async()=>{
 let release;const deferred=new Promise(resolve=>{release=resolve});
 const f=fixture((url)=>{
  if(url==='/api/customers/1')return deferred;
  return new Response('<html>proxy</html>',{status:200});
 });
 const c=f.create(),first=c.request('/api/customers/1',init);
 await assert.rejects(c.request('/api/customers/2',init),kind('busy'));
 release(json({error:'validation'},409));assert.equal((await first).status,409);
 assert.equal(c.snapshot().guards.length,0);
 await assert.rejects(c.request('/api/customers/2',init),kind('uncertain'));
 assert.equal(c.snapshot().guards.length,1);
 assert.equal(f.calls.length,2);
});

test('terminal evidence requires same identity and financial outcome details',()=>{
 const sale=terminalVerification('/api/sales/3/confirm');
 assert.equal(sale.matches({id:'3',status:'COMPLETADA'}),false);
 assert.equal(sale.matches({id:'4',status:'COMPLETADA',receipt:{},payments:[{}]}),false);
 assert.equal(sale.matches({id:'3',status:'COMPLETADA',receipt:{},payments:[{}]}),true);
 const close=terminalVerification('/api/cash-shifts/9/close');
 assert.equal(close.matches({lastClosedShift:{id:'8',status:'CERRADO'}}),false);
 assert.equal(close.matches({lastClosedShift:{id:'9',status:'CERRADO'}}),true);
 const dispatch=terminalVerification('/api/stock-transfers/6/dispatch');
 assert.equal(dispatch.matches({id:'6',status:'RECIBIDA'}),true);
 assert.equal(terminalVerification('/api/cash-shifts/open'),null);
});

test('inventory preview carries no write guard and does not reopen a blocked inventory mutation',async()=>{
 const movement='/api/workspace/inventory/movements';
 const preview=movement+'/preview';
 const f=fixture(url=>{
  if(url===movement)throw new TypeError('response dropped');
  return json({quantity:'4'});
 });
 const c=f.create();
 await assert.rejects(c.request(movement,init),kind('uncertain'));
 assert.deepEqual(c.snapshot().guards.map(x=>x.module),['inventory']);
 await assert.rejects(c.request(preview,init),kind('offline'));
 await c.checkHealth();
 assert.equal(c.isSuspended(movement),true);
 assert.equal((await c.request(preview,init)).ok,true);
 await assert.rejects(c.request(movement,init),kind('blocked'));
 assert.deepEqual(c.snapshot().guards.map(x=>x.path),[movement]);
 await c.request('/api/admin/cash-registers',init);
 await c.request('/api/admin/role-access/2',init);
 assert.deepEqual(f.calls,[[movement,'POST'],[health,'GET'],[preview,'POST'],['/api/admin/cash-registers','POST'],['/api/admin/role-access/2','POST']]);
});
