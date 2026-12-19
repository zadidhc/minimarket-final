import type {SupplierFilters,SupplierRepository} from '../ports/SupplierRepository.js';
import {SupplierError,supplierId,validateSupplier} from '../../domain/Supplier.js';

export class SupplierService {
  constructor(private readonly repository:SupplierRepository) {}

  async assertScope(branchId:string) {
    if(!/^[1-9]\d{0,17}$/.test(branchId)||!(await this.repository.isSingleBusinessForBranch(branchId))){
      throw new SupplierError('La gestión de proveedores solo está disponible en una instalación con un único negocio.',403);
    }
  }

  list(filters:SupplierFilters) {
    return this.repository.list({
      q:filters.q.trim().slice(0,100),
      page:Math.max(1,Math.min(100000,Math.floor(filters.page))),
      pageSize:Math.max(1,Math.min(50,Math.floor(filters.pageSize))),
    });
  }

  async get(id:string) {
    const supplier=await this.repository.get(supplierId(id));
    if(!supplier)throw new SupplierError('Proveedor no encontrado.',404);
    return supplier;
  }

  async create(input:unknown) {
    const result=await this.repository.create(validateSupplier(input));
    if(result==='duplicate')throw new SupplierError('Ya existe un proveedor con ese RUC.',409);
    return result;
  }

  async update(id:string,input:unknown) {
    const result=await this.repository.update(supplierId(id),validateSupplier(input));
    if(result==='missing')throw new SupplierError('Proveedor no encontrado.',404);
    if(result==='duplicate')throw new SupplierError('Ya existe un proveedor con ese RUC.',409);
    if(result==='linked-ruc')throw new SupplierError('El RUC no se puede cambiar porque el proveedor ya está vinculado a entradas.',409);
    return result;
  }
}
