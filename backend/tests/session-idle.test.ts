import {describe,expect,it} from 'vitest';
import {AuthService} from '../src/modules/auth/application/use-cases/AuthService.js';
import {SESSION_IDLE_MS} from '../src/modules/auth/application/ports/SessionActivityStore.js';
import {MemorySessionActivityStore} from '../src/modules/auth/infrastructure/persistence/MemorySessionActivityStore.js';
import {MemoryUserRepository} from '../src/modules/auth/infrastructure/persistence/MemoryUserRepository.js';
import {HmacTokenService} from '../src/modules/auth/infrastructure/security/HmacTokenService.js';
import type {UserCredentials} from '../src/modules/auth/domain/User.js';
import {TEST_SECRET} from './helpers/auth.js';

const seed:UserCredentials={id:'99',username:'qa',fullName:'Persona de QA',branchId:'1',branchName:'Sede QA',
  status:'ACTIVO',role:'CAJERO',permissions:['catalog:read'],passwordHash:'fixture'};
const hasher={hash:async()=>seed.passwordHash,verify:async()=>true};
const memory=(ttl=8*60*60)=>{
  let time=Date.parse('2026-12-19T20:00:00Z');
  const now=()=>time;
  const signer=new HmacTokenService(TEST_SECRET,ttl,now);
  const sessions=new MemorySessionActivityStore(now), users=new MemoryUserRepository([seed]);
  return {signer,auth:new AuthService(users,hasher,signer,sessions),advance:(ms:number)=>{time+=ms}};
};
const invalid={statusCode:401};

describe('RNF-10: sesión por inactividad, sin servidor HTTP ni base',()=>{
  it('extiende solo la sesión activa, expira a los 30 minutos exactos y no la reactiva',async()=>{
    const {auth,advance}=memory();
    const a=await auth.login('qa','prueba');
    const b=await auth.login('qa','prueba');
    expect(a.token).not.toEqual(b.token);
    advance(29*60*1000);
    await expect(auth.authenticateCurrent(a.token)).resolves.toMatchObject({id:'99'});
    advance(60*1000);
    await expect(auth.authenticateCurrent(b.token)).rejects.toMatchObject(invalid);
    advance(29*60*1000);
    await expect(auth.authenticateCurrent(a.token)).rejects.toMatchObject(invalid);
    await expect(auth.authenticateCurrent(a.token)).rejects.toMatchObject(invalid);
  });
  it('no acepta un portador sin sesión registrada y cerrar una sesión no cierra las otras',async()=>{
    const {auth,signer}=memory();
    const a=await auth.login('qa','prueba'), b=await auth.login('qa','prueba');
    await expect(auth.authenticateCurrent(signer.issue(a.user).token)).rejects.toMatchObject(invalid);
    await auth.logout(a.token);
    await expect(auth.authenticateCurrent(a.token)).rejects.toMatchObject(invalid);
    await expect(auth.authenticateCurrent(b.token)).resolves.toMatchObject({id:'99'});
  });
  it('el límite absoluto sigue aplicando aun con actividad',async()=>{
    const {auth,advance}=memory(40*60);
    const a=await auth.login('qa','prueba');
    advance(20*60*1000);
    await auth.authenticateCurrent(a.token);
    advance(20*60*1000);
    await expect(auth.authenticateCurrent(a.token)).rejects.toMatchObject(invalid);
    expect(SESSION_IDLE_MS).toBe(1_800_000);
  });
});
