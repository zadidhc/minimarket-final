import {describe,it,expect,vi} from 'vitest';
import {validateBusiness,validateBranch,validateLogo,OrganizationService,type OrganizationRepository} from '../src/modules/organization/application/OrganizationService.js';
import type {AuthUser} from '../src/modules/auth/domain/User.js';
import {PrismaOrganizationRepository} from '../src/modules/organization/infrastructure/PrismaOrganizationRepository.js';
import type {PrismaClient} from '../src/generated/prisma/client.js';
const business={trade_name:'Minimarket Primavera',legal_name:'Primavera SAC',ruc:'20000000001',email:'contacto@example.com',phone:'014400100',tax_address:'Av. Principal',tax_regime:'RMT'};
const branch={code:'s02',name:'Sucursal Central',address:'Av. Central',phone:'',ubigeo_code:'150122',establishment_code:'0002',tax_configuration:'GENERAL'};
describe('organization input validation',()=>{
 it('validates the DDL domains and retains existing logo when absent',()=>{
  expect(validateBusiness(business)).not.toHaveProperty('logo_url');
  expect(validateBusiness({...business,logo_url:null}).logo_url).toBeNull();
  expect(()=>validateBusiness({...business,ruc:'123'})).toThrow('11 dígitos');
  expect(()=>validateBusiness({...business,tax_regime:'INVALIDO'})).toThrow('régimen');
  expect(()=>validateBusiness({...business,email:'correo'})).toThrow('correo');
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
 it('validates the branch identifier before forwarding deletion',async()=>{
  const remove=vi.fn().mockResolvedValue({id:'2'});
  const svc=new OrganizationService({deleteBranch:remove} as unknown as OrganizationRepository);
  const actor={id:'1',branchId:'1'} as AuthUser;
  expect(()=>svc.deleteBranch(actor,'0')).toThrow('Sucursal inválida');
  expect(remove).not.toHaveBeenCalled();
  await expect(svc.deleteBranch(actor,'2')).resolves.toEqual({id:'2'});
  expect(remove).toHaveBeenCalledWith(actor,'2');
 });
 it('does not forward invalid states or identifiers to the repository',()=>{
  const repo={setBranchStatus:vi.fn()} as unknown as OrganizationRepository;
  const svc=new OrganizationService(repo);const actor={id:'1',branchId:'1'} as AuthUser;
  expect(()=>svc.setBranchStatus(actor,'1',{status:'ACTIVO'})).toThrow('Estado inválido');
  expect(()=>svc.setBranchStatus(actor,'abc',{status:'ACTIVA'})).toThrow('Sucursal inválida');
  expect(repo.setBranchStatus).not.toHaveBeenCalled();
 });
});

describe('branch deletion guard',()=>{
 const actor={id:'1',branchId:'1'} as AuthUser;
 const setup=(status:string,id='2')=>{
  const deleteMany=vi.fn().mockResolvedValue({count:1});
  const tx={$queryRaw:vi.fn().mockResolvedValueOnce([{id:'10',role:'ADMINISTRADOR',permission:true}]).mockResolvedValueOnce([{id:'10'}]).mockResolvedValueOnce([{id,status}]),branches:{deleteMany}};
  const db={$transaction:async(fn:(value:unknown)=>unknown)=>fn(tx)} as unknown as PrismaClient;
  return {repo:new PrismaOrganizationRepository(db),deleteMany};
 };
 it('never deletes an active branch',async()=>{
  const {repo,deleteMany}=setup('ACTIVA');
  await expect(repo.deleteBranch(actor,'2')).rejects.toThrow('Desactiva la sucursal');
  expect(deleteMany).not.toHaveBeenCalled();
 });
 it('deletes only the inactive branch within the authorized business',async()=>{
  const {repo,deleteMany}=setup('INACTIVA');
  await expect(repo.deleteBranch(actor,'2')).resolves.toEqual({id:'2'});
  expect(deleteMany).toHaveBeenCalledWith({where:{id:2n,business_id:10n,status:'INACTIVA'}});
 });
 it('protects the session branch and preserves referenced branches',async()=>{
  const own=setup('INACTIVA','1');
  await expect(own.repo.deleteBranch(actor,'01')).rejects.toThrow('propia sesión');
  expect(own.deleteMany).not.toHaveBeenCalled();
  const referenced=setup('INACTIVA');
  referenced.deleteMany.mockRejectedValueOnce({code:'P2003'});
  await expect(referenced.repo.deleteBranch(actor,'2')).rejects.toThrow('registros asociados');
 });
});

it('valida contactos incompletos y correos mal formados también en el servidor',()=>{
  for(const phone of ['123456','--------','+51 123'])expect(()=>validateBusiness({...business,phone})).toThrow();
  for(const phone of ['987654321','062123456','+51987654321','+51 62 123456',''])expect(()=>validateBranch({...branch,phone})).not.toThrow();
  for(const email of ['a@dominio','a@-dominio.com','a..b@dominio.com','a@dominio.123'])expect(()=>validateBusiness({...business,email})).toThrow();
  expect(()=>validateBusiness({...business,email:'ana+ventas@ejemplo.com'})).not.toThrow();
});
