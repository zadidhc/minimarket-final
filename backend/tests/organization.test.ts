import {describe,it,expect,vi} from 'vitest';
import {validateBusiness,validateBranch,validateLogo,OrganizationService,type OrganizationRepository} from '../src/modules/organization/application/OrganizationService.js';
import type {AuthUser} from '../src/modules/auth/domain/User.js';
const business={trade_name:'Minimarket Primavera',legal_name:'Primavera SAC',ruc:'20000000001',email:'contacto@example.com',phone:'014400100',tax_address:'Av. Principal',tax_regime:'RMT'};
const branch={code:'s02',name:'Sucursal Central',address:'Av. Central',phone:'',ubigeo_code:'150122',establishment_code:'0002',tax_configuration:'GENERAL'};
describe('organization input validation',()=>{
 it('validates the DDL domains and retains existing logo when absent',()=>{
  expect(validateBusiness(business)).not.toHaveProperty('logo_url');
  expect(validateBusiness({...business,logo_url:null}).logo_url).toBeNull();
  expect(()=>validateBusiness({...business,ruc:'123'})).toThrow('11 dígitos');
  expect(()=>validateBusiness({...business,tax_regime:'INVALIDO'})).toThrow('régimen');
  expect(()=>validateBusiness({...business,email:'correo'})).toThrow('Correo');
 });
 it('rejects executable or oversized logo data and accepts a valid image signature',()=>{
  expect(()=>validateLogo('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
  expect(()=>validateLogo('data:image/png;base64,AAAA')).toThrow();
  expect(()=>validateLogo('a'.repeat(525001))).toThrow();
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jzF0AAAAASUVORK5CYII=';
  expect(validateLogo(image)).toBe(image);
 });
 it('normalizes branch code and validates fiscal and ubigeo codes',()=>{
  expect(validateBranch(branch)).toMatchObject({code:'S02',phone:null,ubigeo_code:'150122'});
  expect(()=>validateBranch({...branch,establishment_code:'2'})).toThrow('4 dígitos');
  expect(()=>validateBranch({...branch,ubigeo_code:'999'})).toThrow('6 dígitos');
  expect(()=>validateBranch({...branch,tax_configuration:'OTRO'})).toThrow();
 });
 it('does not forward invalid states or identifiers to the repository',()=>{
  const repo={setBranchStatus:vi.fn()} as unknown as OrganizationRepository;
  const svc=new OrganizationService(repo);const actor={id:'1',branchId:'1'} as AuthUser;
  expect(()=>svc.setBranchStatus(actor,'1',{status:'ACTIVO'})).toThrow('Estado inválido');
  expect(()=>svc.setBranchStatus(actor,'abc',{status:'ACTIVA'})).toThrow('Sucursal inválida');
  expect(repo.setBranchStatus).not.toHaveBeenCalled();
 });
});
