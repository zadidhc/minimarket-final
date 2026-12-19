import { ROLES } from '../../../auth/domain/User.js';
import type {
  CreateUserAccountRecord,
  UpdateUserAccountRecord,
  UserAccountRepository,
} from '../../application/ports/UserAccountRepository.js';
import { UserAccountError, type UserAccount, type UserAccountStatus } from '../../domain/UserAccount.js';
import type { UserAccountRecord } from '../../application/ports/UserAccountRepository.js';
import type { UserAccountFilters } from '../../domain/UserAccount.js';

export class MemoryUserAccountRepository implements UserAccountRepository {
  private readonly records = new Map<string, UserAccountRecord>();
  private nextId = 1;

  constructor(
    initial: UserAccountRecord[] = [],
    private readonly branches: Array<{ id: string; name: string; businessId: string; status?: 'ACTIVA' | 'INACTIVA' }> = [
      { id: '1', name: 'Tienda principal', businessId: '1' },
    ],
    private readonly roles: Array<{ id: string; name: string; status?: 'ACTIVO' | 'INACTIVO' }> = [
      { id: '1', name: ROLES.ADMINISTRADOR },
      { id: '2', name: ROLES.ALMACENERO },
      { id: '3', name: ROLES.CAJERO },
    ],
  ) {
    for (const record of initial) this.records.set(record.id, record);
    for (const record of initial) {
      const numericId = Number(record.id);
      if (Number.isInteger(numericId) && numericId >= this.nextId) this.nextId = numericId;
    }
  }

  private publicRecord(record: UserAccountRecord): UserAccount {
    return {
      id: record.id,
      username: record.username,
      name: record.name,
      lastName: record.lastName,
      phone: record.phone,
      status: record.status,
      branchId: record.branchId,
      branch: record.branch,
      roleId: record.roleId,
      role: record.role,
      createdBy: record.createdBy,
      createdByUserId: record.createdByUserId,
    };
  }

  async list(businessId: string, filters: UserAccountFilters = {}): Promise<UserAccount[]> {
    const q = filters.q?.trim().toLowerCase() ?? '';
    return [...this.records.values()]
      .filter((row) => {
        if (this.branches.find((b) => b.id === row.branchId)?.businessId !== businessId) return false;
        if (filters.branchId && row.branchId !== filters.branchId) return false;
        if (filters.role && row.role !== filters.role) return false;
        if (filters.status && filters.status !== 'TODOS' && row.status !== filters.status) return false;
        if (q && ![row.username, row.name, row.lastName].some((v) => v.toLowerCase().includes(q))) return false;
        return true;
      })
      .map((row) => this.publicRecord(row));
  }

  async get(id: string, businessId: string): Promise<UserAccountRecord | null> {
    const row = this.records.get(id);
    if (!row || this.branches.find((b) => b.id === row.branchId)?.businessId !== businessId) return null;
    return row;
  }

  async options(businessId: string) {
    return {
      branches: this.branches.filter((b) => b.businessId === businessId && b.status !== 'INACTIVA').map(({ id, name }) => ({ id, name })),
      roles: this.roles.filter((r) => r.status !== 'INACTIVO').map(({ id, name }) => ({ id, name })),
    };
  }

  async businessIdForBranch(branchId: string): Promise<string | null> {
    return this.branches.find((b) => b.id === branchId)?.businessId ?? null;
  }

  async validateBranchAndRole(branchId: string, roleId: string, businessId: string): Promise<boolean> {
    return !!this.branches.find((b) => b.id === branchId && b.businessId === businessId && b.status !== 'INACTIVA') &&
      !!this.roles.find((r) => r.id === roleId && r.status !== 'INACTIVO');
  }

  async countActiveAdministrators(businessId: string): Promise<number> {
    return [...this.records.values()].filter((r) =>
      r.status === 'ACTIVO' && r.role === ROLES.ADMINISTRADOR &&
      this.branches.find((b) => b.id === r.branchId)?.businessId === businessId,
    ).length;
  }

  async create(record: CreateUserAccountRecord, businessId: string): Promise<UserAccount> {
    const branch = this.branches.find((b) => b.id === record.branchId && b.businessId === businessId && b.status !== 'INACTIVA');
    const role = this.roles.find((r) => r.id === record.roleId && r.status !== 'INACTIVO');
    if (!branch || !role) throw new UserAccountError('La sucursal o el rol no pertenece a este negocio.', 403);
    const id = String(++this.nextId);
    const creator = record.createdByUserId ? this.records.get(record.createdByUserId)?.username ?? null : null;
    const row: UserAccountRecord = {
      id,
      username: record.username,
      name: record.name,
      lastName: record.lastName,
      phone: record.phone,
      status: 'ACTIVO',
      passwordHash: record.passwordHash,
      branchId: record.branchId,
      branch: branch.name,
      roleId: record.roleId,
      role: role.name,
      createdBy: creator,
      createdByUserId: record.createdByUserId,
    };
    this.records.set(id, row);
    return this.publicRecord(row);
  }

  async update(id: string, record: UpdateUserAccountRecord, businessId: string): Promise<UserAccount> {
    const current = await this.get(id, businessId);
    if (!current) throw new UserAccountError('Usuario no encontrado.', 404);
    const branch = this.branches.find((b) => b.id === record.branchId && b.businessId === businessId && b.status !== 'INACTIVA');
    const role = this.roles.find((r) => r.id === record.roleId && r.status !== 'INACTIVO');
    if (!branch || !role) throw new UserAccountError('La sucursal o el rol no pertenece a este negocio.', 403);
    const updated: UserAccountRecord = {
      ...current,
      name: record.name,
      lastName: record.lastName,
      phone: record.phone,
      branchId: record.branchId,
      branch: branch.name,
      roleId: record.roleId,
      role: role.name,
      passwordHash: record.passwordHash ?? current.passwordHash,
    };
    this.records.set(id, updated);
    return this.publicRecord(updated);
  }

  async setStatus(id: string, status: UserAccountStatus, businessId: string): Promise<UserAccount> {
    const current = await this.get(id, businessId);
    if (!current) throw new UserAccountError('Usuario no encontrado.', 404);
    const updated = { ...current, status };
    this.records.set(id, updated);
    return this.publicRecord(updated);
  }

  async deleteInactive(id: string, businessId: string): Promise<void> {
    const current = await this.get(id, businessId);
    if (!current || current.status !== 'INACTIVO') throw new UserAccountError('El usuario ya no está inactivo o no existe.', 409);
    if ([...this.records.values()].some(row => row.createdByUserId === current.id)) {
      throw new UserAccountError('No se puede eliminar el usuario porque tiene registros asociados. Mantén su cuenta inactiva.', 409);
    }
    this.records.delete(current.id);
  }

  async isLastActiveAdministrator(id: string, businessId: string): Promise<boolean> {
    const current = this.records.get(id);
    if (!current || current.status !== 'ACTIVO' || current.role !== ROLES.ADMINISTRADOR) return false;
    return (await this.countActiveAdministrators(businessId)) <= 1;
  }

  async usernameExists(username: string, businessId: string, excludeId?: string): Promise<boolean> {
    return [...this.records.values()].some((r) =>
      r.id !== excludeId &&
      r.username.toLowerCase() === username.toLowerCase()
    );
  }
}
