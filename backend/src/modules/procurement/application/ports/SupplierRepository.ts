import type {Supplier,SupplierInput} from '../../domain/Supplier.js';

export type SupplierFilters={q:string;page:number;pageSize:number};
export type SupplierPage={items:Supplier[];total:number};
export type SupplierUpdate=Supplier|'missing'|'duplicate'|'linked-ruc';

export interface SupplierRepository {
  isSingleBusinessForBranch(branchId:string):Promise<boolean>;
  list(filters:SupplierFilters):Promise<SupplierPage>;
  get(id:string):Promise<Supplier|null>;
  create(input:SupplierInput):Promise<Supplier|'duplicate'>;
  update(id:string,input:SupplierInput):Promise<SupplierUpdate>;
}
