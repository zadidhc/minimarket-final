import {describe,expect,it,vi} from 'vitest';
import type {AuthUser} from '../src/modules/auth/domain/User.js';
import {CashRegisterService,type CashRegisterPort,type RegisterSnapshot} from '../src/modules/cash/application/CashRegisterService.js';
import {RoleAccessService,type RoleAccessPort} from '../src/modules/roles/application/RoleAccessService.js';
import type {RoleProfile} from '../src/modules/roles/domain/RoleAccess.js';

const admin:AuthUser={id:'1',username:'qa-admin',fullName:'Administrador QA',role:'ADMINISTRADOR',branchId:'2',branchName:'Principal',permissions:['organization:manage','users:manage']};
const box:RegisterSnapshot={id:'3',branchId:'2',branch:'Principal',code:'C02',name:'Caja QA',status:'ACTIVA',openShift:false,hasHistory:false,assignedCount:0};
const profile:RoleProfile={id:'8',name:'CAJERO',status:'ACTIVO',description:null,userCount:1,grants:['catalog:read'],editableProfile:true,editableGrants:['cash:manage'],revision:'["ACTIVO"]'};

function registers(){
 const port={
   list:vi.fn<CashRegisterPort['list']>().mockResolvedValue({registers:[box],branches:[],series:[]}),
   save:vi.fn<CashRegisterPort['save']>().mockResolvedValue(box),
   assignments:vi.fn<CashRegisterPort['assignments']>().mockResolvedValue({register:box,cashiers:[]}),
   setAssignment:vi.fn<CashRegisterPort['setAssignment']>().mockResolvedValue({register:box,cashiers:[]}),
 };
 return {port,service:new CashRegisterService(port)};
}
function roles(){
 const port={view:vi.fn<RoleAccessPort['view']>().mockResolvedValue({writable:true,roles:[profile],permissions:[]}),
             save:vi.fn<RoleAccessPort['save']>().mockResolvedValue(profile)};
 return {port,service:new RoleAccessService(port)};
}
describe('Cajas y permisos: casos de uso sin HTTP ni PostgreSQL',()=>{
 it('conserva la identidad del administrador y normaliza altas sin cambiar la sucursal solicitada',async()=>{
   const {port,service}=registers();
   await service.list(admin,undefined);
   await service.list(admin,'2');
   expect(port.list.mock.calls).toEqual([[admin,null],[admin,2n]]);
   await expect(service.save(admin,null,{branchId:'2',code:' c02 ',name:' Caja QA ',status:'ACTIVA'})).resolves.toEqual(box);
   expect(port.save).toHaveBeenCalledWith(admin,null,{branchId:2n,code:'C02',name:'Caja QA',status:'ACTIVA'});
 });
 it('una asignación exige intención booleana y deja al adaptador validar el estado vigente',async()=>{
   const {port,service}=registers();
   expect(()=>service.setAssignment(admin,'3','9',{assigned:'false'})).toThrow();
   expect(port.setAssignment).not.toHaveBeenCalled();
   await service.assignments(admin,'3');
   expect(port.assignments).toHaveBeenCalledWith(admin,3n);
   await service.setAssignment(admin,'3','9',{assigned:false});
   expect(port.setAssignment).toHaveBeenCalledWith(admin,3n,9n,false);
 });
 it('envía a roles el actor, la revisión y la concesión normalizada',async()=>{
   const {port,service}=roles();
   await expect(service.view(admin)).resolves.toMatchObject({writable:true,roles:[profile]});
   await expect(service.save(admin,'8',{description:' Caja QA ',grants:['cash:manage'],revision:profile.revision})).resolves.toEqual(profile);
   expect(port.save).toHaveBeenCalledWith(admin,8n,{description:'Caja QA',grants:['cash:manage'],revision:profile.revision});
 });
 it('roles no llega al adaptador con un perfil inválido o permisos repetidos',()=>{
   const {port,service}=roles();
   const body={description:null,grants:['cash:manage'],revision:profile.revision};
   expect(()=>service.save(admin,'0',body)).toThrow('ROLE_ACCESS_BAD_ID');
   expect(()=>service.save(admin,'8',{...body,grants:['cash:manage','cash:manage']})).toThrow('ROLE_ACCESS_BAD_FORM');
   expect(port.save).not.toHaveBeenCalled();
 });
});
