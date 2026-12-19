import type { AuthUser } from '../../auth/domain/User.js';
import { assignmentInput, registerInput, registerReference, type RegisterInput, type RegisterStatus } from '../domain/CashRegister.js';

export type RegisterSnapshot = {
  id: string; branchId: string; branch: string; code: string; name: string; status: RegisterStatus;
  openShift: boolean; hasHistory: boolean; assignedCount: number;
};
export type RegisterBranches = { id: string; code: string; name: string; status: RegisterStatus };
export type RegisterSeries = { id: string; branch: string; receipt_type: string; series: string; last_number: string; is_active: boolean };
export type RegisterAssignee = { id: string; name: string; assigned: boolean; eligible: boolean };
export type RegistersOverview = { registers: RegisterSnapshot[]; branches: RegisterBranches[]; series: RegisterSeries[] };
export type AssignmentOverview = { register: RegisterSnapshot; cashiers: RegisterAssignee[] };

export interface CashRegisterPort {
  list(actor: AuthUser, branchId: bigint | null): Promise<RegistersOverview>;
  save(actor: AuthUser, id: bigint | null, input: RegisterInput): Promise<RegisterSnapshot>;
  assignments(actor: AuthUser, id: bigint): Promise<AssignmentOverview>;
  setAssignment(actor: AuthUser, id: bigint, cashierId: bigint, assigned: boolean): Promise<AssignmentOverview>;
}
export class CashRegisterService {
  constructor(private readonly repo: CashRegisterPort) {}
  list(actor: AuthUser, branchId: unknown) { return this.repo.list(actor, branchId === undefined ? null : registerReference(branchId, 'branchId')); }
  save(actor: AuthUser, id: unknown, body: unknown) { return this.repo.save(actor, id === null ? null : registerReference(id), registerInput(body)); }
  assignments(actor: AuthUser, id: unknown) { return this.repo.assignments(actor, registerReference(id)); }
  setAssignment(actor: AuthUser, id: unknown, cashierId: unknown, body: unknown) {
    return this.repo.setAssignment(actor, registerReference(id), registerReference(cashierId, 'cashierId'), assignmentInput(body));
  }
}
