import {MemorySessionActivityStore} from '../src/modules/auth/infrastructure/persistence/MemorySessionActivityStore.js';
import {describe,expect,it} from 'vitest';
import {AuthService} from '../src/modules/auth/application/use-cases/AuthService.js';
import {MemoryUserRepository} from '../src/modules/auth/infrastructure/persistence/MemoryUserRepository.js';
import {HmacTokenService} from '../src/modules/auth/infrastructure/security/HmacTokenService.js';
import type {UserCredentials} from '../src/modules/auth/domain/User.js';
import {TEST_SECRET} from './helpers/auth.js';

const seed:UserCredentials={
  id:'91',username:'cuenta-prueba',fullName:'Cuenta de prueba',branchId:'1',branchName:'Sucursal 1',
  status:'ACTIVO',branchStatus:'ACTIVA',role:'ALMACENERO',roleStatus:'ACTIVO',
  permissions:['procurement:manage','catalog:read'],passwordHash:'fixture',
};
const dummy={hash:async()=>seed.passwordHash,verify:async()=>true};
function fixture() {
  const repo=new MemoryUserRepository([seed]);
  const service=new AuthService(repo,dummy,new HmacTokenService(TEST_SECRET,60),new MemorySessionActivityStore());
  return {repo,service};
}

describe('Sesión frente a configuración vigente',()=>{
  it.each([
    {status:'INACTIVO'}, {roleStatus:'INACTIVO'}, {branchStatus:'INACTIVA'},
    {id:'92'}, {branchId:'2'}, {role:'CAJERO'}, {permissions:['catalog:read']},
    {permissions:[...seed.permissions,'inventory:write']},
  ])('pide nuevo inicio de sesión tras un cambio administrativo %j',async change=>{
    const {repo,service}=fixture();
    const old=await service.login(seed.username,'prueba');
    repo.add({...seed,...change});
    await expect(service.authenticateCurrent(old.token)).rejects.toMatchObject({statusCode:401});
  });

  it('no invalida por reordenar permisos ni expone datos internos al refrescar el perfil',async()=>{
    const {repo,service}=fixture();
    const issued=await service.login(seed.username,'prueba');
    repo.add({...seed,fullName:'Nombre vigente',permissions:[...seed.permissions].reverse()});
    const current=await service.authenticateCurrent(issued.token);
    expect(current).toEqual({...issued.user,fullName:'Nombre vigente',permissions:[...seed.permissions].reverse()});
    expect(current).not.toHaveProperty('passwordHash');
    expect(current).not.toHaveProperty('status');
  });
});
