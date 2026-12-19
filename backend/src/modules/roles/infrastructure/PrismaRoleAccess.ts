import type { Prisma, PrismaClient } from '../../../generated/prisma/client.js';
import type { RoleAccessActor, RoleAccessPort } from '../application/RoleAccessService.js';
import { RoleAccessError, editableGrants, isEditableProfile, roleAccessRevision, roleId, validateRoleAccessChange, type RoleAccessPatch, type RoleProfile } from '../domain/RoleAccess.js';

type Db = Prisma.TransactionClient;
type RoleRow = { id: bigint; name: string; description: string | null; status: string; permission_role: { permissions: { name: string } }[]; _count: { users: number } };
const roleFields = (businessId: bigint) => ({
  permission_role: { select: { permissions: { select: { name: true } } } },
  _count: { select: { users: { where: { branches: { business_id: businessId } } } } },
} as const);

function roleProfile(row: RoleRow, available: readonly string[]): RoleProfile {
  const grants = row.permission_role.map(p=>p.permissions.name).sort();
  return {
    id: String(row.id), name: row.name, status: row.status, description: row.description, userCount: row._count.users,
    grants, editableProfile:isEditableProfile(row.name), editableGrants: editableGrants(row.name, available), revision: roleAccessRevision(row.description, row.status, grants),
  };
}

export class PrismaRoleAccess implements RoleAccessPort {
  constructor (private readonly db: PrismaClient) {}

  async view(actor: RoleAccessActor) {
    return this.db.$transaction(async tx=>{
      const scope = await this.adminScope(tx, actor, false);
      const business = await tx.businesses.count();
      const permissions = await tx.permissions.findMany({ select: { name: true, description: true }, orderBy: { name: 'asc' } });
      const available = permissions.map(x=>x.name);
      const roles = await tx.roles.findMany({ orderBy: { name: 'asc' }, include: roleFields(scope.business_id) });
      return { writable: business === 1, roles: roles.map(row=>roleProfile(row, available)), permissions };
    });
  }

  async save(actor: RoleAccessActor, id: bigint, input: RoleAccessPatch) {
    return this.db.$transaction(async tx=>{
      // The DDL defines roles once for all businesses. Do not let one business change another.
      // This lock permits reads but prevents concurrent business provisioning during the global change.
      await tx.$executeRaw`LOCK TABLE public.businesses IN SHARE MODE`;
      if (await tx.businesses.count() !== 1) throw new RoleAccessError(409, 'ROLE_ACCESS_MULTIBUSINESS');
      // Mutations of a profile serialize with each other and with cash operations that share-lock this role.
      const [target] = await tx.$queryRaw<{id: bigint}[]>`SELECT id FROM public.roles WHERE id=${id} FOR UPDATE`;
      if (!target) throw new RoleAccessError(404, 'ROLE_ACCESS_NOT_FOUND');
      const scope = await this.adminScope(tx, actor, true);
      const available = await tx.permissions.findMany({ select: { id: true, name: true } });
      const row = await tx.roles.findUniqueOrThrow({ where: { id }, include: roleFields(scope.business_id) });
      const current = roleProfile(row, available.map(x=>x.name));
      const cashierShift = current.name === 'CAJERO' && current.grants.some(grant=>['cash:manage','sales:manage'].includes(grant) && !input.grants.includes(grant))
        ? await tx.cash_shifts.findFirst({ where: { closed_at: null, users: { role_id: id } }, select: { id: true } })
        : null;
      validateRoleAccessChange(current, input, cashierShift !== null);
      const currentGrants = new Set(current.grants), newGrants = new Set(input.grants);
      const revoked = available.filter(x=>currentGrants.has(x.name) && !newGrants.has(x.name)).map(x=>x.id);
      const granted = available.filter(x=>newGrants.has(x.name) && !currentGrants.has(x.name));
      if (revoked.length) await tx.permission_role.deleteMany({ where: { role_id: id, permission_id: { in: revoked } } });
      if (granted.length) await tx.permission_role.createMany({ data: granted.map(x=>({ role_id: id, permission_id: x.id })) });
      if (revoked.length || granted.length) {
        await tx.$executeRaw`DELETE FROM public.auth_sessions a USING public.users u
          WHERE u.id=a.user_id AND u.role_id=${id}`;
      }
      if (current.description !== input.description) await tx.roles.update({ where: { id }, data: { description: input.description } });
      const saved = await tx.roles.findUniqueOrThrow({ where: { id }, include: roleFields(scope.business_id) });
      return roleProfile(saved, available.map(x=>x.name));
    });
  }

  private async adminScope(tx: Db, actor: RoleAccessActor, lock: boolean) {
    const rows = lock ? await tx.$queryRaw<{business_id: bigint}[]>`
      SELECT b.business_id FROM public.users u JOIN public.branches b ON b.id=u.branch_id
      JOIN public.roles r ON r.id=u.role_id JOIN public.permission_role pr ON pr.role_id=r.id
      JOIN public.permissions p ON p.id=pr.permission_id
      WHERE u.id=${roleId(actor.id)} AND u.branch_id=${roleId(actor.branchId)}
       AND u.status='ACTIVO' AND r.name='ADMINISTRADOR' AND r.status='ACTIVO' AND b.status='ACTIVA' AND p.name='users:manage'
      FOR SHARE OF u, b, r, pr, p
    ` : await tx.$queryRaw<{business_id: bigint}[]>`
      SELECT b.business_id FROM public.users u JOIN public.branches b ON b.id=u.branch_id
      JOIN public.roles r ON r.id=u.role_id JOIN public.permission_role pr ON pr.role_id=r.id
      JOIN public.permissions p ON p.id=pr.permission_id
      WHERE u.id=${roleId(actor.id)} AND u.branch_id=${roleId(actor.branchId)}
       AND u.status='ACTIVO' AND r.name='ADMINISTRADOR' AND r.status='ACTIVO' AND b.status='ACTIVA' AND p.name='users:manage'
    `;
    if (!rows[0]) throw new RoleAccessError(403, 'ROLE_ACCESS_FORBIDDEN');
    return rows[0];
  }
}
