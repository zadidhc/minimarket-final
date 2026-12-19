import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaCashShiftService } from '../src/modules/cash/infrastructure/PrismaCashShiftService.js';
import { assertCanCloseShift, cashDifference, parseCashAmount, parseCashId } from '../src/modules/cash/domain/CashShift.js';
import { PrismaUserAccountRepository } from '../src/modules/users/infrastructure/persistence/PrismaUserAccountRepository.js';
import { disconnectPrismaClient, getPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';

const url = process.env.RECEIPTS_IT_DATABASE_URL;

describe('Importes y referencias de caja', () => {
  it('acepta cero y centavos exactos, y rechaza negativos, exponentes y exceso de precisión', () => {
    expect(parseCashAmount('0')).toBe('0.00');
    expect(parseCashAmount('99999999.99')).toBe('99999999.99');
    for (const invalid of [undefined, null, '0.001', '-1', '1e2', '100000000', '1,22', 1]) {
      expect(() => parseCashAmount(invalid)).toThrow();
    }
    expect(parseCashId('9223372036854775807')).toBe(9223372036854775807n);
    expect(() => parseCashId('9223372036854775808')).toThrow();
  });
});

it('calcula diferencias en centavos exactos y aplica el cierre al cuadrar sin pendientes', () => {
  expect(cashDifference('0.10', '0.09')).toBe('0.01');
  expect(cashDifference('0.00', '101000000.09')).toBe('-101000000.09');
  expect(() => assertCanCloseShift('0.19', '0.19', 0)).not.toThrow();
  expect(() => assertCanCloseShift('0.19', '0.19', 1)).toThrowError(/ventas pendientes/);
  expect(() => assertCanCloseShift('0.15', '0.19', 0)).toThrowError(/no coincide/);
});

describe.skipIf(!url)('PostgreSQL: turnos de caja', () => {
  it('restringe la asignación y el cierre, serializa aperturas y concilia solo efectivo aplicado', async () => {
    const db = getPrismaClient(url);
    const casher = await db.users.findUniqueOrThrow({ where: { username: 'cajero' } });
    const admin = await db.users.findUniqueOrThrow({ where: { username: 'admin' }, include: {branches:true} });
    const suffix = randomUUID().slice(0, 8);
    const userIds: bigint[] = [];
    const registerIds: bigint[] = [];
    const shiftIds: bigint[] = [];
    const saleIds: bigint[] = [];
    const actorFor = (u: typeof casher) => ({ id: String(u.id), branchId: String(u.branch_id) });
    const service = new PrismaCashShiftService(db);
    try {
      const [a, b] = await Promise.all(['a', 'b'].map(letter => db.users.create({
        data: { branch_id: casher.branch_id, role_id: casher.role_id, username: `test-cash-${suffix}-${letter}`,
          name: 'Prueba', last_name: 'Caja', status: 'ACTIVO', password_hash: 'test-no-login' },
      }).then(user => { userIds.push(user.id); return user; })));
      const [r1, r2, inactive] = await Promise.all(['1', '2', '3'].map(number => db.cash_registers.create({
        data: { branch_id: casher.branch_id, code: `T-${suffix}-${number}`, name: 'Caja de prueba',
          status: number === '3' ? 'INACTIVA' : 'ACTIVA' },
      }).then(register => { registerIds.push(register.id); return register; })));
      const actorA = actorFor(a), actorB = actorFor(b);
      await expect(service.open(actorA, r1.id, parseCashAmount('0'))).rejects.toMatchObject({ code: 'REGISTER_UNAVAILABLE' });
      await expect(service.current(actorFor(admin))).rejects.toMatchObject({ code: 'CASH_FORBIDDEN' });
      await expect(service.current({ ...actorA, branchId: '9223372036854775807' })).rejects.toMatchObject({ code: 'CASH_FORBIDDEN' });
      for (const [user, register] of [[a, r1], [a, r2], [b, r1], [b, r2], [a, inactive]] as const) {
        await db.$executeRaw`INSERT INTO cash_register_assignments (user_id,cash_register_id) VALUES (${user.id},${register.id})`;
      }
      expect((await service.current(actorA)).registers.map(r => r.id)).not.toContain(String(inactive.id));
      await expect(service.open(actorA, inactive.id, parseCashAmount('0'))).rejects.toMatchObject({ code: 'REGISTER_UNAVAILABLE' });

      const request = (actor: typeof actorA, register: typeof r1) =>
        service.open(actor, register.id, parseCashAmount('10.05')).then(shift => {
          shiftIds.push(BigInt(shift.id)); return { actor, shift };
        });
      const [left, right] = await Promise.allSettled([request(actorA, r1), request(actorB, r1)]);
      const results = [left, right];
      const winner = results.find(result => result.status === 'fulfilled')?.value;
      const loser = results.find(result => result.status === 'rejected');
      expect(winner).toBeDefined();
      expect(loser?.reason).toMatchObject({ code: 'SHIFT_ALREADY_OPEN' });
      if (!winner) throw new Error('No se pudo abrir un turno de caja de prueba.');
      const other = winner.actor.id === actorA.id ? actorB : actorA;
      const id = BigInt(winner.shift.id);
      expect(winner.shift).toMatchObject({ openingCash: '10.05', expectedCash: '10.05', status: 'ABIERTO' });
      await expect(service.open(winner.actor, r2.id, parseCashAmount('0'))).rejects.toMatchObject({ code: 'SHIFT_ALREADY_OPEN' });
      await expect(service.close(other, id, parseCashAmount('10.05'))).rejects.toMatchObject({ code: 'SHIFT_NOT_FOUND' });
      const users = new PrismaUserAccountRepository(db);
      const businessId = String(admin.branches.business_id);
      await expect(users.setStatus(winner.actor.id, 'INACTIVO', businessId)).rejects.toMatchObject({ statusCode: 409 });
      await expect(users.update(winner.actor.id, { name:'Nombre', lastName:'Prueba', phone:null,
        branchId:winner.actor.branchId, roleId:String(admin.role_id) }, businessId)).rejects.toMatchObject({ statusCode: 409 });

      const sale = async (status: string) => {
        const created = await db.sales.create({ data: { cash_shift_id: id, status } });
        saleIds.push(created.id);
        return created;
      };
      const complete = await sale('COMPLETADA');
      const pending = await sale('PENDIENTE');
      const cancelled = await sale('CANCELADA');
      await db.payments.createMany({ data: [
        { sale_id: complete.id, payment_method: 'EFECTIVO', amount: '2.15', cash_received: '5.00' },
        { sale_id: complete.id, payment_method: 'PLIN', amount: '3.80' },
        { sale_id: cancelled.id, payment_method: 'EFECTIVO', amount: '3.15', cash_received: '5.00' },
      ] });
      expect((await service.current(winner.actor)).shift).toMatchObject({ expectedCash: '12.20', pendingSales: 1 });
      await expect(service.close(winner.actor, id, parseCashAmount('12.20'))).rejects.toMatchObject({ code: 'PENDING_SALES' });
      expect(await db.cash_shifts.findUnique({ where: { id } })).toMatchObject({ closed_at: null, counted_cash: null });
      await db.sales.update({ where: { id: pending.id }, data: { status: 'CANCELADA' } });
      await expect(service.close(winner.actor, id, parseCashAmount('12.21'))).rejects.toMatchObject({ code: 'CASH_MISMATCH', details: {difference:'0.01'} });
      await expect(service.close(winner.actor, id, parseCashAmount('12.19'))).rejects.toMatchObject({ code: 'CASH_MISMATCH', details: {difference:'-0.01'} });
      const closed = await service.close(winner.actor, id, parseCashAmount('12.20'));
      expect(closed).toMatchObject({ openingCash: '10.05', expectedCash: '12.20', countedCash: '12.20', difference: '0.00', status: 'CERRADO' });
      expect(closed.closedAt).toBeTruthy();
      expect(await service.current(winner.actor)).toMatchObject({ shift: null, lastClosedShift: closed });
      await expect(service.close(winner.actor, id, parseCashAmount('12.20'))).rejects.toMatchObject({ code: 'SHIFT_CLOSED' });
      const next = await request(winner.actor, r1);
      expect(next.shift.id).not.toBe(winner.shift.id);
    } finally {
      await db.payments.deleteMany({ where: { sale_id: { in: saleIds } } });
      await db.sales.deleteMany({ where: { id: { in: saleIds } } });
      await db.cash_shifts.deleteMany({ where: { id: { in: shiftIds } } });
      await db.cash_registers.deleteMany({ where: { id: { in: registerIds } } });
      await db.users.deleteMany({ where: { id: { in: userIds } } });
      await disconnectPrismaClient();
    }
  });
});
