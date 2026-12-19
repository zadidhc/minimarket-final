import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthService } from '../src/modules/auth/application/use-cases/AuthService.js';
import { HmacTokenService } from '../src/modules/auth/infrastructure/security/HmacTokenService.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { PrismaSessionActivityStore } from '../src/modules/auth/infrastructure/persistence/PrismaSessionActivityStore.js';
import { PrismaUserRepository } from '../src/modules/auth/infrastructure/persistence/PrismaUserRepository.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import { getPrismaClient, disconnectPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';
import { TEST_SECRET } from './helpers/auth.js';

const database=process.env.RECEIPTS_IT_DATABASE_URL;
const password=process.env.DEV_SEED_PASSWORD;
const suite=database && password?describe:describe.skip;
suite('RNF-10 HTTP + PostgreSQL aislado',()=>{
  const ids:string[]=[];
  const signer=new HmacTokenService(TEST_SECRET, 8*60*60);
  let server:Server, origin:string;
  const db=()=>getPrismaClient(database);
  beforeAll(async()=>{
    const repo=new PrismaUserRepository(db());
    const service=new AuthService(repo,new ScryptPasswordHasher(),signer,new PrismaSessionActivityStore(db()));
    await new Promise<void>(resolve=>{server=createApp(new MemoryCatalogRepository(),service).listen(0,'127.0.0.1',resolve)});
    origin='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  });
  afterAll(async()=>{
    for(const id of ids) await db().$executeRaw`DELETE FROM public.auth_sessions WHERE session_id=${id}::uuid`;
    if(server) await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    await disconnectPrismaClient();
  });
  async function login(){
    const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'cajero',password})});
    expect(r.status).toBe(200);
    const {token}=await r.json() as {token:string};
    const id=signer.verify(token)!.sessionId;ids.push(id);
    return {token,id};
  }
  const me=(token:string)=>fetch(origin+'/api/auth/me',{headers:{Authorization:`Bearer ${token}`}});
  it('renueva la activa en PostgreSQL y no revive otra a los 30 minutos',async()=>{
    const current=await login(), idle=await login();
    await db().$executeRaw`UPDATE public.auth_sessions SET last_seen_at=clock_timestamp()-interval '29 minutes' WHERE session_id=${current.id}::uuid`;
    await db().$executeRaw`UPDATE public.auth_sessions SET last_seen_at=clock_timestamp()-interval '30 minutes' WHERE session_id=${idle.id}::uuid`;
    const before=await db().$queryRaw<{age:number}[]>`SELECT extract(epoch from clock_timestamp()-last_seen_at)::float8 AS age FROM public.auth_sessions WHERE session_id=${current.id}::uuid`;
    expect(before[0]!.age).toBeGreaterThan(1700);
    expect((await fetch(origin+'/health')).status).toBe(200);
    expect((await me(idle.token)).status).toBe(401);
    expect((await me(current.token)).status).toBe(200);
    const after=await db().$queryRaw<{age:number}[]>`SELECT extract(epoch from clock_timestamp()-last_seen_at)::float8 AS age FROM public.auth_sessions WHERE session_id=${current.id}::uuid`;
    expect(after[0]!.age).toBeLessThan(10);
    expect((await me(idle.token)).status).toBe(401);
    expect((await fetch(origin+'/api/auth/logout',{method:'POST',headers:{Authorization:`Bearer ${current.token}`}})).status).toBe(204);
    expect((await me(current.token)).status).toBe(401);
  });
});
