import type { PrismaClient } from '../../../../generated/prisma/client.js';
import { getPrismaClient } from '../../../../shared/infrastructure/prisma/prismaClient.js';
import { normalizeUsername, type UserCredentials } from '../../domain/User.js';
import type { UserRepository } from '../../application/ports/UserRepository.js';

/** Adaptador PostgreSQL: lee public.users, su sucursal y su rol/permisos del esquema V5. */
export class PrismaUserRepository implements UserRepository {
  private readonly db: PrismaClient;

  constructor(dbOrUrl?: PrismaClient | string) {
    this.db = typeof dbOrUrl === 'string' || dbOrUrl === undefined ? getPrismaClient(dbOrUrl) : dbOrUrl;
  }

  async findByUsername(username: string): Promise<UserCredentials | null> {
    const row = await this.db.users.findUnique({
      where: { username: normalizeUsername(username) },
      include: {
        branches: { select: { name: true } },
        roles: {
          select: {
            name: true,
            status: true,
            permission_role: {
              include: { permissions: { select: { name: true } } },
            },
          },
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id.toString(),
      username: row.username,
      fullName: `${row.name} ${row.last_name}`.trim(),
      role: row.roles.name,
      roleStatus: row.roles.status,
      branchId: row.branch_id.toString(),
      branchName: row.branches.name,
      permissions: row.roles.permission_role.map((pr) => pr.permissions.name),
      status: row.status,
      passwordHash: row.password_hash,
    };
  }
}
