import type { AddressInfo } from 'node:net';
import express from 'express';
import { describe, expect, it } from 'vitest';
import { ROLES } from '../src/modules/auth/domain/User.js';
import { authErrorHandler } from '../src/modules/auth/infrastructure/http/authRoutes.js';
import { catalogErrorHandler, createCatalogRouter } from '../src/modules/catalog/infrastructure/http/catalogRoutes.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';

describe('Permisos HTTP de categorías', () => {
  it('permite la escritura de categorías a administración y almacén sin habilitar productos al almacén', async () => {
    const read = 'catalog:read', write = 'catalog:categories:write';
    const actors = {
      admin: { role: ROLES.ADMINISTRADOR, permissions: [read, write, 'catalog:write'] },
      warehouse: { role: ROLES.ALMACENERO, permissions: [read, write] },
      warehouseReadOnly: { role: ROLES.ALMACENERO, permissions: [read] },
      cashier: { role: ROLES.CAJERO, permissions: [read, write] },
    };
    const app = express();
    app.use(express.json());
    // Test only: isolate authorization from the session authentication tested elsewhere.
    app.use((req, res, next) => {
      res.locals.user = actors[req.header('test-actor') as keyof typeof actors];
      next();
    });
    app.use(createCatalogRouter(new MemoryCatalogRepository()), catalogErrorHandler, authErrorHandler);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const request = async (actor: keyof typeof actors, path: string, method: string, data?: unknown) => fetch(base+path, {
      method, headers: {'test-actor':actor,'content-type':'application/json'}, body:JSON.stringify(data),
    });
    try {
      expect((await request('cashier','/categories','GET')).status).toBe(200);
      expect((await request('cashier','/categories','POST',{name:'No autorizada'})).status).toBe(403);
      expect((await request('warehouseReadOnly','/categories','POST',{name:'No autorizada'})).status).toBe(403);
      expect((await request('warehouse','/products','POST',{name:'No autorizado'})).status).toBe(403);
      const created=await request('admin','/categories','POST',{name:'Frutos Secos'});
      expect(created.status).toBe(201);
      const { id }=await created.json();
      const updated=await request('warehouse','/categories/'+id,'PUT',{name:'Mix de frutos',description:'Sin sal'});
      expect(updated.status).toBe(200);
      expect(await updated.json()).toMatchObject({id,name:'Mix de frutos',description:'Sin sal',codePrefix:'FRU'});
    } finally {
      await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    }
  });
});
