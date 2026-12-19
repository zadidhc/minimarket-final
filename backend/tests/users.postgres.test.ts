import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ROLES, type AuthUser } from '../src/modules/auth/domain/User.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { UserAccountService } from '../src/modules/users/application/use-cases/UserAccountService.js';
import { PrismaUserAccountRepository } from '../src/modules/users/infrastructure/persistence/PrismaUserAccountRepository.js';
import { PrismaTransactionManager } from '../src/shared/infrastructure/prisma/PrismaTransactionManager.js';
import { disconnectPrismaClient, getPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';

const url = process.env.RECEIPTS_IT_DATABASE_URL;

describe.skipIf(!url)('PostgreSQL: eliminación de usuarios', () => {
  it('protege las referencias del DDL y elimina una cuenta sin dependencias', async () => {
    const db = getPrismaClient(url);
    const repo = new PrismaUserAccountRepository(db);
    const service = new UserAccountService(repo, new ScryptPasswordHasher(), new PrismaTransactionManager(db));
    const createdIds: bigint[] = [];
    try {
      const admin = await db.users.findUnique({ where: { username: 'admin' }, include: { roles: true, branches: true } });
      const cashier = await db.roles.findFirst({ where: { name: ROLES.CAJERO, status: 'ACTIVO' } });
      if (!admin || admin.roles.name !== ROLES.ADMINISTRADOR || !cashier) throw new Error('Faltan los usuarios o roles del seed de prueba.');
      const actor: AuthUser = { id: String(admin.id), username: admin.username, fullName: admin.name, role: ROLES.ADMINISTRADOR, branchId: String(admin.branch_id), branchName: admin.branches.name, permissions: ['users:manage'] };
      const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
      const target = await service.create(actor, {
        username: 'it_del_' + suffix, name: 'Prueba', lastName: 'Temporal', branchId: actor.branchId,
        roleId: String(cashier.id), password: 'prueba-temporal-123', confirmPassword: 'prueba-temporal-123',
      });
      createdIds.push(BigInt(target.id));
      // Una relación de creador reproduce la restricción real del DDL sin tocar ventas ni inventarios.
      const dependent = await db.users.create({
        data: { username: 'it_ref_' + suffix, name: 'Prueba', last_name: 'Referencia', branch_id: admin.branch_id,
          role_id: cashier.id, password_hash: 'fixture-sin-acceso', status: 'INACTIVO', created_by_user_id: BigInt(target.id) },
      });
      createdIds.push(dependent.id);
      await expect(service.delete(actor, target.id)).rejects.toMatchObject({ statusCode: 409 });
      await service.setStatus(actor, target.id, 'INACTIVO');
      await expect(service.delete(actor, target.id)).rejects.toMatchObject({ statusCode: 409, message: 'No se puede eliminar el usuario porque tiene registros asociados. Mantén su cuenta inactiva.' });
      expect(await db.users.findUnique({ where: { id: BigInt(target.id) } })).toMatchObject({ status: 'INACTIVO' });
      await service.delete(actor, String(dependent.id));
      await service.delete(actor, target.id);
      expect(await db.users.findUnique({ where: { id: BigInt(target.id) } })).toBeNull();
      expect(await db.users.findUnique({ where: { id: admin.id } })).not.toBeNull();
    } finally {
      try {
        for (const id of createdIds.reverse()) await db.users.deleteMany({ where: { id } });
      } finally {
        await disconnectPrismaClient();
      }
    }
  });
});
