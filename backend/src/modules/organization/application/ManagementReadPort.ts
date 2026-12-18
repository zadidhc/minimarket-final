/** Read model for the operations dashboard. No writes or authentication secrets. */
export interface ManagementReadPort {
  overview(actorBranchId: string, branchId?: string): Promise<Record<string, unknown>>;
  inventory(actorBranchId: string): Promise<Record<string, unknown>[]>;
}
