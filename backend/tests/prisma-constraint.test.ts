import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaOrganizationRepository } from '../src/modules/organization/infrastructure/PrismaOrganizationRepository.js';
import { isPrismaUniqueViolation } from '../src/shared/infrastructure/prisma/prismaConstraint.js';

describe('Señal tipada de unicidad en PostgreSQL mediante Prisma', () => {
  it.each([
    {code:'P2002'},
    {code:'23505'},
    {code:'P2010',meta:{code:'23505'}},
    {code:'P2010',meta:{driverAdapterError:{cause:{kind:'UniqueConstraintViolation',originalCode:'23505'}}}},
    {code:'P2010',meta:{driverAdapterError:{cause:{kind:'UniqueConstraintViolation'}}}},
  ])('reconoce %j', issue => expect(isPrismaUniqueViolation(issue)).toBe(true));

  it.each([
    null,
    {code:'P2010'},
    {code:'P2010',meta:{driverAdapterError:{cause:{kind:'ForeignKeyConstraintViolation',originalCode:'23503'}}}},
    {code:'P2010',meta:{driverAdapterError:{cause:{originalCode:'23514'}}}},
    new Error('23505'),
  ])('no confunde otros errores ni examina sus mensajes', issue => expect(isPrismaUniqueViolation(issue)).toBe(false));

  it('traduce el conflicto de unicidad al error de dominio del adaptador de organización', async () => {
    const db = {$transaction: async () => {
      throw {code:'P2010',meta:{driverAdapterError:{cause:{kind:'UniqueConstraintViolation',originalCode:'23505'}}}};
    }} as unknown as PrismaClient;
    const repository = new PrismaOrganizationRepository(db);
    const actor = {id:'1',username:'qa',fullName:'QA',role:'ADMINISTRADOR',branchId:'1',branchName:'QA',permissions:['organization:manage']};
    await expect(repository.updateBusiness(actor,{
      trade_name:'Prueba',legal_name:'Prueba',ruc:'20999999999',tax_regime:'GENERAL',phone:null,email:null,tax_address:null,
    })).rejects.toMatchObject({kind:'conflict',message:'El código o RUC ya está registrado.'});
  });
});
