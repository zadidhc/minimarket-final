import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createManagementRouter } from '../src/modules/organization/infrastructure/managementRoutes.js';
import { authErrorHandler } from '../src/modules/auth/infrastructure/http/authRoutes.js';
import { errorHandler } from '../src/shared/http/error-handler.js';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const overview = vi.fn(async () => ({ metrics: {} }));
const inventory = vi.fn(async () => []);
let server:Server;
let base:string;
beforeAll(async()=>{
  const app=express();
  // Simulated authenticated context, used only in this isolated route test.
  app.use((req,res,next)=>{const role=req.get('x-test-role');if(role)res.locals.user={id:'1',branchId:'7',role,permissions:[]};next()});
  app.use('/api',createManagementRouter(()=>({overview,inventory})));
  app.use(authErrorHandler);app.use(errorHandler);
  await new Promise<void>(r=>{server=app.listen(0,'127.0.0.1',()=>r())});
  base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
});
afterAll(async()=>{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))});
describe('management read routes',()=>{
  it('requires admin for overview',async()=>{
    expect((await fetch(base+'/api/admin/overview')).status).toBe(401);
    expect((await fetch(base+'/api/admin/overview',{headers:{'x-test-role':'CAJERO'}})).status).toBe(403);
  });
  it('forwards authenticated scope and optional branch filter',async()=>{
    expect((await fetch(base+'/api/admin/overview?branchId=9',{headers:{'x-test-role':'ADMINISTRADOR'}})).status).toBe(200);
    expect(overview).toHaveBeenCalledWith('7','9');
  });
  it('rejects invalid branch ids',async()=>{
    expect((await fetch(base+'/api/admin/overview?branchId=abc',{headers:{'x-test-role':'ADMINISTRADOR'}})).status).toBe(400);
  });
  it('uses warehouse actor branch and rejects cashier inventory access',async()=>{
    expect((await fetch(base+'/api/workspace/inventory?branchId=9',{headers:{'x-test-role':'ALMACENERO'}})).status).toBe(200);
    expect(inventory).toHaveBeenCalledWith('7');
    expect((await fetch(base+'/api/workspace/inventory',{headers:{'x-test-role':'CAJERO'}})).status).toBe(403);
  });
});
