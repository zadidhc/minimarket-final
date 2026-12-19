import type { Prisma, PrismaClient } from '../../../../generated/prisma/client.js';
import { getPrismaClient } from '../../../../shared/infrastructure/prisma/prismaClient.js';
import { normalizeUsername, type SessionIdentity, type UserCredentials } from '../../domain/User.js';
import type { UserRepository } from '../../application/ports/UserRepository.js';

const identityFields = {
  id: true, username: true, name: true, last_name: true, status: true, branch_id: true,
  branches: { select: { name: true, status: true } },
  roles: { select: {
    name: true, status: true,
    permission_role: { select: { permissions: { select: { name: true } } } },
  } },
} as const satisfies Prisma.usersSelect;

function toIdentity(row: Prisma.usersGetPayload<{ select: typeof identityFields }>): SessionIdentity {
  return {
    id: row.id.toString(),
    username: row.username,
    fullName: `${row.name} ${row.last_name}`.trim(),
    role: row.roles.name,
    roleStatus: row.roles.status,
    branchId: row.branch_id.toString(),
    branchName: row.branches.name,
    branchStatus: row.branches.status,
    permissions: row.roles.permission_role.map((pr) => pr.permissions.name),
    status: row.status,
  };
}

/** Adaptador PostgreSQL: lee la cuenta, su sucursal asignada y su rol/permisos. */
export class PrismaUserRepository implements UserRepository {
  private readonly db: PrismaClient;

  constructor(dbOrUrl?: PrismaClient | string) {
    this.db = typeof dbOrUrl === 'string' || dbOrUrl === undefined ? getPrismaClient(dbOrUrl) : dbOrUrl;
  }

  async findByUsername(username: string): Promise<UserCredentials | null> {
    const row = await this.db.users.findUnique({
      where: { username: normalizeUsername(username) },
      select: { ...identityFields, password_hash: true },
    });
    return row ? { ...toIdentity(row), passwordHash: row.password_hash } : null;
  }

  async findSessionByUsername(username: string): Promise<SessionIdentity | null> {
    const row = await this.db.users.findUnique({
      where: { username: normalizeUsername(username) },
      select: identityFields,
    });
    return row ? toIdentity(row) : null;
  }
}
