import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import type { AuthUser } from '../../auth/domain/User.js';
import type { CashRegisterPort, RegisterSnapshot, RegisterBranches, RegisterSeries, RegisterAssignee } from '../application/CashRegisterService.js';
import { assertRegisterChange, CashRegisterError, registerReference, type RegisterInput } from '../domain/CashRegister.js';

type DB = Prisma.TransactionClient;
const notFound = (): never => { throw new CashRegisterError(404, 'No se encontró la caja seleccionada.'); };
const registerFields = Prisma.sql`
  r.id::text, r.branch_id::text AS "branchId", b.name AS branch, r.code, r.name, r.status,
  EXISTS(SELECT 1 FROM cash_shifts sh WHERE sh.cash_register_id = r.id AND sh.closed_at IS NULL) AS "openShift",
  EXISTS(SELECT 1 FROM cash_shifts sh WHERE sh.cash_register_id = r.id) AS "hasHistory",
  (SELECT COUNT(*)::int FROM cash_register_assignments a WHERE a.cash_register_id = r.id) AS "assignedCount"`;
const allowedCashier = Prisma.sql`u.status = 'ACTIVO' AND r.name = 'CAJERO' AND r.status = 'ACTIVO'
  AND EXISTS(SELECT 1 FROM permission_role pr JOIN permissions p ON p.id = pr.permission_id WHERE pr.role_id = r.id AND p.name = 'cash:manage')`;

export class PrismaCashRegisters implements CashRegisterPort {
  constructor(private readonly db: PrismaClient) {}

  private async business(db: DB, actor: AuthUser, write = false) {
    const branchId = registerReference(actor.branchId, 'branchId');
    const actorId = registerReference(actor.id);
    const [business] = await db.$queryRaw<{ id: bigint }[]>`
      SELECT b.business_id AS id FROM users u JOIN branches b ON b.id = u.branch_id
      JOIN roles r ON r.id = u.role_id JOIN permission_role pr ON pr.role_id = r.id
      JOIN permissions p ON p.id = pr.permission_id
      WHERE u.id = ${actorId} AND u.branch_id = ${branchId} AND u.status = 'ACTIVO'
        AND b.status = 'ACTIVA' AND r.name = 'ADMINISTRADOR' AND r.status = 'ACTIVO' AND p.name = 'organization:manage'
      ${write ? Prisma.sql`FOR SHARE OF u, r, pr, p` : Prisma.empty}
    `;
    if (!business) throw new CashRegisterError(403, 'Sucursal no autorizada.');
    return business.id;
  }

  private rows(db: DB, business: bigint, branchId: bigint | null = null, id: bigint | null = null) {
    return db.$queryRaw<RegisterSnapshot[]>`
      SELECT ${registerFields} FROM cash_registers r JOIN branches b ON b.id = r.branch_id
      WHERE b.business_id = ${business} AND (${branchId}::bigint IS NULL OR b.id = ${branchId}::bigint)
        AND (${id}::bigint IS NULL OR r.id = ${id}::bigint)
      ORDER BY b.name, r.code, r.id`;
  }

  private async lockRegister(db: DB, business: bigint, id: bigint) {
    const [register] = await db.$queryRaw<{ id: bigint }[]>`
      SELECT r.id FROM cash_registers r JOIN branches b ON b.id = r.branch_id
      WHERE r.id = ${id} AND b.business_id = ${business} FOR UPDATE OF r`;
    if (!register) return notFound();
    // This second statement runs after waiting for the lock and sees any intervening open shift.
    const [current] = await this.rows(db, business, null, id);
    return current ?? notFound();
  }

  async list(actor: AuthUser, branchId: bigint | null) {
    return this.db.$transaction(async db => {
      const business = await this.business(db, actor);
      const branches = await db.$queryRaw<RegisterBranches[]>`
        SELECT id::text, code, name, status FROM branches WHERE business_id = ${business} ORDER BY name, id`;
      if (branchId !== null && !branches.some(b => b.id === String(branchId))) {
        throw new CashRegisterError(404, 'No se encontró la sucursal seleccionada.');
      }
      const registers = await this.rows(db, business, branchId);
      const series = await db.$queryRaw<RegisterSeries[]>`
        SELECT rs.id::text, b.name AS branch, rs.receipt_type, rs.series, rs.last_number::text, rs.is_active
        FROM receipt_series rs JOIN branches b ON b.id = rs.branch_id
        WHERE b.business_id = ${business} AND (${branchId}::bigint IS NULL OR b.id = ${branchId}::bigint)
        ORDER BY b.name, rs.series`;
      return { registers, branches, series };
    }, { isolationLevel: 'RepeatableRead' });
  }

