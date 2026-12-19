import type { PrismaClient } from '../../../../generated/prisma/client.js';
import type { TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import { resolvePrismaClient, type PrismaDbHandle } from '../../../../shared/infrastructure/prisma/PrismaTransactionManager.js';
import type { SaleRepository } from '../../application/ports/SaleRepository.js';
import { cents, milliUnits, money, quantity, SaleError, type Actor, type ConfirmInput, type Draft, type SaleDetail, type SaleHead, type SaleStatus } from '../../domain/Sale.js';

type Product = { id: string; unit: string; price: string; discount: string; vat: string; rate: string; stock: string; minimum: string };
type Inventory = { id: string; stock: string; cost: string; tracks: boolean; unit: string };
type Batch = { id: string; quantity: string };

export class PrismaSaleRepository implements SaleRepository {
  constructor(private readonly prisma: PrismaClient) {}
  private db(tx?: TransactionContext) { return resolvePrismaClient(this.prisma, tx); }

  async lockShift(actor: Actor, tx: TransactionContext) {
    // Mismo bloqueo y orden que el cierre de caja: un cierre no puede pasar por delante de un borrador nuevo.
    const [row] = await this.db(tx).$queryRaw<{ id: string }[]>`
      SELECT sh.id::text AS id FROM cash_shifts sh
      JOIN cash_registers r ON r.id = sh.cash_register_id
      JOIN branches b ON b.id = r.branch_id
      WHERE sh.user_id = ${actor.id}::bigint AND b.id = ${actor.branchId}::bigint
        AND b.status = 'ACTIVA' AND r.status = 'ACTIVA' AND sh.closed_at IS NULL
      FOR UPDATE OF sh`;
    if (!row) throw new SaleError('Abre un turno de caja activo para operar una venta.', 409);
    return row.id;
  }

  async lockSale(shiftId: string, id: string, tx: TransactionContext) {
    const [sale] = await this.db(tx).$queryRaw<{ status: SaleStatus }[]>`
      SELECT status FROM sales WHERE id = ${id}::bigint AND cash_shift_id = ${shiftId}::bigint FOR UPDATE`;
    if (!sale) throw new SaleError('Venta no encontrada en el turno activo.', 404);
    return sale.status;
  }

  private heads(actor: Actor, id: string | null, before: string | null, db: PrismaDbHandle) {
    return db.$queryRaw<(SaleHead & {cashShiftId:string})[]>`
      SELECT s.id::text AS id, s.number::text AS number, sh.id::text AS "cashShiftId", s.status, to_json(s.occurred_at)#>>'{}' AS "occurredAt",
        CASE WHEN c.id IS NOT NULL AND (SELECT COUNT(*) FROM businesses) = 1 THEN jsonb_build_object('id', c.id::text, 'type', c.document_type,
          'number', c.document_number, 'name', c.legal_name) ELSE NULL END AS customer,
        v.net_subtotal::text AS subtotal, v.vat_amount::text AS vat, v.total::text AS total
      FROM sales s
      JOIN cash_shifts sh ON sh.id = s.cash_shift_id
      JOIN cash_registers r ON r.id = sh.cash_register_id
      JOIN v_sale_totals v ON v.sale_id = s.id
      LEFT JOIN customers c ON c.id = s.customer_id
      WHERE sh.user_id = ${actor.id}::bigint AND r.branch_id = ${actor.branchId}::bigint
        AND (${id}::bigint IS NULL OR s.id = ${id}::bigint)
        AND (${before}::bigint IS NULL OR s.id < ${before}::bigint)
      ORDER BY s.id DESC LIMIT 50`;
  }

  list(actor: Actor, before?: string) { return this.heads(actor, null, before ?? null, this.db()); }

  async get(actor: Actor, id: string, tx?: TransactionContext): Promise<SaleDetail | null> {
    // No mezclar la cabecera PENDIENTE con pagos de otra instantánea si se confirma en paralelo.
    if (!tx) return this.prisma.$transaction(inner => this.get(actor, id, inner), { isolationLevel: 'RepeatableRead' });
    const db = this.db(tx);
    const [sale] = await this.heads(actor, id, null, db);
    if (!sale) return null;
    const items = await db.$queryRaw<SaleDetail['items']>`
      SELECT a.sale_item_id::text AS id, p.id::text AS "productId", p.code, p.name, p.unit_of_measure AS "unitOfMeasure", p.image_url AS "imageUrl",
        a.quantity::text AS quantity, a.unit_price::text AS "unitPrice", a.unit_discount::text AS "unitDiscount",
        a.line_total::text AS total
      FROM v_sale_item_amounts a JOIN products p ON p.id = a.product_id
      WHERE a.sale_id = ${id}::bigint ORDER BY a.sale_item_id`;
    const [receipt] = await db.$queryRaw<NonNullable<SaleDetail['receipt']>[]>`
      SELECT rd.id::text AS id, rs.receipt_type AS type, rs.series, rd.number::text AS number, to_json(rd.issued_at)#>>'{}' AS date, rd.status
      FROM receipts rc JOIN receipt_documents rd ON rd.receipt_id = rc.id AND rd.is_current
      JOIN receipt_series rs ON rs.id = rd.receipt_series_id WHERE rc.sale_id = ${id}::bigint`;
    const payments = await db.$queryRaw<SaleDetail['payments']>`
      SELECT payment_method AS method, amount::text AS amount, cash_received::text AS "cashReceived", change_due::text AS change
      FROM v_payment_details WHERE sale_id = ${id}::bigint ORDER BY id`;
    return { ...sale, items, receipt: receipt ?? null, payments };
  }

  async availability(actor: Actor, ids: string[]) {
    return (await this.products(actor, ids, this.db())).map(({id,stock,minimum}) => ({id,stock,low:Number(stock)>0&&Number(stock)<=Number(minimum)}));
  }
  private products(actor: Actor, ids: string[], db: PrismaDbHandle) {
    // La configuración condicional de Amazonía no otorga exoneración automática (comentario DDL).
    // IGV estándar para GRAVADO; las demás afectaciones llevan 0. No se infiere un régimen especial.
    return db.$queryRaw<Product[]>`
      SELECT p.id::text AS id, p.unit_of_measure AS unit, p.sale_price::text AS price,
        (p.sale_price - CASE WHEN CURRENT_TIMESTAMP BETWEEN p.promotion_start_at AND p.promotion_end_at
          THEN COALESCE(p.promotional_price,p.sale_price) ELSE p.sale_price END)::text AS discount,
        p.default_vat_affectation AS vat, (CASE WHEN p.default_vat_affectation='GRAVADO' THEN '18.00' ELSE '0.00' END) AS rate,
        (CASE WHEN p.tracks_expiration THEN LEAST(COALESCE(i.quantity_on_hand,0),
          COALESCE((SELECT SUM(b.quantity_available) FROM batches b WHERE b.inventory_id=i.id
            AND b.expiration_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date),0))
          ELSE COALESCE(i.quantity_on_hand,0) END)::text AS stock,
        COALESCE(i.minimum_stock,0)::text AS minimum
      FROM products p LEFT JOIN inventories i ON i.product_id = p.id AND i.branch_id = ${actor.branchId}::bigint
      WHERE p.id = ANY(${ids}::text[]::bigint[]) AND p.status = 'ACTIVO'`;
  }

  async save(actor: Actor, shiftId: string, id: string | null, draft: Draft, tx: TransactionContext) {
    const db = this.db(tx);
    const ids = draft.items.map(line => line.productId);
    const products = await this.products(actor, ids, db);
    const byId = new Map(products.map(p => [p.id, p]));
    for (const line of draft.items) {
      const p = byId.get(line.productId);
      if (!p) throw new SaleError('Uno de los productos ya no está activo.', 409);
      if (p.unit === 'NIU' && line.milli % 1000 !== 0) throw new SaleError('Los productos por unidad requieren una cantidad entera.');
      if (milliUnits(p.stock) < line.milli) throw new SaleError('No hay existencias vendibles suficientes en esta sucursal.', 409);
      const effective = cents(p.price) - cents(p.discount);
      if (line.milli * effective < 500) throw new SaleError('El total de una línea debe ser al menos S/ 0.01.');
    }
    if (draft.customerId) {
      await this.assertCustomerScope(db);
      const exists = await db.$queryRaw<object[]>`SELECT 1 FROM customers WHERE id = ${draft.customerId}::bigint FOR KEY SHARE`;
      if (!exists.length) throw new SaleError('El cliente seleccionado no existe.', 404);
    }
    if (!id) {
      const [saved] = await db.$queryRaw<{ id: string }[]>`
        INSERT INTO sales(cash_shift_id, customer_id)
        VALUES(${shiftId}::bigint, ${draft.customerId}::bigint) RETURNING id::text AS id`;
      id = saved!.id;
    } else {
      await db.$executeRaw`UPDATE sales SET customer_id = ${draft.customerId}::bigint WHERE id = ${id}::bigint`;
      await db.$executeRaw`DELETE FROM sale_items WHERE sale_id = ${id}::bigint`;
    }
    for (const line of draft.items) {
      const p = byId.get(line.productId)!;
      await db.$executeRaw`
        INSERT INTO sale_items(sale_id, product_id, quantity, unit_price, unit_discount, vat_affectation, vat_rate)
        VALUES(${id}::bigint,${p.id}::bigint,${line.quantity}::numeric,${p.price}::numeric,${p.discount}::numeric,${p.vat},${p.rate}::numeric)`;
    }
    return id;
  }

  async close(actor: Actor, sale: SaleDetail, input: ConfirmInput, tx: TransactionContext) {
    const db = this.db(tx);
    const [scope] = await db.$queryRaw<{ identified: boolean }[]>`
      SELECT customer_id IS NOT NULL AS identified FROM sales WHERE id=${sale.id}::bigint`;
    if (scope?.identified) await this.assertCustomerScope(db);
    if (!sale.items.length) throw new SaleError('Agrega entre 1 y 50 productos.');
    // Misma secuencia de producto que recepción; bloquea inventario antes de cualquier lote.
    const lines = [...sale.items].sort((a,b) => BigInt(a.productId) < BigInt(b.productId) ? -1 : 1);
    for (const line of lines) {
      const [inv] = await db.$queryRaw<Inventory[]>`
        SELECT i.id::text AS id, i.quantity_on_hand::text AS stock, i.average_unit_cost::text AS cost,
          p.tracks_expiration AS tracks, p.unit_of_measure AS unit
        FROM inventories i JOIN products p ON p.id = i.product_id
        WHERE i.branch_id = ${actor.branchId}::bigint AND i.product_id = ${line.productId}::bigint
          AND p.status = 'ACTIVO' FOR UPDATE OF i FOR SHARE OF p`;
      const required = milliUnits(line.quantity);
      if (!inv || milliUnits(inv.stock) < required) throw new SaleError('No hay existencias vendibles suficientes en esta sucursal.', 409);
      if (inv.unit === 'NIU' && required % 1000 !== 0) throw new SaleError('Los productos por unidad requieren una cantidad entera.');
      let needs = required;
      if (inv.tracks) {
        const batches = await db.$queryRaw<Batch[]>`
          SELECT id::text AS id, quantity_available::text AS quantity FROM batches
          WHERE inventory_id = ${inv.id}::bigint AND quantity_available > 0
            AND expiration_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date
          ORDER BY expiration_date,id FOR UPDATE`;
        for (const batch of batches) {
          const n = Math.min(needs,milliUnits(batch.quantity));
          await db.$executeRaw`UPDATE batches SET quantity_available = quantity_available - ${quantity(n)}::numeric WHERE id = ${batch.id}::bigint`;
          await this.movement(actor, db, inv, batch.id, line.id, n);
          needs -= n;
          if (!needs) break;
        }
        if (needs) throw new SaleError('No hay existencias vendibles suficientes en esta sucursal.', 409);
      } else {
        await this.movement(actor, db, inv, null, line.id, required);
      }
      await db.$executeRaw`UPDATE inventories SET quantity_on_hand = quantity_on_hand - ${line.quantity}::numeric WHERE id = ${inv.id}::bigint`;
    }
    for (const p of input.payments) {
      await db.$executeRaw`
        INSERT INTO payments(sale_id, amount, payment_method, cash_received)
        VALUES(${sale.id}::bigint,${money(p.amount)}::numeric,${p.method},${p.cashReceived === null ? null : money(p.cashReceived)}::numeric)`;
    }
    const [seq] = await db.$queryRaw<{ id: string; number: string }[]>`
      UPDATE receipt_series SET last_number = last_number + 1
      WHERE branch_id=${actor.branchId}::bigint AND receipt_type=${input.receiptType} AND is_active AND last_number < 99999999
      RETURNING id::text AS id, last_number::text AS number`;
    if (!seq) throw new SaleError('No hay una serie activa con un correlativo disponible.', 409);
    const [receipt] = await db.$queryRaw<{ id: string }[]>`INSERT INTO receipts(sale_id) VALUES(${sale.id}::bigint) RETURNING id::text AS id`;
    await db.$executeRaw`
      INSERT INTO receipt_documents(receipt_id, receipt_series_id, number)
      VALUES(${receipt!.id}::bigint,${seq.id}::bigint,${seq.number}::bigint)`;
    await db.$executeRaw`UPDATE sales SET status='COMPLETADA', occurred_at=CURRENT_TIMESTAMP WHERE id=${sale.id}::bigint`;
  }

  private async assertCustomerScope(db: PrismaDbHandle) {
    const [row] = await db.$queryRaw<{ allowed: boolean }[]>`SELECT COUNT(*) = 1 AS allowed FROM businesses`;
    if (!row?.allowed) throw new SaleError('La identificación de clientes requiere una instalación con un solo negocio.', 503);
  }

  private movement(actor: Actor, db: PrismaDbHandle, inv: Inventory, batch: string | null, line: string, n: number) {
    return db.$executeRaw`
      INSERT INTO inventory_movements(inventory_id,batch_id,user_id,movement_type,quantity,reason,sale_item_id,unit_cost)
      VALUES(${inv.id}::bigint,${batch}::bigint,${actor.id}::bigint,'SALIDA',${quantity(n)}::numeric,'VENTA',${line}::bigint,${inv.cost}::numeric)`;
  }
  async cancel(id: string, tx: TransactionContext) {
    await this.db(tx).$executeRaw`UPDATE sales SET status='CANCELADA' WHERE id=${id}::bigint`;
  }
}
