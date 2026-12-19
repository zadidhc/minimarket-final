import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiResult} from '../src/network/apiResult.ts';
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
const problem='No se pudo guardar. Revisa los datos del formulario antes de continuar.';
test('retains known field/conflict messages from the application instead of a generic error',async()=>{
 await assert.rejects(apiResult(json(409,{error:'Ya existe una caja con ese código.'}),problem),{message:'Ya existe una caja con ese código.'});
});
test('uses recoverable messages for denied, expired, conflict and non-JSON errors',async()=>{
 for(const [status,message] of [[401,/iniciar sesión/],[403,/rol/],[409,/Actualiza la vista/],[400,/Revisa los datos/],[502,/administrador/]]){
  await assert.rejects(apiResult(new Response('<html>technical placeholder</html>',{status,headers:{'content-type':'text/html'}}),problem),message);
 }
});
test('does not display failed response parser diagnostics or internal details',async()=>{
 await assert.rejects(apiResult(new Response('{truncated',{headers:{'content-type':'application/json'}}),problem),/Consulta el estado/);
 await assert.rejects(apiResult(json(500,{error:'technical placeholder'}),problem),error=>!/technical placeholder/.test(error.message));
 assert.deepEqual(await apiResult(json(200,{id:'1'}),problem),{id:'1'});
});
