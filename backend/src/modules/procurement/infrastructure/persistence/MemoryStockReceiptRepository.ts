import { fromScaled, lineTotal, toScaled, type NewReceipt, type ReceiptStatus } from '../../domain/StockReceipt.js';
import type {
  InventoryHistoryRow,
  LockedInventory,
  LockedReceipt,
  ProductOption,
  ReceiptDetail,
  ReceiptFilters,
  StockReceiptRepository,
  SupplierOption,
} from '../../application/ports/StockReceiptRepository.js';

type StoredReceipt = {
  id: string;
  branchId: string;
  supplierId: string;
  userId: string;
  receivedAt: string;
  confirmedAt: string | null;
  status: ReceiptStatus;
  documentType: string | null;
  documentNumber: string | null;
  notes: string | null;
  items: Array<{ id: string; productId: string; quantity: string; unitCost: string }>;
};

export type MemoryInventory = { id: string; branchId: string; productId: string; quantity: string; averageCost: string };
export type MemoryMovement = { inventoryId: string; userId: string; type: 'ENTRADA'; quantity: string; unitCost: string; receiptItemId: string; reason: string };

/**
 * ADAPTADOR DE SALIDA en memoria: misma interfaz que PrismaStockReceiptRepository (LSP).
 * Permite probar los casos de uso sin servidor HTTP ni base de datos real (RNF-14).
 */
export class MemoryStockReceiptRepository implements StockReceiptRepository {
  readonly receipts: StoredReceipt[] = [];
  readonly inventories: MemoryInventory[] = [];
  readonly movements: MemoryMovement[] = [];
  private sequence = 0;

  constructor(
    private readonly supplierRows: SupplierOption[] = [{ id: '1', ruc: '20100000001', legalName: 'Distribuidora Andina S.A.C.' }],
    private readonly productRows: Array<Omit<ProductOption, 'stock' | 'averageCost'>> = [
      { id: '1', code: 'ABA-001', name: 'Arroz extra 1 kg', categoryName: 'Abarrotes', unitOfMeasure: 'NIU', tracksExpiration: false, status: 'ACTIVO' },
      { id: '2', code: 'BEB-001', name: 'Agua mineral 625 ml', categoryName: 'Bebidas', unitOfMeasure: 'NIU', tracksExpiration: false, status: 'ACTIVO' },
      { id: '3', code: 'LAC-001', name: 'Yogur fresa 1 L', categoryName: 'Lácteos', unitOfMeasure: 'NIU', tracksExpiration: true, status: 'ACTIVO' },
    ],
    private readonly users: Record<string, string> = { '1': 'Lucía Almacén' },
  ) {}

  private next() {
    return String(++this.sequence);
  }

  private stockOf(branchId: string, productId: string) {
    return this.inventories.find((i) => i.branchId === branchId && i.productId === productId);
  }

  private withStock(branchId: string, product: Omit<ProductOption, 'stock' | 'averageCost'>): ProductOption {
    const inv = this.stockOf(branchId, product.id);
    return { ...product, stock: inv?.quantity ?? '0.000', averageCost: inv?.averageCost ?? '0.0000' };
  }

  private detail(r: StoredReceipt): ReceiptDetail {
    const supplier = this.supplierRows.find((s) => s.id === r.supplierId);
    const items = r.items.map((i) => {
      const p = this.productRows.find((x) => x.id === i.productId)!;
      return { id: i.id, productId: p.id, productCode: p.code, productName: p.name, unitOfMeasure: p.unitOfMeasure, quantity: i.quantity, unitCost: i.unitCost, subtotal: lineTotal(i.quantity, i.unitCost) };
    });
    const total = items.reduce((sum, i) => sum + toScaled(i.subtotal, 2), 0n);
    return {
      id: r.id, receivedAt: r.receivedAt, confirmedAt: r.confirmedAt, supplierId: r.supplierId,
      supplierName: supplier?.legalName ?? '—', supplierRuc: supplier?.ruc ?? '—',
      documentType: r.documentType, documentNumber: r.documentNumber, notes: r.notes,
      userName: this.users[r.userId] ?? 'Usuario ' + r.userId, branchName: 'Sucursal ' + r.branchId,
      status: r.status, itemCount: items.length, total: fromScaled(total, 2), items,
    };
  }

