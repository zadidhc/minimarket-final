/**
 * Diseñado para una base PostgreSQL aislada con esquema/semillas.
 * Ejecutar con CUSTOMERS_IT_DATABASE_URL (distinta de cualquier base compartida).
 */
import {randomBytes, randomInt} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import { CustomerService } from '../src/modules/customers/application/CustomerService.js';
import { PrismaCustomerRepository } from '../src/modules/customers/infrastructure/PrismaCustomerRepository.js';
import { disconnectPrismaClient,getPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';
const databaseUrl=process.env.CUSTOMERS_IT_DATABASE_URL;
const prefix='IT'+randomBytes(4).toString('hex').toUpperCase();
const fakeRuc='20'+String(randomInt(100000000,999999999));
const data=(suffix:string,name='QA Customer '+prefix)=>({document_type:'CE',document_number:prefix+suffix,legal_name:name,phone:'987654321',email:'qa@example.invalid'});
describe.skipIf(!databaseUrl)('PostgreSQL: registro de clientes',()=>{
 let db:ReturnType<typeof getPrismaClient>;
 let service: CustomerService;
 let branchId:string;
 beforeAll(async()=>{
  db=getPrismaClient(databaseUrl);
  const [branch]=await db.branches.findMany({select:{id:true},take:1});
  if(!branch)throw Error('Falta sucursal de pruebas.');
  branchId=String(branch.id);
  service=new CustomerService(new PrismaCustomerRepository(db));
 });
 afterAll(async()=>{
  if(!db)return;
  await db.customers.deleteMany({where:{document_number:{startsWith:prefix, mode:'insensitive'}}});
  await db.businesses.deleteMany({where:{ruc:fakeRuc}});
  await disconnectPrismaClient();
 });
 it('registra, encuentra por documento o nombre y actualiza los datos sin cambiar el ID',async()=>{
  const created=await service.create(branchId,data('a','Prueba Cliente % '+prefix));
  expect(created).toMatchObject({person_type:'NATURAL',document_number:prefix+'A'});
  const found=await service.list(branchId,{q:prefix.toLowerCase(),limit:'1'});
  expect(found).toMatchObject({total:1,limit:1,items:[created]});
  expect((await service.list(branchId,{q:'%'})).items).toContainEqual(created);
  expect((await service.list(branchId,{q:'_'})).items).not.toContainEqual(created);
  const edited=await service.update(branchId,created.id,{...data('a'),phone:null,email:null,legal_name:'Actualizado '+prefix});
  expect(edited).toMatchObject({id:created.id,phone:null,email:null});
  expect(await service.find(branchId,created.id)).toEqual(edited);
 });
 it('concurrencia: evita duplicados incluidos códigos de mayúsculas/minúsculas históricas',async()=>{
  const initial=await Promise.allSettled([service.create(branchId,data('B')),service.create(branchId,data('b'))]);
  expect(initial.filter(x=>x.status==='fulfilled')).toHaveLength(1);
  expect(initial.find(x=>x.status==='rejected')).toMatchObject({reason:{statusCode:409,field:'document_number'}});
  const original=await db.customers.create({data:{...data('c'),document_number:(prefix+'c').toLowerCase()}});
  await expect(service.create(branchId,data('C'))).rejects.toMatchObject({statusCode:409});
  const edited=await service.update(branchId,String(original.id),data('C'));
  expect(edited.document_number).toBe(original.document_number);
 });
 it('cierra el acceso a PII en una instalación multiempresa',async()=>{
  const id=(await service.create(branchId,data('D'))).id;
  const other=await db.businesses.create({data:{ruc:fakeRuc,trade_name:'QA',legal_name:'QA',tax_regime:'GENERAL'}});
  try {
    await expect(service.list(branchId,{q:prefix})).rejects.toMatchObject({statusCode:503});
    await expect(service.find(branchId,id)).rejects.toMatchObject({statusCode:503});
    await expect(service.create(branchId,data('E'))).rejects.toMatchObject({statusCode:503});
    await expect(service.update(branchId,id,data('D'))).rejects.toMatchObject({statusCode:503});
  } finally { await db.businesses.delete({where:{id:other.id}}); }
 });
});
