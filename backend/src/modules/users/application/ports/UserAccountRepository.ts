import type { TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import type { UserAccount, UserAccountFilters, UserAccountOptions, UserAccountStatus } from '../../domain/UserAccount.js';

export interface UserAccountRecord {
  id: string;
  username: string;
  name: string;
  lastName: string;
  phone: string | null;
  status: UserAccountStatus;
  passwordHash: string;
  branchId: string;
  branch: string;
  roleId: string;
  role: string;
  createdBy: string | null;
  createdByUserId: string | null;
}

export interface CreateUserAccountRecord {
  username: string;
  name: string;
  lastName: string;
  phone: string | null;
  branchId: string;
  roleId: string;
  passwordHash: string;
  createdByUserId: string;
}

export interface UpdateUserAccountRecord {
  name: string;
  lastName: string;
  phone: string | null;
  branchId: string;
  roleId: string;
  passwordHash?: string;
}

export interface UserAccountRepository {
  list(businessId: string, filters: UserAccountFilters, tx?: TransactionContext): Promise<UserAccount[]>;
  get(id: string, businessId: string, tx?: TransactionContext): Promise<UserAccountRecord | null>;
  options(businessId: string, tx?: TransactionContext): Promise<UserAccountOptions>;
  businessIdForBranch(branchId: string, tx?: TransactionContext): Promise<string | null>;
  validateBranchAndRole(branchId: string, roleId: string, businessId: string, tx?: TransactionContext): Promise<boolean>;
  countActiveAdministrators(businessId: string, tx?: TransactionContext): Promise<number>;
  create(record: CreateUserAccountRecord, businessId: string, tx?: TransactionContext): Promise<UserAccount>;
  update(id: string, record: UpdateUserAccountRecord, businessId: string, tx?: TransactionContext): Promise<UserAccount>;
  setStatus(id: string, status: UserAccountStatus, businessId: string, tx?: TransactionContext): Promise<UserAccount>;
  deleteInactive(id: string, businessId: string, tx?: TransactionContext): Promise<void>;
  isLastActiveAdministrator(id: string, businessId: string, tx?: TransactionContext): Promise<boolean>;
  usernameExists(username: string, businessId: string, excludeId?: string, tx?: TransactionContext): Promise<boolean>;
}