  save(actor: AuthUser, id: bigint | null, input: RegisterInput) {
    return this.db.$transaction(async db => {
      const business = await this.business(db, actor, true);
      const current = id === null ? null : await this.lockRegister(db, business, id);
      if (current) assertRegisterChange(current, input);
      const [branch] = await db.$queryRaw<{ status: string }[]>`
        SELECT status FROM branches WHERE id = ${input.branchId} AND business_id = ${business} FOR SHARE`;
      if (!branch) throw new CashRegisterError(404, 'No se encontró la sucursal seleccionada.', 'branchId');
      if (branch.status !== 'ACTIVA' && (input.status === 'ACTIVA' || !current || current.branchId !== String(input.branchId))) {
        throw new CashRegisterError(409, 'Selecciona una sucursal activa para registrar, trasladar o activar una caja.', 'branchId');
      }
      const [duplicate] = await db.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM cash_registers WHERE branch_id = ${input.branchId} AND upper(code) = ${input.code}
          AND (${id}::bigint IS NULL OR id <> ${id}::bigint) LIMIT 1`;
      if (duplicate) throw new CashRegisterError(409, 'Ya existe una caja con ese código en la sucursal.', 'code');
      const [stored] = id === null ? await db.$queryRaw<{ id: bigint }[]>`
        INSERT INTO cash_registers (branch_id,code,name,status)
        VALUES (${input.branchId},${input.code},${input.name},${input.status}) RETURNING id`
        : await db.$queryRaw<{ id: bigint }[]>`
        UPDATE cash_registers SET branch_id=${input.branchId}, code=${input.code}, name=${input.name}, status=${input.status}
        WHERE id=${id} RETURNING id`;
      if (!stored) return notFound();
      const [saved] = await this.rows(db, business, null, stored.id);
      return saved ?? notFound();
    }).catch((error: unknown) => {
      const dbError = error as {code?: string; meta?: {code?: string}};
      if (dbError?.code === 'P2002' || dbError?.meta?.code === '23505') {
        throw new CashRegisterError(409, 'Ya existe una caja con ese código en la sucursal.', 'code');
      }
      throw error;
    });
  }

  private async readAssignments(db: DB, business: bigint, id: bigint, register?: RegisterSnapshot) {
    const selected = register ?? (await this.rows(db, business, null, id))[0];
    if (!selected) return notFound();
    const cashiers = await db.$queryRaw<RegisterAssignee[]>`
      SELECT u.id::text, u.name || ' ' || u.last_name AS name, (a.user_id IS NOT NULL) AS assigned,
        (${allowedCashier} AND b.status = 'ACTIVA' AND u.branch_id = ${BigInt(selected.branchId)}) AS eligible
      FROM users u JOIN branches b ON b.id = u.branch_id JOIN roles r ON r.id = u.role_id
      LEFT JOIN cash_register_assignments a ON a.user_id = u.id AND a.cash_register_id = ${id}
      WHERE b.business_id = ${business}
        AND (a.user_id IS NOT NULL OR (u.branch_id = ${BigInt(selected.branchId)} AND b.status = 'ACTIVA' AND ${allowedCashier}))
      ORDER BY (a.user_id IS NOT NULL) DESC, u.name, u.last_name, u.id`;
    return { register: selected, cashiers };
  }
  assignments(actor: AuthUser, id: bigint) {
    return this.db.$transaction(async db => this.readAssignments(db, await this.business(db, actor), id),
      { isolationLevel: 'RepeatableRead' });
  }

  setAssignment(actor: AuthUser, id: bigint, cashierId: bigint, assigned: boolean) {
    return this.db.$transaction(async db => {
      const business = await this.business(db, actor, true);
      // Cash shift opening locks the cashier before its register; use that same order.
      const [cashier] = await db.$queryRaw<{ branch_id: bigint; eligible: boolean }[]>`
        SELECT u.branch_id, (${allowedCashier} AND b.status = 'ACTIVA') AS eligible
        FROM users u JOIN branches b ON b.id = u.branch_id JOIN roles r ON r.id = u.role_id
        WHERE u.id = ${cashierId} AND b.business_id = ${business} FOR SHARE OF u`;
      if (!cashier) throw new CashRegisterError(404, 'No se encontró el cajero seleccionado.');
      const register = await this.lockRegister(db, business, id);
      const [current] = await db.$queryRaw<{ assigned: boolean }[]>`
        SELECT EXISTS(SELECT 1 FROM cash_register_assignments WHERE cash_register_id = ${id} AND user_id = ${cashierId}) AS assigned`;
      if (current?.assigned === assigned) return this.readAssignments(db, business, id, register);
      if (register.openShift) throw new CashRegisterError(409, 'Cierra el turno abierto antes de modificar las asignaciones de esta caja.');
      if (assigned) {
        if (register.status !== 'ACTIVA' || !cashier.eligible || String(cashier.branch_id) !== register.branchId) {
          throw new CashRegisterError(409, 'Solo puedes asignar una caja activa a un cajero autorizado de la misma sucursal.');
        }
        await db.$executeRaw`INSERT INTO cash_register_assignments (cash_register_id,user_id) VALUES (${id},${cashierId})`;
      } else {
        await db.$executeRaw`DELETE FROM cash_register_assignments WHERE cash_register_id = ${id} AND user_id = ${cashierId}`;
      }
      return this.readAssignments(db, business, id);
    });
  }
}
