import type { PasswordHasher } from '../../../auth/application/ports/PasswordHasher.js';
import type { AuthUser } from '../../../auth/domain/User.js';
import { ROLES } from '../../../auth/domain/User.js';
import type { TransactionPort } from '../../../../shared/application/ports/TransactionPort.js';
import type { UserAccountRepository } from '../ports/UserAccountRepository.js';
import {
  UserAccountError,
  validateCreateUserAccount,
  validateUpdateUserAccount,
  type CreateUserAccountInput,
  type UpdateUserAccountInput,
  type UserAccount,
  type UserAccountFilters,
  type UserAccountStatus,
} from '../../domain/UserAccount.js';

export class UserAccountService {
  constructor(
    private readonly repo: UserAccountRepository,
    private readonly hasher: PasswordHasher,
    private readonly transactions: TransactionPort,
  ) {}

  private assertActor(actor: AuthUser) {
    if (actor.role !== ROLES.ADMINISTRADOR) throw new UserAccountError('No tienes permiso para gestionar usuarios.', 403);
    if (!/^\d+$/.test(actor.id) || !/^\d+$/.test(actor.branchId)) {
      throw new UserAccountError('Tu cuenta no tiene una sucursal válida asignada.', 403);
    }
  }

  private async businessId(actor: AuthUser) {
    this.assertActor(actor);
    const id = await this.repo.businessIdForBranch(actor.branchId);
    if (!id) throw new UserAccountError('Tu cuenta no tiene una sucursal válida asignada.', 403);
    return id;
  }

  async list(actor: AuthUser, filters: UserAccountFilters = {}): Promise<UserAccount[]> {
    const businessId = await this.businessId(actor);
    return this.repo.list(businessId, filters);
  }

  async options(actor: AuthUser) {
    const businessId = await this.businessId(actor);
    return this.repo.options(businessId);
  }

  async get(actor: AuthUser, id: string): Promise<UserAccount> {
    const businessId = await this.businessId(actor);
    if (!/^\d+$/.test(id)) throw new UserAccountError('Usuario no válido.', 400);
    const found = await this.repo.get(id, businessId);
    if (!found) throw new UserAccountError('Usuario no encontrado.', 404);
    return {
      id: found.id,
      username: found.username,
      name: found.name,
      lastName: found.lastName,
      phone: found.phone,
      status: found.status,
      branchId: found.branchId,
      branch: found.branch,
      roleId: found.roleId,
      role: found.role,
      createdBy: found.createdBy,
      createdByUserId: found.createdByUserId,
    };
  }

  async create(actor: AuthUser, raw: CreateUserAccountInput): Promise<UserAccount> {
    const input = validateCreateUserAccount(raw);
    const businessId = await this.businessId(actor);
    return this.transactions.run(async (tx) => {
      if (!(await this.repo.validateBranchAndRole(input.branchId, input.roleId, businessId, tx))) {
        throw new UserAccountError('La sucursal o el rol no pertenece a este negocio.', 403);
      }
      if (await this.repo.usernameExists(input.username, businessId, undefined, tx)) {
        throw new UserAccountError('Ese usuario ya existe.', 409);
      }
      const passwordHash = await this.hasher.hash(input.password);
      return this.repo.create({
        username: input.username,
        name: input.name,
        lastName: input.lastName,
        phone: input.phone ?? null,
        branchId: input.branchId,
        roleId: input.roleId,
        passwordHash,
        createdByUserId: actor.id,
      }, businessId, tx);
    });
  }

  async update(actor: AuthUser, id: string, raw: UpdateUserAccountInput): Promise<UserAccount> {
    const input = validateUpdateUserAccount(raw);
    const businessId = await this.businessId(actor);
    if (!/^\d+$/.test(id)) throw new UserAccountError('Usuario no válido.', 400);
    return this.transactions.run(async (tx) => {
      const current = await this.repo.get(id, businessId, tx);
      if (!current) throw new UserAccountError('Usuario no encontrado.', 404);
      if (id === actor.id) {
        const nextRole = await this.repo.validateBranchAndRole(input.branchId, input.roleId, businessId, tx);
        if (!nextRole) throw new UserAccountError('La sucursal o el rol no pertenece a este negocio.', 403);
        if (input.roleId !== current.roleId || current.role !== ROLES.ADMINISTRADOR) {
          throw new UserAccountError('No puedes quitar tu propio rol de administrador.', 403);
        }
      }
      if (!(await this.repo.validateBranchAndRole(input.branchId, input.roleId, businessId, tx))) {
        throw new UserAccountError('La sucursal o el rol no pertenece a este negocio.', 403);
      }
      const changingAdminRole = current.role === ROLES.ADMINISTRADOR && input.roleId !== current.roleId;
      if (changingAdminRole && await this.repo.isLastActiveAdministrator(id, businessId, tx)) {
        throw new UserAccountError('No se puede retirar el último administrador activo del negocio.', 409);
      }
      let passwordHash: string | undefined;
      if (input.password) passwordHash = await this.hasher.hash(input.password);
      return this.repo.update(id, {
        name: input.name,
        lastName: input.lastName,
        phone: input.phone ?? null,
        branchId: input.branchId,
        roleId: input.roleId,
        ...(passwordHash !== undefined ? { passwordHash } : {}),
      }, businessId, tx);
    });
  }

  async delete(actor: AuthUser, id: string): Promise<void> {
    const businessId = await this.businessId(actor);
    if (!/^\d+$/.test(id) || BigInt(id) <= 0n) throw new UserAccountError('Usuario no válido.', 400);
    if (BigInt(id) === BigInt(actor.id)) throw new UserAccountError('No puedes eliminar tu propia cuenta.', 403);
    return this.transactions.run(async (tx) => {
      const current = await this.repo.get(id, businessId, tx);
      if (!current) throw new UserAccountError('Usuario no encontrado.', 404);
      if (current.status !== 'INACTIVO') throw new UserAccountError('Desactiva el usuario antes de eliminarlo.', 409);
      await this.repo.deleteInactive(id, businessId, tx);
    });
  }

  async setStatus(actor: AuthUser, id: string, status: UserAccountStatus): Promise<UserAccount> {
    const businessId = await this.businessId(actor);
    if (!/^\d+$/.test(id)) throw new UserAccountError('Usuario no válido.', 400);
    if (status !== 'ACTIVO' && status !== 'INACTIVO') throw new UserAccountError('Estado no válido.');
    return this.transactions.run(async (tx) => {
      if (id === actor.id) throw new UserAccountError('No puedes desactivar tu propia cuenta.', 403);
      const current = await this.repo.get(id, businessId, tx);
      if (!current) throw new UserAccountError('Usuario no encontrado.', 404);
      if (status === 'INACTIVO' && current.status === 'ACTIVO' && current.role === ROLES.ADMINISTRADOR &&
          await this.repo.isLastActiveAdministrator(id, businessId, tx)) {
        throw new UserAccountError('No se puede desactivar el último administrador activo del negocio.', 409);
      }
      return this.repo.setStatus(id, status, businessId, tx);
    });
  }
}
