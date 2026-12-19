import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createManagementRouter } from '../src/modules/organization/infrastructure/managementRoutes.js';
import { authErrorHandler } from '../src/modules/auth/infrastructure/http/authRoutes.js';
import { errorHandler } from '../src/shared/http/error-handler.js';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const overview = vi.fn(async () => ({ metrics: {}, users: [{id:'7'}], roles: [{id:'3'}] }));
const inventory = vi.fn(async () => []);
const inventoryAvailability = vi.fn(async () => [{id:'11',stock:'1.000',low:true}]);
const inventoryPage = vi.fn(async () => ({items:[],total:0}));
let server:Server;
let base:string;
beforeAll(async()=>{
  const app=express();
  // Simulated authenticated context, used only in this isolated route test.
  app.use((req,res,next)=>{const role=req.get('x-test-role');if(role)res.locals.user={id:'1',branchId:'7',role,permissions:(req.get('x-test-permissions') ?? (role==='ADMINISTRADOR'?'dashboard:view,users:manage':role==='ALMACENERO'?'inventory:read':'')).split(',').filter(Boolean)};next()});
  app.use('/api',createManagementRouter(()=>({overview,inventory,inventoryPage,inventoryAvailability})));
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
  it('evaluates the matching feature permission and masks the account directory',async()=>{
    const restricted=await fetch(base+'/api/admin/overview',{headers:{'x-test-role':'ADMINISTRADOR','x-test-permissions':'catalog:read'}});
    expect(restricted.status).toBe(403);
    const dashboard=await fetch(base+'/api/admin/overview',{headers:{'x-test-role':'ADMINISTRADOR','x-test-permissions':'dashboard:view'}});
    expect(dashboard.status).toBe(200);
    await expect(dashboard.json()).resolves.toMatchObject({users:[],roles:[]});
    expect((await fetch(base+'/api/workspace/inventory',{headers:{'x-test-role':'ALMACENERO','x-test-permissions':'catalog:read'}})).status).toBe(403);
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
  it('keeps product availability in the authorized branch and filters requested IDs',async()=>{
    const path=base+'/api/workspace/inventory/availability';
    const headers={'x-test-role':'ALMACENERO'};
    const response=await fetch(path+'?ids=11,11,12&branchId=9',{headers});
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual([{id:'11',stock:'1.000',low:true}]);
    expect(inventoryAvailability).toHaveBeenCalledWith('7',['11','12']);
    for(const query of ['','?ids=0','?ids=x','?ids=9223372036854775808','?ids=1&ids=2']){
      expect((await fetch(path+query,{headers})).status).toBe(400);
    }
    expect((await fetch(path+'?ids=11',{headers:{'x-test-role':'CAJERO'}})).status).toBe(403);
    expect((await fetch(path+'?ids=11',{headers:{...headers,'x-test-permissions':'catalog:read'}})).status).toBe(403);
  });
  it('validates inventory paging, keeping every request in the authenticated branch',async()=>{
    const headers={'x-test-role':'ALMACENERO'};
    const list='/api/workspace/inventory/list';
    const result=await fetch(base+list+'?branchId=9&q=%25rice%20&page=22&pageSize=25',{headers});
    expect(result.status).toBe(200);
    await expect(result.json()).resolves.toEqual({items:[],total:0});
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(inventoryPage).toHaveBeenCalledWith('7',{q:'%rice',page:22,pageSize:25});
    for(const query of ['page=0','page=1.2','pageSize=51','q=a&q=b','q=%00']){
      expect((await fetch(base+list+'?'+query,{headers})).status).toBe(400);
    }
    expect((await fetch(base+list,{headers:{'x-test-role':'CAJERO'}})).status).toBe(403);
  });
});
