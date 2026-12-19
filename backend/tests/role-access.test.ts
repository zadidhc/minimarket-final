import {describe, expect, it} from 'vitest';
import {editableGrants,roleAccessPatch,roleAccessRevision,validateRoleAccessChange,type RoleProfile} from '../src/modules/roles/domain/RoleAccess.js';

function profile(name:string, grants:string[]):RoleProfile {
 const description='Antes';
 return {id:'1',name,status:'ACTIVO',description,userCount:1,grants,editableProfile:true,
  editableGrants:editableGrants(name,[...grants,'inventory:read','inventory:write','sales:manage','users:manage']),
  revision:roleAccessRevision(description,'ACTIVO',grants)};
}
const patch=(role:RoleProfile,grants:string[])=>({description:null,grants,revision:role.revision});
describe('política de perfiles',()=>{
 it('impide ampliar un rol operativo y quitar acceso administrativo esencial',()=>{
  const w=profile('ALMACENERO',['inventory:read','catalog:read']), a=profile('ADMINISTRADOR',['users:manage','dashboard:view']);
  expect(()=>validateRoleAccessChange(w,patch(w,[...w.grants,'sales:manage']),false)).toThrowError('ROLE_ACCESS_PROTECTED_GRANT');
  expect(()=>validateRoleAccessChange(a,patch(a,['dashboard:view']),false)).toThrowError('ROLE_ACCESS_PROTECTED_GRANT');
 });
 it('marca una revisión antigua y controla dependencia de lectura',()=>{
  const w=profile('ALMACENERO',['catalog:read','inventory:read','inventory:write']);
  expect(()=>validateRoleAccessChange(w,{...patch(w,w.grants),revision:'stale'},false)).toThrowError('ROLE_ACCESS_STALE');
  expect(()=>validateRoleAccessChange(w,patch(w,['catalog:read','inventory:write']),false)).toThrowError('ROLE_ACCESS_READ_REQUIRED');
  expect(()=>validateRoleAccessChange(w,patch(w,['catalog:read']),false)).not.toThrow();
 });
 it('protege el cierre y pendientes de caja mientras exista un turno abierto',()=>{
  const c=profile('CAJERO',['catalog:read','cash:manage','sales:manage']);
  for(const key of ['sales:manage','cash:manage']){
   const next=patch(c,c.grants.filter(x=>x!==key));
   expect(()=>validateRoleAccessChange(c,next,true)).toThrowError('ROLE_ACCESS_OPEN_SHIFT');
   expect(()=>validateRoleAccessChange(c,next,false)).not.toThrow();
  }
 });
 it('rechaza campos desconocidos, duplicados y descripción larga',()=>{
  expect(()=>roleAccessPatch({name:'X',description:null,grants:[],revision:'r'})).toThrowError('ROLE_ACCESS_BAD_FORM');
  expect(()=>roleAccessPatch({description:null,grants:['a','a'],revision:'r'})).toThrowError('ROLE_ACCESS_BAD_FORM');
  expect(()=>roleAccessPatch({description:'x'.repeat(501),grants:[],revision:'r'})).toThrowError('ROLE_ACCESS_BAD_DESCRIPTION');
  expect(roleAccessPatch({description:'  Revisado  ',grants:['a'],revision:'r'}).description).toBe('Revisado');
 });
});
