import type { Category, ProductInput, ProductOutput, ProductStatus } from '../../domain/Product.js';
export type ProductFilters = { q?:string; categoryId?:string; status?:string; page:number; pageSize:number };
// PUERTO DE SALIDA: contrato de operaciones que deben implementar
// tanto PrismaCatalogRepository como MemoryCatalogRepository.
export interface CatalogRepository {
  list(filters:ProductFilters):Promise<{items:ProductOutput[];total:number}>;
  get(id:string):Promise<ProductOutput | null>;
  categories():Promise<Category[]>;
  create(input:ProductInput):Promise<ProductOutput>;
  update(id:string,input:ProductInput):Promise<ProductOutput>;
  // Cambia ACTIVO/INACTIVO conservando el producto.
  setStatus(id:string,status:ProductStatus):Promise<ProductOutput>;
  delete(id:string):Promise<{id:string}>;
}
