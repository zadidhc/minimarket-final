import type { TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import type { NewReceipt, ReceiptStatus } from '../../domain/StockReceipt.js';

export type ReceiptFilters = { status: string; q: string; page: number; pageSize: number };

export type ReceiptSummary = {
  id: string;
  receivedAt: string;
  confirmedAt: string | null;
  supplierName: string;
  supplierRuc: string;
  documentType: string | null;
  documentNumber: string | null;
  userName: string;
  branchName: string;
  status: ReceiptStatus;
  itemCount: number;
  total: string;
};

export type ReceiptLine = {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  unitOfMeasure: string;
  quantity: string;
  unitCost: string;
  subtotal: string;
  batchCode: string | null;
  expirationDate: string | null;
};

/** Impacto de una línea en el inventario: proyectado (PENDIENTE) o real (RECIBIDA). */
export type StockImpact = { stockBefore: string; stockAfter: string; costBefore: string; costAfter: string };

export type ReceiptDetail = ReceiptSummary & {
  supplierId: string;
  notes: string | null;
  items: Array<ReceiptLine & { impact?: StockImpact }>;
  /** Movimientos ENTRADA generados al confirmar (solo RECIBIDA). */
  movements?: Array<{ productCode: string; productName: string; reason: string; quantity: string } & StockImpact>;
};

/** Movimiento del historial de un inventario, en el orden de aplicación. */
export type InventoryHistoryRow = {
  inventoryId: string;
  productId: string;
  receiptItemId: string | null;
  transferId?: string | null;
  movementType: string;
  quantity: string;
  unitCost: string;
  reason: string;
};

export type SupplierOption = { id: string; ruc: string; legalName: string };
export type ProductOption = {
  id: string;
  code: string;
  name: string;
  categoryName: string;
  unitOfMeasure: string;
  tracksExpiration: boolean;
  status: string;
  stock: string;
  averageCost: string;
};

/** Registro bloqueado durante una confirmación o anulación. */
export type LockedReceipt = {
  id: string;
  status: string;
  items: Array<{ id: string; productId: string; quantity: string; unitCost: string; batchId: string | null }>;
};

export type LockedInventory = { id: string; quantity: string; averageCost: string };

/**
 * PUERTO DE SALIDA del módulo de abastecimiento.
 * El caso de uso solo conoce este contrato; Prisma/PostgreSQL o memoria lo implementan.
 * Los métodos que reciben `tx` deben ejecutarse dentro de la transacción indicada.
 */
export interface StockReceiptRepository {
  list(branchId: string, filters: ReceiptFilters): Promise<{ items: ReceiptSummary[]; total: number }>;
  get(branchId: string, id: string, tx?: TransactionContext): Promise<ReceiptDetail | null>;
  suppliers(): Promise<SupplierOption[]>;
  products(branchId: string): Promise<ProductOption[]>;
  supplierExists(id: string, tx?: TransactionContext): Promise<boolean>;
  findProducts(branchId: string, ids: string[], tx?: TransactionContext): Promise<ProductOption[]>;
  create(params: { branchId: string; userId: string; receipt: NewReceipt }, tx: TransactionContext): Promise<string>;
  /** Bloquea la recepción (SELECT … FOR UPDATE) para evitar dobles confirmaciones. */
  lockReceipt(branchId: string, id: string, tx: TransactionContext): Promise<LockedReceipt | null>;
  /** Bloquea (o crea con stock 0) el inventario del producto en la sucursal. */
  lockInventory(branchId: string, productId: string, tx: TransactionContext): Promise<LockedInventory>;
  saveInventory(id: string, quantity: string, averageCost: string, tx: TransactionContext): Promise<void>;
  incrementBatch(inventoryId: string, batchId: string, quantity: string, tx: TransactionContext): Promise<void>;
  addEntryMovement(
    params: { inventoryId: string; batchId: string | null; userId: string; quantity: string; unitCost: string; receiptItemId: string; reason: string },
    tx: TransactionContext,
  ): Promise<void>;
  setStatus(id: string, status: ReceiptStatus, tx: TransactionContext): Promise<void>;
  /** Reemplaza cabecera y líneas de una recepción PENDIENTE (editar borrador). */
  replaceContent(params: { id: string; branchId: string; receipt: NewReceipt }, tx: TransactionContext): Promise<void>;
  /** Historial completo de los inventarios afectados por la recepción, para reconstruir stock y costo. */
  history(branchId: string, receiptId: string): Promise<InventoryHistoryRow[]>;
}
