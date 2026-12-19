import {DomainError, validateProduct, type ProductInput, type ProductStatus,isValidPositiveId} from '../../domain/Product.js';
import type {CatalogRepository,ProductFilters} from '../ports/CatalogRepository.js';
// APLICACIÓN: coordina los casos de uso; no conoce Prisma ni PostgreSQL.
export class CatalogService {
 // El repositorio se recibe como contrato (puerto) para poder intercambiar adaptadores.
 constructor(private readonly repo:CatalogRepository) {}
 // Consulta y filtra productos sin realizar consultas SQL en este servicio.
 list(filters:ProductFilters){return this.repo.list(filters)}
 categories(){return this.repo.categories()}
 async get(id:string){const p=await this.repo.get(id);if(!p)throw new DomainError('Producto no encontrado.',404);return p}
 // Antes de registrar o actualizar, valida las reglas del producto.
 create(input:ProductInput){return this.repo.create(validateProduct(input))}
 update(id:string,input:ProductInput){return this.repo.update(id,validateProduct(input))}
 // Desactivar es cambiar el estado, no eliminar físicamente el registro.
 delete(id:string){if(!isValidPositiveId(id))throw new DomainError('Producto no válido.',400);return this.repo.delete(id)}
 setStatus(id:string,status:ProductStatus){if(!['ACTIVO','INACTIVO'].includes(status))throw new DomainError('Estado no válido.');return this.repo.setStatus(id,status)}
}
