import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import { HttpError } from '../../../shared/http/error-handler.js';

type Actor = { id: string; branchId: string };
type Register = { id: string; code: string; name: string; occupied: boolean };
type ShiftRow = {
  id: bigint;
  register_id: bigint;
  branch_id: bigint;
  register_name: string;
  opened_at: Date;
  closed_at: Date | null;
  opening_cash: Prisma.Decimal;
  counted_cash: Prisma.Decimal | null;
};
type Balances = { expected_cash: Prisma.Decimal; pending_sales: number };
type Db = Prisma.TransactionClient;
type Money = Prisma.Decimal;

export class CashShiftError extends HttpError {
  constructor(status: number, message: string, readonly code: string, readonly details?: Record<string, string | number>) {
    super(status, message);
  }
}

export function parseCashAmount(value: unknown): Money {
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    throw new CashShiftError(400, 'Ingresa un importe válido en soles, no negativo y con hasta dos decimales.', 'INVALID_AMOUNT');
  }
  return new Prisma.Decimal(value);
}

export function parseCashId(value: unknown): bigint {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    throw new CashShiftError(400, 'La caja o el turno indicado no es válido.', 'INVALID_ID');
  }
  return BigInt(value);
}

const fields = Prisma.sql`sh.id, r.id AS register_id, r.branch_id, r.name AS register_name,
  sh.opened_at, sh.closed_at, sh.opening_cash, sh.counted_cash`;

function summarize(row: ShiftRow, balances: Balances) {
  return {
    id: String(row.id),
    registerId: String(row.register_id),
    branchId: String(row.branch_id),
    registerName: row.register_name,
    status: row.closed_at ? 'CERRADO' : 'ABIERTO',
    openedAt: row.opened_at.toISOString(),
    closedAt: row.closed_at?.toISOString() ?? null,
    openingCash: row.opening_cash.toFixed(2),
    countedCash: row.counted_cash?.toFixed(2) ?? null,
    expectedCash: balances.expected_cash.toFixed(2),
    pendingSales: balances.pending_sales,
    difference: row.counted_cash?.minus(balances.expected_cash).toFixed(2) ?? null,
  };
}

async function totals(db: Db, row: ShiftRow): Promise<Balances> {
  const [balance] = await db.$queryRaw<Balances[]>`
    SELECT ${row.opening_cash}::numeric + COALESCE((
      SELECT SUM(p.amount) FROM sales s JOIN payments p ON p.sale_id = s.id
      WHERE s.cash_shift_id = ${row.id} AND s.status = 'COMPLETADA' AND p.payment_method = 'EFECTIVO'
    ), 0) AS expected_cash,
    (SELECT COUNT(*)::int FROM sales s WHERE s.cash_shift_id = ${row.id} AND s.status = 'PENDIENTE') AS pending_sales
  `;
  if (!balance) throw new Error('No fue posible calcular el arqueo.');
  return balance;
}

export class PrismaCashShiftService {
  constructor(private readonly db: PrismaClient) {}

