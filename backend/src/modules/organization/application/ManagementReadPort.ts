export type InventoryFilters = { q:string; page:number; pageSize:number };
export type InventoryPage = { items:Record<string, unknown>[]; total:number };

/** Read model for the operations dashboard. No writes or authentication secrets. */
export interface ManagementReadPort {
  overview(actorBranchId: string, branchId?: string): Promise<Record<string, unknown>>;
  inventoryAvailability(actorBranchId: string, productIds: string[]): Promise<{id:string; stock:string; low:boolean}[]>;
  inventory(actorBranchId: string): Promise<Record<string, unknown>[]>;
  inventoryPage(actorBranchId: string, filters: InventoryFilters): Promise<InventoryPage>;
}
