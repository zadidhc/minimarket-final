import type { AuthUser } from '../../../auth/domain/User.js';
import type { TransactionPort, TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import {
  RECEIPT_MOVEMENT_REASON,
  RECEIPT_STATUS,
  ReceiptError,
  applyEntry,
  assertEditable,
  assertTransition,
  replayMovements,
  validateNewReceipt,
  type NewReceipt,
} from '../../domain/StockReceipt.js';
import type { InventoryHistoryRow, ReceiptDetail, ReceiptFilters, StockImpact, StockReceiptRepository } from '../ports/StockReceiptRepository.js';

const isId = (value: string) => /^\d{1,18}$/.test(value) && Number(value) > 0;

function branchOf(actor: AuthUser): string {
  if (!isId(actor.branchId) || !isId(actor.id)) throw new ReceiptError('Tu cuenta no tiene una sucursal válida asignada.', 403);
  return actor.branchId;
}

function receiptId(id: string): string {
  if (!isId(id)) throw new ReceiptError('Recepción no encontrada.', 404);
  return id;
}

/**
 * CASOS DE USO de CU-04 «Gestionar abastecimiento de mercadería» (RF-10):
 * listar, registrar (PENDIENTE), ver detalle, confirmar (RECIBIDA) y anular (ANULADA).
 * Depende solo de puertos: StockReceiptRepository y TransactionPort (DIP).
 */
export class StockReceiptService {
  constructor(
    private readonly repo: StockReceiptRepository,
    private readonly transactions: TransactionPort,
  ) {}

  list(actor: AuthUser, filters: ReceiptFilters) {
    const status = filters.status && Object.values(RECEIPT_STATUS).includes(filters.status as never) ? filters.status : '';
    // «ENT-2026-0085» es el código visible de la recepción 85: se busca por su número interno.
    const code = /^ENT-\d{4}-0*(\d+)$/i.exec(filters.q.trim());
    return this.repo.list(branchOf(actor), { ...filters, status, q: code ? code[1]! : filters.q.trim().slice(0, 60) });
  }

  async options(actor: AuthUser) {
    const branchId = branchOf(actor);
    const [suppliers, products] = await Promise.all([this.repo.suppliers(), this.repo.products(branchId)]);
    return { suppliers, products };
  }

  /**
   * Detalle de la recepción con su impacto en el inventario:
   * PENDIENTE → proyección (stock y costo promedio si se confirmara ahora, Paso 2 del prototipo);
   * RECIBIDA → movimientos generados con stock anterior → nuevo y costo resultante (reconstruidos del historial).
   */
  async get(actor: AuthUser, id: string): Promise<ReceiptDetail> {
    const branchId = branchOf(actor);
    const receipt = await this.repo.get(branchId, receiptId(id));
    if (!receipt) throw new ReceiptError('Recepción no encontrada.', 404);
    if (receipt.status === RECEIPT_STATUS.PENDIENTE) return this.projectPending(branchId, receipt);
    if (receipt.status === RECEIPT_STATUS.RECIBIDA) return this.withHistory(branchId, receipt);
    return receipt;
  }

  private async projectPending(branchId: string, receipt: ReceiptDetail): Promise<ReceiptDetail> {
    const stock = new Map((await this.repo.findProducts(branchId, receipt.items.map((i) => i.productId))).map((p) => [p.id, p]));
    return {
      ...receipt,
      items: receipt.items.map((item) => {
        const p = stock.get(item.productId);
        if (!p) return item;
        try {
          const after = applyEntry({ quantity: p.stock, averageCost: p.averageCost }, item.quantity, item.unitCost);
          return { ...item, impact: { stockBefore: p.stock, costBefore: p.averageCost, stockAfter: after.quantity, costAfter: after.averageCost } };
        } catch {
          return item; // superaría el máximo: la confirmación lo rechazará con un mensaje claro
        }
      }),
    };
  }

  private async withHistory(branchId: string, receipt: ReceiptDetail): Promise<ReceiptDetail> {
    const impacts = this.impacts(await this.repo.history(branchId, receipt.id));
    const items = receipt.items.map((item) => {
      const impact = impacts.get(item.id);
      return impact ? { ...item, impact } : item;
    });
    return {
      ...receipt,
      items,
      movements: items.flatMap((i) =>
        i.impact ? [{ productCode: i.productCode, productName: i.productName, quantity: i.quantity, reason: RECEIPT_MOVEMENT_REASON, ...i.impact }] : [],
      ),
    };
  }

  private impacts(history: InventoryHistoryRow[]): Map<string, StockImpact> {
    const byInventory = new Map<string, InventoryHistoryRow[]>();
    for (const row of history) {
      const rows = byInventory.get(row.inventoryId);
      if (rows) rows.push(row);
      else byInventory.set(row.inventoryId, [row]);
    }
    const result = new Map<string, StockImpact>();
    for (const rows of byInventory.values()) {
      replayMovements(rows).forEach((step, index) => {
        const itemId = rows[index]!.receiptItemId;
        if (itemId) {
          result.set(itemId, { stockBefore: step.before.quantity, costBefore: step.before.averageCost, stockAfter: step.after.quantity, costAfter: step.after.averageCost });
        }
      });
    }
    return result;
  }

  /** Comprueba proveedor, productos activos y aplicación de lotes dentro de la transacción. */
  private async checkReferences(branchId: string, receipt: NewReceipt, tx: TransactionContext) {
    if (!(await this.repo.supplierExists(receipt.supplierId, tx))) throw new ReceiptError('El proveedor seleccionado no existe.');
    const ids = receipt.items.map((item) => item.productId);
    const products = new Map((await this.repo.findProducts(branchId, ids, tx)).map((p) => [p.id, p]));
    receipt.items.forEach((item, index) => {
      const product = products.get(item.productId);
      if (!product) throw new ReceiptError(`Línea ${index + 1}: el producto no existe.`);
      if (product.status !== 'ACTIVO') throw new ReceiptError(`Línea ${index + 1}: ${product.name} está inactivo.`);
      if (product.tracksExpiration && !item.batchCode) {
        throw new ReceiptError(`Línea ${index + 1}: ${product.name} controla vencimiento y requiere lote.`);
      }
      if (!product.tracksExpiration && item.batchCode) {
        throw new ReceiptError(`Línea ${index + 1}: ${product.name} no utiliza lotes.`);
      }
    });
  }

  /** Registra la recepción en estado PENDIENTE. No modifica el stock (RN-17). */
  async create(actor: AuthUser, raw: unknown) {
    const branchId = branchOf(actor);
    const receipt = validateNewReceipt(raw);
    const id = await this.transactions.run(async (tx) => {
      await this.checkReferences(branchId, receipt, tx);
      return this.repo.create({ branchId, userId: actor.id, receipt }, tx);
    });
    return this.get(actor, id);
  }

  /** Edita una recepción PENDIENTE (botón «Volver a editar» del Paso 2). Tampoco modifica el stock. */
  async update(actor: AuthUser, id: string, raw: unknown) {
    const branchId = branchOf(actor);
    const target = receiptId(id);
    const receipt = validateNewReceipt(raw);
    await this.transactions.run(async (tx) => {
      const current = await this.repo.lockReceipt(branchId, target, tx);
      if (!current) throw new ReceiptError('Recepción no encontrada.', 404);
      assertEditable(current.status);
      await this.checkReferences(branchId, receipt, tx);
      await this.repo.replaceContent({ id: target, branchId, receipt }, tx);
    });
    return this.get(actor, target);
  }

  /**
   * Confirma la recepción en UNA transacción:
   * 1) bloquea la recepción y valida que siga PENDIENTE,
   * 2) por cada línea bloquea el inventario, suma el stock y recalcula el costo promedio,
   * 3) registra el movimiento ENTRADA vinculado a la línea,
   * 4) cambia el estado a RECIBIDA (confirmed_at = ahora).
   * Si algo falla, PostgreSQL revierte todo (RNF-02).
   */
  async confirm(actor: AuthUser, id: string) {
    const branchId = branchOf(actor);
    const target = receiptId(id);
    await this.transactions.run(async (tx) => {
      const receipt = await this.repo.lockReceipt(branchId, target, tx);
      if (!receipt) throw new ReceiptError('Recepción no encontrada.', 404);
      assertTransition(receipt.status, RECEIPT_STATUS.RECIBIDA);
      if (!receipt.items.length) throw new ReceiptError('La recepción no tiene productos.', 409);
      const products = new Map((await this.repo.findProducts(branchId, receipt.items.map(i => i.productId), tx)).map(p => [p.id, p]));
      for (const item of receipt.items) {
        const product = products.get(item.productId);
        if (!product || product.status !== 'ACTIVO' || product.tracksExpiration !== Boolean(item.batchId)) {
          throw new ReceiptError('Cambió la configuración o el estado de un producto. Edita la recepción antes de confirmar.', 409);
        }
      }
      const ordered = [...receipt.items].sort((a, b) => BigInt(a.productId) < BigInt(b.productId) ? -1 : BigInt(a.productId) > BigInt(b.productId) ? 1 : 0); // orden fijo: evita interbloqueos
      for (const item of ordered) {
        const inventory = await this.repo.lockInventory(branchId, item.productId, tx);
        const next = applyEntry(inventory, item.quantity, item.unitCost);
        await this.repo.saveInventory(inventory.id, next.quantity, next.averageCost, tx);
        if (item.batchId) await this.repo.incrementBatch(inventory.id, item.batchId, item.quantity, tx);
        await this.repo.addEntryMovement(
          { inventoryId: inventory.id, batchId: item.batchId, userId: actor.id, quantity: item.quantity, unitCost: item.unitCost, receiptItemId: item.id, reason: RECEIPT_MOVEMENT_REASON },
          tx,
        );
      }
      await this.repo.setStatus(target, RECEIPT_STATUS.RECIBIDA, tx);
    });
    return this.get(actor, target);
  }

  /** Anula una recepción PENDIENTE. No toca el inventario. */
  async cancel(actor: AuthUser, id: string) {
    const branchId = branchOf(actor);
    const target = receiptId(id);
    await this.transactions.run(async (tx) => {
      const receipt = await this.repo.lockReceipt(branchId, target, tx);
      if (!receipt) throw new ReceiptError('Recepción no encontrada.', 404);
      assertTransition(receipt.status, RECEIPT_STATUS.ANULADA);
      await this.repo.setStatus(target, RECEIPT_STATUS.ANULADA, tx);
    });
    return this.get(actor, target);
  }
}
