import type { PrismaClient } from '../../../../generated/prisma/client.js';
import type { TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import { resolvePrismaClient } from '../../../../shared/infrastructure/prisma/PrismaTransactionManager.js';
import { ReceiptError, type NewReceipt, type NewReceiptItem, type ReceiptStatus } from '../../domain/StockReceipt.js';
import type {
  InventoryHistoryRow,
  LockedInventory,
  LockedReceipt,
  ProductOption,
  ReceiptDetail,
  ReceiptFilters,
  ReceiptSummary,
  StockReceiptRepository,
  SupplierOption,
} from '../../application/ports/StockReceiptRepository.js';

/** Columnas comunes del listado y del detalle (los numeric se leen como texto para no perder precisión). */
type SummaryRow = Omit<ReceiptSummary, 'itemCount'> & { itemCount: number | bigint };

/**
 * ADAPTADOR DE SALIDA: implementa StockReceiptRepository con PostgreSQL.
 * Usa las tablas existentes del MER (stock_receipts, stock_receipt_items, inventories,
 * inventory_movements) sin modificar su estructura. Consultas parametrizadas (sin concatenar SQL).
 */
export class PrismaStockReceiptRepository implements StockReceiptRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: TransactionContext) {
    return resolvePrismaClient(this.prisma, tx);
  }

  async list(branchId: string, filters: ReceiptFilters) {
    const like = `%${filters.q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    const offset = (filters.page - 1) * filters.pageSize;
    const rows = await this.db().$queryRaw<Array<SummaryRow & { totalRows: bigint }>>`
      SELECT sr.id::text AS id, to_json(sr.received_at)#>>'{}' AS "receivedAt", to_json(sr.confirmed_at)#>>'{}' AS "confirmedAt",
        s.legal_name AS "supplierName", s.ruc AS "supplierRuc", sr.document_type AS "documentType",
        sr.document_number AS "documentNumber", u.name || ' ' || u.last_name AS "userName", b.name AS "branchName", sr.status,
        COALESCE(t.items, 0)::int AS "itemCount", COALESCE(t.total, 0)::numeric(14,2)::text AS total,
        COUNT(*) OVER() AS "totalRows"
      FROM stock_receipts sr
      JOIN suppliers s ON s.id = sr.supplier_id
      JOIN users u ON u.id = sr.user_id
      JOIN branches b ON b.id = sr.branch_id
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS items, SUM(i.quantity * i.unit_cost) AS total
        FROM stock_receipt_items i WHERE i.stock_receipt_id = sr.id
      ) t ON TRUE
      WHERE sr.branch_id = ${branchId}::bigint
        AND (${filters.status} = '' OR sr.status = ${filters.status})
        AND (${filters.q} = '' OR s.legal_name ILIKE ${like} OR s.ruc ILIKE ${like} OR sr.document_number ILIKE ${like} OR sr.id::text = ${filters.q})
      ORDER BY sr.received_at DESC, sr.id DESC
      LIMIT ${filters.pageSize} OFFSET ${offset}`;
    return {
      items: rows.map(({ totalRows: _total, ...row }) => ({ ...row, itemCount: Number(row.itemCount) })),
      total: Number(rows[0]?.totalRows ?? 0),
    };
  }

  async get(branchId: string, id: string, tx?: TransactionContext): Promise<ReceiptDetail | null> {
    const db = this.db(tx);
    const [head] = await db.$queryRaw<Array<SummaryRow & { supplierId: string; notes: string | null }>>`
      SELECT sr.id::text AS id, to_json(sr.received_at)#>>'{}' AS "receivedAt", to_json(sr.confirmed_at)#>>'{}' AS "confirmedAt",
        s.id::text AS "supplierId", s.legal_name AS "supplierName", s.ruc AS "supplierRuc",
        sr.document_type AS "documentType", sr.document_number AS "documentNumber", sr.notes,
        u.name || ' ' || u.last_name AS "userName", b.name AS "branchName", sr.status,
        (SELECT COUNT(*) FROM stock_receipt_items i WHERE i.stock_receipt_id = sr.id)::int AS "itemCount",
        COALESCE((SELECT SUM(i.quantity * i.unit_cost) FROM stock_receipt_items i WHERE i.stock_receipt_id = sr.id), 0)::numeric(14,2)::text AS total
      FROM stock_receipts sr
      JOIN suppliers s ON s.id = sr.supplier_id
      JOIN users u ON u.id = sr.user_id
      JOIN branches b ON b.id = sr.branch_id
      WHERE sr.id = ${id}::bigint AND sr.branch_id = ${branchId}::bigint`;
    if (!head) return null;
    const items = await db.$queryRaw<ReceiptDetail['items']>`
      SELECT i.id::text AS id, p.id::text AS "productId", p.code AS "productCode", p.name AS "productName",
        p.unit_of_measure AS "unitOfMeasure", i.quantity::text AS quantity, i.unit_cost::text AS "unitCost",
        (i.quantity * i.unit_cost)::numeric(14,2)::text AS subtotal,
        b.batch_code AS "batchCode", to_char(b.expiration_date, 'YYYY-MM-DD') AS "expirationDate"
      FROM stock_receipt_items i JOIN products p ON p.id = i.product_id
      LEFT JOIN batches b ON b.id = i.batch_id
      WHERE i.stock_receipt_id = ${id}::bigint ORDER BY i.id`;
    return { ...head, itemCount: Number(head.itemCount), items };
  }

  suppliers() {
    return this.db().$queryRaw<SupplierOption[]>`
      SELECT id::text AS id, ruc, legal_name AS "legalName" FROM suppliers ORDER BY legal_name LIMIT 500`;
  }

  private productQuery(branchId: string, ids: string[] | null, tx?: TransactionContext) {
    return this.db(tx).$queryRaw<ProductOption[]>`
      SELECT p.id::text AS id, p.code, p.name, c.name AS "categoryName", p.unit_of_measure AS "unitOfMeasure",
        p.tracks_expiration AS "tracksExpiration", p.status,
        COALESCE(inv.quantity_on_hand, 0)::text AS stock, COALESCE(inv.average_unit_cost, 0)::text AS "averageCost"
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN inventories inv ON inv.product_id = p.id AND inv.branch_id = ${branchId}::bigint
      WHERE (${ids}::text[] IS NULL AND p.status = 'ACTIVO') OR p.id = ANY(${ids}::text[]::bigint[])
      ORDER BY p.name LIMIT 1000`;
  }

  products(branchId: string) {
    return this.productQuery(branchId, null);
  }

  findProducts(branchId: string, ids: string[], tx?: TransactionContext) {
    return this.productQuery(branchId, ids, tx);
  }

  async supplierExists(id: string, tx?: TransactionContext) {
    const rows = await this.db(tx).$queryRaw<unknown[]>`SELECT 1 FROM suppliers WHERE id = ${id}::bigint`;
    return rows.length > 0;
  }

  /** El DDL exige un lote ya referenciado al guardar PENDIENTE. Un lote nuevo nace con saldo cero. */
  private async resolveBatch(branchId: string, item: NewReceiptItem, tx: TransactionContext): Promise<string | null> {
    if (!item.batchCode || !item.expirationDate) return null;
    const db = this.db(tx);
    const inventory = await this.lockInventory(branchId, item.productId, tx);
    await db.$executeRaw`
      INSERT INTO batches (inventory_id, batch_code, expiration_date, quantity_available)
      VALUES (${inventory.id}::bigint, ${item.batchCode}, ${item.expirationDate}::date, 0)
      ON CONFLICT (inventory_id, batch_code, expiration_date) DO NOTHING`;
    const [batch] = await db.$queryRaw<Array<{ id: string }>>`
      SELECT id::text FROM batches WHERE inventory_id = ${inventory.id}::bigint
      AND batch_code = ${item.batchCode} AND expiration_date = ${item.expirationDate}::date`;
    if (!batch) throw new ReceiptError('No se pudo preparar el lote.', 409);
    return batch.id;
  }

  private async insertItems(id: string, branchId: string, items: NewReceiptItem[], tx: TransactionContext) {
    const db = this.db(tx);
    // Tomar bloqueos de inventario en el mismo orden que confirm(), conservar el orden visual de líneas.
    const batches = new Map<string, string | null>();
    for (const item of [...items].sort((a, b) => BigInt(a.productId) < BigInt(b.productId) ? -1 : BigInt(a.productId) > BigInt(b.productId) ? 1 : 0)) {
      batches.set(item.productId, await this.resolveBatch(branchId, item, tx));
    }
    for (const item of items) {
      await db.$queryRaw`
        INSERT INTO stock_receipt_items (stock_receipt_id, product_id, batch_id, quantity, unit_cost)
        VALUES (${id}::bigint, ${item.productId}::bigint, ${batches.get(item.productId) ?? null}::bigint, ${item.quantity}::numeric(7,3), ${item.unitCost}::numeric(7,4))
        RETURNING id`;
    }
  }

  async create(params: { branchId: string; userId: string; receipt: NewReceipt }, tx: TransactionContext) {
    const db = this.db(tx);
    const { receipt } = params;
    const [row] = await db.$queryRaw<Array<{ id: string }>>`
      INSERT INTO stock_receipts (branch_id, supplier_id, user_id, document_type, document_number, notes, status)
      VALUES (${params.branchId}::bigint, ${receipt.supplierId}::bigint, ${params.userId}::bigint,
        ${receipt.documentType}, ${receipt.documentNumber}, ${receipt.notes}, 'PENDIENTE')
      RETURNING id::text AS id`;
    if (!row) throw new ReceiptError('No se pudo registrar la recepción.', 500);
    await this.insertItems(row.id, params.branchId, receipt.items, tx);
    return row.id;
  }

  async lockReceipt(branchId: string, id: string, tx: TransactionContext): Promise<LockedReceipt | null> {
    const db = this.db(tx);
    const [head] = await db.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT id::text AS id, status FROM stock_receipts
      WHERE id = ${id}::bigint AND branch_id = ${branchId}::bigint FOR UPDATE`;
    if (!head) return null;
    const items = await db.$queryRaw<LockedReceipt['items']>`
      SELECT id::text AS id, product_id::text AS "productId", quantity::text AS quantity, unit_cost::text AS "unitCost", batch_id::text AS "batchId"
      FROM stock_receipt_items WHERE stock_receipt_id = ${id}::bigint ORDER BY id FOR UPDATE`;
    return { ...head, items };
  }

  async lockInventory(branchId: string, productId: string, tx: TransactionContext): Promise<LockedInventory> {
    const db = this.db(tx);
    // Crea el registro de inventario si el producto aún no tiene uno en la sucursal (RN-10: uno por producto y sucursal).
    await db.$queryRaw`
      INSERT INTO inventories (branch_id, product_id) VALUES (${branchId}::bigint, ${productId}::bigint)
      ON CONFLICT (branch_id, product_id) DO NOTHING RETURNING id`;
    const [row] = await db.$queryRaw<LockedInventory[]>`
      SELECT id::text AS id, quantity_on_hand::text AS quantity, average_unit_cost::text AS "averageCost"
      FROM inventories WHERE branch_id = ${branchId}::bigint AND product_id = ${productId}::bigint FOR UPDATE`;
    if (!row) throw new ReceiptError('No se pudo preparar el inventario del producto.', 500);
    return row;
  }

  async saveInventory(id: string, quantity: string, averageCost: string, tx: TransactionContext) {
    await this.db(tx).$queryRaw`
      UPDATE inventories SET quantity_on_hand = ${quantity}::numeric, average_unit_cost = ${averageCost}::numeric
      WHERE id = ${id}::bigint RETURNING id`;
  }

  async incrementBatch(inventoryId: string, batchId: string, quantity: string, tx: TransactionContext) {
    const rows = await this.db(tx).$queryRaw<Array<{ id: string }>>`
      UPDATE batches SET quantity_available = quantity_available + ${quantity}::numeric
      WHERE id = ${batchId}::bigint AND inventory_id = ${inventoryId}::bigint
        AND quantity_available + ${quantity}::numeric <= 9999.999
      RETURNING id::text`;
    if (!rows.length) throw new ReceiptError('Lote no válido para el inventario o saldo máximo superado.', 409);
  }

  async addEntryMovement(
    params: { inventoryId: string; batchId: string | null; userId: string; quantity: string; unitCost: string; receiptItemId: string; reason: string },
    tx: TransactionContext,
  ) {
    await this.db(tx).$queryRaw`
      INSERT INTO inventory_movements (inventory_id, batch_id, user_id, movement_type, quantity, reason, stock_receipt_item_id, unit_cost)
      VALUES (${params.inventoryId}::bigint, ${params.batchId}::bigint, ${params.userId}::bigint, 'ENTRADA', ${params.quantity}::numeric,
        ${params.reason}, ${params.receiptItemId}::bigint, ${params.unitCost}::numeric)
      RETURNING id`;
  }

  async setStatus(id: string, status: ReceiptStatus, tx: TransactionContext) {
    await this.db(tx).$queryRaw`
      UPDATE stock_receipts
      SET status = ${status}, confirmed_at = CASE WHEN ${status} = 'RECIBIDA' THEN GREATEST(now(), received_at) ELSE NULL END
      WHERE id = ${id}::bigint RETURNING id`;
  }

  async replaceContent(params: { id: string; branchId: string; receipt: NewReceipt }, tx: TransactionContext) {
    const db = this.db(tx);
    const { receipt } = params;
    await db.$queryRaw`
      UPDATE stock_receipts SET supplier_id = ${receipt.supplierId}::bigint, document_type = ${receipt.documentType},
        document_number = ${receipt.documentNumber}, notes = ${receipt.notes}
      WHERE id = ${params.id}::bigint AND status = 'PENDIENTE' RETURNING id`;
    // Las líneas de una recepción PENDIENTE aún no generaron movimientos: se pueden reemplazar (Tabla 19, C*).
    await db.$executeRaw`DELETE FROM stock_receipt_items WHERE stock_receipt_id = ${params.id}::bigint`;
    await this.insertItems(params.id, params.branchId, receipt.items, tx);
  }

  history(branchId: string, receiptId: string) {
    // La identidad se asigna tras adquirir el bloqueo del inventario en todos los
    // productores del diario. occurred_at por defecto es el inicio de la transacción:
    // puede preceder a un ingreso/egreso que se aplicó primero mientras esta esperaba.
    return this.db().$queryRaw<InventoryHistoryRow[]>`
      WITH relevant AS (
        SELECT m2.inventory_id, MAX(m2.id) AS last_movement
        FROM inventory_movements m2 JOIN stock_receipt_items i ON i.id = m2.stock_receipt_item_id
        WHERE i.stock_receipt_id = ${receiptId}::bigint GROUP BY m2.inventory_id
      )
      SELECT m.inventory_id::text AS "inventoryId", inv.product_id::text AS "productId",
        m.stock_receipt_item_id::text AS "receiptItemId", transfer.stock_transfer_id::text AS "transferId",
        m.movement_type AS "movementType", m.quantity::text AS quantity, m.unit_cost::text AS "unitCost", m.reason
      FROM inventory_movements m
      JOIN relevant r ON r.inventory_id = m.inventory_id AND m.id <= r.last_movement
      JOIN inventories inv ON inv.id = m.inventory_id
      LEFT JOIN stock_transfer_items transfer ON transfer.id = m.stock_transfer_item_id
      WHERE inv.branch_id = ${branchId}::bigint
      ORDER BY m.inventory_id, m.id`;
  }
}
