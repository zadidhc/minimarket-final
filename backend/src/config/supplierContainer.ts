import {usesPrisma} from './persistenceMode.js';
import {SupplierService} from '../modules/procurement/application/use-cases/SupplierService.js';
import {PrismaSupplierRepository} from '../modules/procurement/infrastructure/persistence/PrismaSupplierRepository.js';
import {SupplierError} from '../modules/procurement/domain/Supplier.js';
import {getPrismaClient} from '../shared/infrastructure/prisma/prismaClient.js';

let instance:SupplierService|undefined;

export function supplierService():SupplierService {
  if(!usesPrisma())throw new SupplierError('La gestión de proveedores requiere PostgreSQL.',503);
  return instance??=new SupplierService(new PrismaSupplierRepository(getPrismaClient()));
}
