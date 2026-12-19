import { Prisma, type PrismaClient } from '../../../../generated/prisma/client.js';
import { getPrismaClient } from '../../../../shared/infrastructure/prisma/prismaClient.js';
import { resolvePrismaClient } from '../../../../shared/infrastructure/prisma/PrismaTransactionManager.js';
import type { TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import { ROLES } from '../../../auth/domain/User.js';
import type {
  CreateUserAccountRecord,
  UpdateUserAccountRecord,
  UserAccountRepository,
} from '../../application/ports/UserAccountRepository.js';
import type { UserAccountRecord } from '../../application/ports/UserAccountRepository.js';
import { UserAccountError, type UserAccount, type UserAccountStatus } from '../../domain/UserAccount.js';

export class PrismaUserAccountRepository implements UserAccountRepository {
  private readonly db: PrismaClient;
  constructor(dbOrUrl?: PrismaClient | string) {
    this.db = typeof dbOrUrl === 'string' || dbOrUrl === undefined ? getPrismaClient(dbOrUrl) : dbOrUrl;
  }

  private positiveId(raw: string, label = 'Usuario'): bigint {
    if (!/^\d+$/.test(raw) || BigInt(raw) <= 0n) throw new UserAccountError(`${label} no válido.`, 400);
    return BigInt(raw);
  }

  private publicRecord(row: {
    id: bigint; username: string; name: string; last_name: string; phone: string | null; status: string;
    branch_id: bigint; branches: { name: string }; role_id: bigint; roles: { name: string };
    created_by_user_id: bigint | null; users?: { username: string } | null;
  }): UserAccount {
    return {
      id: row.id.toString(),
      username: row.username,
      name: row.name,
      lastName: row.last_name,
      phone: row.phone,
      status: row.status as UserAccountStatus,
      branchId: row.branch_id.toString(),
      branch: row.branches.name,
      roleId: row.role_id.toString(),
      role: row.roles.name,
      createdBy: row.users?.username ?? null,
      createdByUserId: row.created_by_user_id?.toString() ?? null,
    };
  }

  private include() {
    return {
      branches: { select: { name: true } },
      roles: { select: { name: true } },
      users: { select: { username: true } },
    } as const;
  }

  async businessIdForBranch(branchId: string, tx?: TransactionContext): Promise<string | null> {
    const db = resolvePrismaClient(this.db, tx);
    const row = await db.branches.findUnique({ where: { id: this.positiveId(branchId, 'Sucursal') }, select: { business_id: true } });
    return row ? row.business_id.toString() : null;
  }

  async list(businessId: string, filters: import('../../domain/UserAccount.js').UserAccountFilters = {}, tx?: TransactionContext): Promise<UserAccount[]> {
    const db = resolvePrismaClient(this.db, tx);
    const business = this.positiveId(businessId, 'Negocio');
    if (filters.branchId && !/^\d+$/.test(filters.branchId)) throw new UserAccountError('Sucursal inválida.');
    if (filters.status && !['TODOS', 'ACTIVO', 'INACTIVO'].includes(filters.status)) throw new UserAccountError('Estado no válido.');
    const branchFilter = filters.branchId ? Prisma.sql`AND u.branch_id = ${BigInt(filters.branchId)}` : Prisma.empty;
    const roleFilter = filters.role ? Prisma.sql`AND r.name = ${filters.role}` : Prisma.empty;
    const statusFilter = filters.status && filters.status !== 'TODOS'
      ? Prisma.sql`AND u.status = ${filters.status}`
      : Prisma.empty;
    const q = filters.q?.trim();
    const qFilter = q ? Prisma.sql`AND (
      u.username ILIKE ${`%${q}%`} OR u.name ILIKE ${`%${q}%`} OR u.last_name ILIKE ${`%${q}%`}
    )` : Prisma.empty;
    type ListRow = {
      id: string; username: string; name: string; last_name: string; phone: string | null;
      status: UserAccountStatus; branch_id: string; branch: string; role_id: string; role: string;
      created_by: string | null; created_by_user_id: string | null;
    };
    const rows = await db.$queryRaw<ListRow[]>(Prisma.sql`
      SELECT u.id::text, u.username, u.name, u.last_name, u.phone, u.status,
        u.branch_id::text AS branch_id, b.name AS branch,
        u.role_id::text AS role_id, r.name AS role,
        creator.username AS created_by, u.created_by_user_id::text AS created_by_user_id
      FROM public.users u
      JOIN public.branches b ON b.id = u.branch_id
      JOIN public.roles r ON r.id = u.role_id
      LEFT JOIN public.users creator ON creator.id = u.created_by_user_id
      WHERE b.business_id = ${business}
        ${branchFilter} ${roleFilter} ${statusFilter} ${qFilter}
      ORDER BY u.username ASC
    `);
    return rows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.name,
      lastName: row.last_name,
      phone: row.phone,
      status: row.status,
      branchId: row.branch_id,
      branch: row.branch,
      roleId: row.role_id,
      role: row.role,
      createdBy: row.created_by,
      createdByUserId: row.created_by_user_id,
    }));
  }

  async get(id: string, businessId: string, tx?: TransactionContext): Promise<UserAccountRecord | null> {
    const db = resolvePrismaClient(this.db, tx);
    const row = await db.users.findFirst({
      where: { id: this.positiveId(id), branches: { business_id: this.positiveId(businessId, 'Negocio') } },
      include: this.include(),
    });
    if (!row) return null;
    return {
      id: row.id.toString(), username: row.username, name: row.name, lastName: row.last_name,
      phone: row.phone, status: row.status as UserAccountStatus, passwordHash: row.password_hash,
      branchId: row.branch_id.toString(), branch: row.branches.name, roleId: row.role_id.toString(),
      role: row.roles.name, createdBy: row.users?.username ?? null, createdByUserId: row.created_by_user_id?.toString() ?? null,
    };
  }

  async options(businessId: string, tx?: TransactionContext) {
    const db = resolvePrismaClient(this.db, tx);
    const [branches, roles] = await Promise.all([
      db.branches.findMany({ where: { business_id: this.positiveId(businessId, 'Negocio'), status: 'ACTIVA' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      db.roles.findMany({ where: { status: 'ACTIVO' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return { branches: branches.map((b) => ({ id: b.id.toString(), name: b.name })), roles: roles.map((r) => ({ id: r.id.toString(), name: r.name })) };
  }

  async validateBranchAndRole(branchId: string, roleId: string, businessId: string, tx?: TransactionContext): Promise<boolean> {
    const db = resolvePrismaClient(this.db, tx);
    const [branch, role] = await Promise.all([
      db.branches.findFirst({ where: { id: this.positiveId(branchId, 'Sucursal'), business_id: this.positiveId(businessId, 'Negocio'), status: 'ACTIVA' }, select: { id: true } }),
      db.roles.findFirst({ where: { id: this.positiveId(roleId, 'Rol'), status: 'ACTIVO' }, select: { id: true } }),
    ]);
    return !!branch && !!role;
  }

  async countActiveAdministrators(businessId: string, tx?: TransactionContext): Promise<number> {
    const db = resolvePrismaClient(this.db, tx);
    return db.users.count({
      where: { status: 'ACTIVO', branches: { business_id: this.positiveId(businessId, 'Negocio') }, roles: { name: ROLES.ADMINISTRADOR, status: 'ACTIVO' } },
    });
  }

  async usernameExists(username: string, businessId: string, excludeId?: string, tx?: TransactionContext): Promise<boolean> {
    const db = resolvePrismaClient(this.db, tx);
    return !!await db.users.findFirst({
      where: {
        username,
        ...(excludeId ? { id: { not: this.positiveId(excludeId) } } : {}),
      },
      select: { id: true },
    });
  }

  private translate(error: unknown): never {
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'P2002') throw new UserAccountError('Ese usuario ya existe.', 409);
    if (code === 'P2025') throw new UserAccountError('Usuario no encontrado.', 404);
    throw error instanceof Error ? error : new Error(String(error));
  }

  async create(record: CreateUserAccountRecord, businessId: string, tx?: TransactionContext): Promise<UserAccount> {
    const db = resolvePrismaClient(this.db, tx);
    try {
      const row = await db.users.create({
        data: {
          username: record.username, name: record.name, last_name: record.lastName, phone: record.phone,
          branch_id: this.positiveId(record.branchId, 'Sucursal'), role_id: this.positiveId(record.roleId, 'Rol'),
          password_hash: record.passwordHash, status: 'ACTIVO',
          created_by_user_id: this.positiveId(record.createdByUserId, 'Usuario creador'),
        },
        include: this.include(),
      });
      return this.publicRecord(row);
    } catch (error) { return this.translate(error); }
  }


  private async lockScopedUser(db: Prisma.TransactionClient, id: string, businessId: string) {
    const [scoped] = await db.$queryRaw<{ id: bigint; branch_id: bigint; role_id: bigint }[]>`
      SELECT u.id, u.branch_id, u.role_id FROM public.users u JOIN public.branches b ON b.id = u.branch_id
      WHERE u.id = ${this.positiveId(id)} AND b.business_id = ${this.positiveId(businessId, 'Negocio')}
      FOR UPDATE OF u
    `;
    if (!scoped) throw new UserAccountError('Usuario no encontrado.', 404);
    return scoped;
  }

  private async assertNoOpenShift(db: Prisma.TransactionClient, id: bigint) {
    const open = await db.cash_shifts.findFirst({ where: { user_id: id, closed_at: null }, select: { id: true } });
    if (open) throw new UserAccountError('Cierra el turno de caja del usuario antes de desactivarlo o cambiar su sucursal o rol.', 409);
  }

  async update(id: string, record: UpdateUserAccountRecord, businessId: string, tx?: TransactionContext): Promise<UserAccount> {
    const work = async (db: Prisma.TransactionClient) => {
      const scoped = await this.lockScopedUser(db, id, businessId);
      const branchId = this.positiveId(record.branchId, 'Sucursal');
      const roleId = this.positiveId(record.roleId, 'Rol');
      if (scoped.branch_id !== branchId || scoped.role_id !== roleId) await this.assertNoOpenShift(db, scoped.id);
      const row = await db.users.update({
        where: { id: scoped.id },
        data: {
          name: record.name, last_name: record.lastName, phone: record.phone,
          branch_id: branchId, role_id: roleId,
          ...(record.passwordHash ? { password_hash: record.passwordHash } : {}),
        },
        include: this.include(),
      });
      const stillScoped = await db.users.findFirst({ where: { id: row.id, branches: { business_id: this.positiveId(businessId, 'Negocio') } }, select: { id: true } });
      if (!stillScoped) throw new UserAccountError('Usuario no encontrado.', 404);
      return this.publicRecord(row);
    };
    try {
      return tx ? await work(resolvePrismaClient(this.db, tx)) : await this.db.$transaction(work);
    } catch (error) { return this.translate(error); }
  }

  async setStatus(id: string, status: UserAccountStatus, businessId: string, tx?: TransactionContext): Promise<UserAccount> {
    const work = async (db: Prisma.TransactionClient) => {
      const scoped = await this.lockScopedUser(db, id, businessId);
      if (status === 'INACTIVO') await this.assertNoOpenShift(db, scoped.id);
      const row = await db.users.update({ where: { id: scoped.id }, data: { status }, include: this.include() });
      return this.publicRecord(row);
    };
    try {
      return tx ? await work(resolvePrismaClient(this.db, tx)) : await this.db.$transaction(work);
    } catch (error) { return this.translate(error); }
  }

  async deleteInactive(id: string, businessId: string, tx?: TransactionContext): Promise<void> {
    const db = resolvePrismaClient(this.db, tx);
    try {
      // Verifica nuevamente el estado y el negocio en la misma operación de borrado.
      const deleted = await db.users.deleteMany({
        where: { id: this.positiveId(id), status: 'INACTIVO', branches: { business_id: this.positiveId(businessId, 'Negocio') } },
      });
      if (deleted.count !== 1) throw new UserAccountError('El usuario ya no está inactivo o no existe.', 409);
    } catch (error) {
      // Las relaciones del DDL usan ON DELETE RESTRICT; no se elimina el historial.
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2003') {
        throw new UserAccountError('No se puede eliminar el usuario porque tiene registros asociados. Mantén su cuenta inactiva.', 409);
      }
      return this.translate(error);
    }
  }

  async isLastActiveAdministrator(id: string, businessId: string, tx?: TransactionContext): Promise<boolean> {
    const db = resolvePrismaClient(this.db, tx);
    const business = this.positiveId(businessId, 'Negocio');
    await db.$queryRaw(Prisma.sql`SELECT id FROM public.businesses WHERE id = ${business} FOR UPDATE`);
    const [activeAdministrators, target] = await Promise.all([
      this.countActiveAdministrators(businessId, tx),
      this.get(id, businessId, tx),
    ]);
    return activeAdministrators <= 1 && target?.status === 'ACTIVO' && target.role === ROLES.ADMINISTRADOR;
  }
}
