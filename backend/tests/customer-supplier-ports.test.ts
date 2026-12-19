import {describe,expect,it,vi} from 'vitest';
import {CustomerService,type CustomerRepository} from '../src/modules/customers/application/CustomerService.js';
import type {CustomerRecord} from '../src/modules/customers/domain/Customer.js';
import {SupplierService} from '../src/modules/procurement/application/use-cases/SupplierService.js';
import type {SupplierRepository} from '../src/modules/procurement/application/ports/SupplierRepository.js';
import type {Supplier} from '../src/modules/procurement/domain/Supplier.js';

const customer:CustomerRecord={id:'7',document_type:'CE',document_number:'QA000001',legal_name:'Cliente QA',phone:null,email:null,person_type:'NATURAL'};
const supplier:Supplier={id:'1',ruc:'20000000006',legalName:'Proveedor QA',representativeName:'Representante QA',phone:null,email:null,address:null,hasReceipts:true};
function customerFixture(){
 const repo={
   list:vi.fn<CustomerRepository['list']>().mockResolvedValue({items:[customer],total:1}),
   find:vi.fn<CustomerRepository['find']>().mockResolvedValue(customer),
   create:vi.fn<CustomerRepository['create']>().mockResolvedValue(customer),
   update:vi.fn<CustomerRepository['update']>().mockResolvedValue(customer),
 };
 return {repo,service:new CustomerService(repo)};
}
function supplierFixture(){
 const repo={
   isSingleBusinessForBranch:vi.fn<SupplierRepository['isSingleBusinessForBranch']>().mockResolvedValue(true),
   list:vi.fn<SupplierRepository['list']>().mockResolvedValue({items:[supplier],total:1}),
   get:vi.fn<SupplierRepository['get']>().mockResolvedValue(supplier),
   create:vi.fn<SupplierRepository['create']>().mockResolvedValue(supplier),
   update:vi.fn<SupplierRepository['update']>().mockResolvedValue(supplier),
 };
 return {repo,service:new SupplierService(repo)};
}
describe('Clientes por su puerto, sin HTTP ni PostgreSQL',()=>{
 it('normaliza nombre y documento, delegando el ámbito de sucursal al repositorio',async()=>{
   const {repo,service}=customerFixture();
   await service.create('2',{document_type:'CE',document_number:' qa000001 ',legal_name:' Cliente QA '});
   expect(repo.create).toHaveBeenCalledWith('2',{document_type:'CE',document_number:'QA000001',legal_name:'Cliente QA',phone:null,email:null});
   await expect(service.find('2','7')).resolves.toEqual(customer);
   expect(repo.find).toHaveBeenCalledWith('2',7n);
 });
 it('separa paginación inválida de un cliente no hallado y no muta ante entrada inválida',async()=>{
   const {repo,service}=customerFixture();
   await expect(service.list('2',{q:'  QA  ',limit:'10',offset:'5'})).resolves.toMatchObject({limit:10,offset:5,total:1});
   expect(repo.list).toHaveBeenCalledWith('2',{q:'QA',limit:10,offset:5});
   await expect(service.list('2',{limit:'51'})).rejects.toMatchObject({statusCode:400});
   expect(()=>service.create('2',{document_type:'CE',document_number:'',legal_name:'QA'})).toThrow();
   expect(repo.create).not.toHaveBeenCalled();
   repo.update.mockResolvedValueOnce(null);
   await expect(service.update('2','7',customer)).rejects.toMatchObject({statusCode:404});
 });
});
describe('Proveedores por su puerto, sin HTTP ni PostgreSQL',()=>{
 it('limita la operación global a la sucursal de una instalación de un solo negocio',async()=>{
   const {repo,service}=supplierFixture();
   await expect(service.assertScope('2')).resolves.toBeUndefined();
   repo.isSingleBusinessForBranch.mockResolvedValueOnce(false);
   await expect(service.assertScope('2')).rejects.toMatchObject({statusCode:403});
   await expect(service.assertScope('0')).rejects.toMatchObject({statusCode:403});
   expect(repo.isSingleBusinessForBranch).toHaveBeenCalledTimes(2);
 });
 it('expone el conflicto de historial y no convierte un duplicado en éxito',async()=>{
   const {repo,service}=supplierFixture();
   await expect(service.get('1')).resolves.toEqual(supplier);
   await expect(service.list({q:' QA ',page:0,pageSize:100})).resolves.toMatchObject({total:1});
   expect(repo.list).toHaveBeenCalledWith({q:'QA',page:1,pageSize:50});
   repo.create.mockResolvedValueOnce('duplicate');
   await expect(service.create(supplier)).rejects.toMatchObject({statusCode:409});
   repo.update.mockResolvedValueOnce('linked-ruc');
   await expect(service.update('1',supplier)).rejects.toMatchObject({statusCode:409});
   repo.update.mockResolvedValueOnce('missing');
   await expect(service.update('1',supplier)).rejects.toMatchObject({statusCode:404});
 });
});