  async list(branchId: string, filters: ReceiptFilters) {
    const q = filters.q.toLowerCase();
    const rows = this.receipts
      .filter((r) => r.branchId === branchId && (!filters.status || r.status === filters.status))
      .map((r) => this.detail(r))
      .filter((r) => !q || [r.supplierName, r.supplierRuc, r.documentNumber ?? '', r.id].some((v) => v.toLowerCase().includes(q)))
      .reverse();
    const start = (filters.page - 1) * filters.pageSize;
    return { items: rows.slice(start, start + filters.pageSize).map(({ items: _i, notes: _n, supplierId: _s, movements: _m, ...summary }) => summary), total: rows.length };
  }

  async get(branchId: string, id: string) {
    const r = this.receipts.find((x) => x.id === id && x.branchId === branchId);
    return r ? this.detail(r) : null;
  }

  async suppliers() {
    return this.supplierRows;
  }

  async products(branchId: string) {
    return this.productRows.filter((p) => p.status === 'ACTIVO').map((p) => this.withStock(branchId, p));
  }

  async supplierExists(id: string) {
    return this.supplierRows.some((s) => s.id === id);
  }

  async findProducts(branchId: string, ids: string[]) {
    return this.productRows.filter((p) => ids.includes(p.id)).map((p) => this.withStock(branchId, p));
  }

  async create(params: { branchId: string; userId: string; receipt: NewReceipt }) {
    const id = this.next();
    this.receipts.push({
      id, branchId: params.branchId, supplierId: params.receipt.supplierId, userId: params.userId,
      receivedAt: new Date().toISOString(), confirmedAt: null, status: 'PENDIENTE',
      documentType: params.receipt.documentType, documentNumber: params.receipt.documentNumber, notes: params.receipt.notes,
      items: params.receipt.items.map((i) => ({ id: this.next(), productId: i.productId, quantity: i.quantity.toFixed(3), unitCost: i.unitCost.toFixed(4) })),
    });
    return id;
  }

  async lockReceipt(branchId: string, id: string): Promise<LockedReceipt | null> {
    const r = this.receipts.find((x) => x.id === id && x.branchId === branchId);
    return r ? { id: r.id, status: r.status, items: r.items.map((i) => ({ ...i })) } : null;
  }

  async lockInventory(branchId: string, productId: string): Promise<LockedInventory> {
    let inv = this.stockOf(branchId, productId);
    if (!inv) {
      inv = { id: this.next(), branchId, productId, quantity: '0.000', averageCost: '0.0000' };
      this.inventories.push(inv);
    }
    return { id: inv.id, quantity: inv.quantity, averageCost: inv.averageCost };
  }

  async saveInventory(id: string, quantity: string, averageCost: string) {
    const inv = this.inventories.find((i) => i.id === id);
    if (inv) Object.assign(inv, { quantity, averageCost });
  }

  async addEntryMovement(params: { inventoryId: string; userId: string; quantity: string; unitCost: string; receiptItemId: string; reason: string }) {
    this.movements.push({ ...params, type: 'ENTRADA' });
  }

  async setStatus(id: string, status: ReceiptStatus) {
    const r = this.receipts.find((x) => x.id === id);
    if (r) Object.assign(r, { status, confirmedAt: status === 'RECIBIDA' ? new Date().toISOString() : null });
  }

  async replaceContent(params: { id: string; receipt: NewReceipt }) {
    const r = this.receipts.find((x) => x.id === params.id);
    if (!r || r.status !== 'PENDIENTE') return;
    Object.assign(r, {
      supplierId: params.receipt.supplierId, documentType: params.receipt.documentType,
      documentNumber: params.receipt.documentNumber, notes: params.receipt.notes,
      items: params.receipt.items.map((i) => ({ id: this.next(), productId: i.productId, quantity: i.quantity.toFixed(3), unitCost: i.unitCost.toFixed(4) })),
    });
  }

  async history(branchId: string, receiptId: string): Promise<InventoryHistoryRow[]> {
    const r = this.receipts.find((x) => x.id === receiptId && x.branchId === branchId);
    if (!r) return [];
    const itemIds = new Set(r.items.map((i) => i.id));
    const touched = new Set(this.movements.filter((m) => itemIds.has(m.receiptItemId)).map((m) => m.inventoryId));
    return this.movements
      .filter((m) => touched.has(m.inventoryId))
      .map((m) => ({
        inventoryId: m.inventoryId, productId: this.inventories.find((i) => i.id === m.inventoryId)!.productId,
        receiptItemId: m.receiptItemId, movementType: m.type, quantity: m.quantity, unitCost: m.unitCost, reason: m.reason,
      }));
  }
}