  async current(actor: Actor) {
    return this.db.$transaction(async tx => {
      const scope = await this.scope(tx, actor);
      const rows = await tx.$queryRaw<ShiftRow[]>`
        SELECT ${fields}
        FROM cash_shifts sh JOIN cash_registers r ON r.id = sh.cash_register_id
        WHERE sh.user_id = ${scope.userId} AND r.branch_id = ${scope.branchId}
        ORDER BY (sh.closed_at IS NULL) DESC, COALESCE(sh.closed_at, sh.opened_at) DESC, sh.id DESC LIMIT 2
      `;
      const row = rows.find(shift => shift.closed_at === null);
      const last = rows.find(shift => shift.closed_at !== null);
      const registers = await tx.$queryRaw<Register[]>`
        SELECT r.id::text AS id, r.code, r.name,
          EXISTS(SELECT 1 FROM cash_shifts sh WHERE sh.cash_register_id = r.id AND sh.closed_at IS NULL) AS occupied
        FROM cash_register_assignments a JOIN cash_registers r ON r.id = a.cash_register_id
        JOIN branches b ON b.id = r.branch_id
        WHERE a.user_id = ${scope.userId} AND r.branch_id = ${scope.branchId} AND r.status = 'ACTIVA' AND b.status = 'ACTIVA'
        ORDER BY r.code, r.id
      `;
      return {
        shift: row ? summarize(row, await totals(tx, row)) : null,
        lastClosedShift: last ? summarize(last, await totals(tx, last)) : null,
        registers,
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async open(actor: Actor, registerId: bigint, openingCash: Money) {
    return this.db.$transaction(async tx => {
      const scope = await this.scope(tx, actor);
      const assigned = await tx.$queryRaw<{id: bigint}[]>`
        SELECT r.id FROM cash_register_assignments a
        JOIN cash_registers r ON r.id = a.cash_register_id
        JOIN branches b ON b.id = r.branch_id
        WHERE a.user_id = ${scope.userId} AND r.id = ${registerId} AND r.branch_id = ${scope.branchId}
          AND r.status = 'ACTIVA' AND b.status = 'ACTIVA'
        FOR SHARE OF a, r, b
      `;
      if (!assigned.length) {
        throw new CashShiftError(403, 'Selecciona una caja activa asignada a tu usuario en esta sucursal.', 'REGISTER_UNAVAILABLE');
      }
      // The two partial unique indexes enforce both rules atomically, including parallel requests.
      const [created] = await tx.$queryRaw<{ id: bigint }[]>`
        INSERT INTO cash_shifts (cash_register_id, user_id, opening_cash)
        VALUES (${registerId}, ${scope.userId}, ${openingCash}) ON CONFLICT DO NOTHING RETURNING id
      `;
      if (!created) {
        throw new CashShiftError(409, 'La caja o tu usuario ya tiene un turno abierto. Usa el turno existente o ciérralo antes de abrir otro.', 'SHIFT_ALREADY_OPEN');
      }
      const [row] = await this.find(tx, created.id, scope);
      if (!row) throw new Error('El turno recién abierto no se pudo consultar.');
      return summarize(row, await totals(tx, row));
    });
  }

  async close(actor: Actor, shiftId: bigint, countedCash: Money) {
    return this.db.$transaction(async tx => {
      const scope = await this.scope(tx, actor);
      // Mutations of sales in the shift take this same row lock before changing sale state.
      const [row] = await this.find(tx, shiftId, scope, true);
      if (!row) throw new CashShiftError(404, 'No se encontró el turno en tu sucursal.', 'SHIFT_NOT_FOUND');
      if (row.closed_at) throw new CashShiftError(409, 'El turno ya está cerrado.', 'SHIFT_CLOSED');
      const balance = await totals(tx, row);
      const difference = countedCash.minus(balance.expected_cash);
      const details = { expectedCash: balance.expected_cash.toFixed(2), difference: difference.toFixed(2), pendingSales: balance.pending_sales };
      if (balance.pending_sales > 0) {
        throw new CashShiftError(409, 'Completa o cancela las ventas pendientes antes de cerrar el turno.', 'PENDING_SALES', details);
      }
      if (!difference.isZero()) {
        throw new CashShiftError(409, 'El efectivo contado no coincide con el esperado. Revisa el conteo para cerrar el turno.', 'CASH_MISMATCH', details);
      }
      await tx.$executeRaw`UPDATE cash_shifts SET closed_at = clock_timestamp(), counted_cash = ${countedCash} WHERE id = ${shiftId}`;
      const [closed] = await this.find(tx, shiftId, scope);
      if (!closed) throw new Error('El turno recién cerrado no se pudo consultar.');
      return summarize(closed, balance);
    });
  }

  private async scope(tx: Db, actor: Actor) {
    const userId = parseCashId(actor.id);
    const branchId = parseCashId(actor.branchId);
    // Recheck the live assignment to branch and live role permission; a stale session may not operate.
    const rows = await tx.$queryRaw<{ id: bigint }[]>`
      SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
      JOIN permission_role pr ON pr.role_id = r.id JOIN permissions p ON p.id = pr.permission_id
      WHERE u.id = ${userId} AND u.branch_id = ${branchId} AND u.status = 'ACTIVO'
        AND r.name = 'CAJERO' AND r.status = 'ACTIVO' AND p.name = 'cash:manage'
      FOR SHARE OF u, r, pr, p
    `;
    if (!rows.length) throw new CashShiftError(403, 'No tienes permiso para operar turnos de caja.', 'CASH_FORBIDDEN');
    return { userId, branchId };
  }

  private find(tx: Db, id: bigint, scope: { userId: bigint; branchId: bigint }, lock = false) {
    return tx.$queryRaw<ShiftRow[]>`
      SELECT ${fields}
      FROM cash_shifts sh JOIN cash_registers r ON r.id = sh.cash_register_id
      WHERE sh.id = ${id} AND sh.user_id = ${scope.userId} AND r.branch_id = ${scope.branchId}
      ${lock ? Prisma.sql`FOR UPDATE OF sh` : Prisma.empty}
    `;
  }
}
