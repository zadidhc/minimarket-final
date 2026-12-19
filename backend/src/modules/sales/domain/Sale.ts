/** Las cantidades se expresan en milésimas y los importes en céntimos; nunca en coma flotante. */
export class SaleError extends Error {
  constructor(message: string, readonly statusCode = 400, readonly code?: 'SALE_DRAFT_CHANGED') {
    super(message);
    this.name = 'SaleError';
  }
}
export type SaleStatus = 'PENDIENTE' | 'COMPLETADA' | 'CANCELADA';
export type SaleLineInput = { productId: string; quantity: string; milli: number };
export type Draft = { customerId: string | null; items: SaleLineInput[] };
export type PaymentMethod = 'EFECTIVO' | 'YAPE' | 'PLIN' | 'TARJETA';
export type Payment = { method: PaymentMethod; amount: number; cashReceived: number | null };
export type ReceiptType = 'BOLETA' | 'FACTURA';
export type ConfirmInput = { receiptType: ReceiptType; itemIds: string[]; payments: Payment[] };
export type Customer = { id: string; type: string; number: string; name: string };
export type SaleHead = {
  id: string; number: string; status: SaleStatus; customer: Customer | null;
  occurredAt: string; subtotal: string; vat: string; total: string;
};
export type SaleLine = {
  id: string; productId: string; code: string; name: string; unitOfMeasure: string; imageUrl?: string|null;
  quantity: string; unitPrice: string; unitDiscount: string; total: string;
};
export type SaleDetail = SaleHead & { cashShiftId?:string; items: SaleLine[]; receipt: null | {
  id?:string; type: ReceiptType; series: string; number: string; date: string; status: string;
}; payments: { method: PaymentMethod; amount: string; cashReceived: string | null; change: string | null }[] };
export type Actor = { id: string; branchId: string };

const fail = (message: string): never => { throw new SaleError(message); };
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Los datos de la venta no son válidos.');
  return value as Record<string, unknown>;
};
export function saleId(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) return fail('El identificador no es válido.');
  return value;
}
const scaled = (value: unknown, whole: number, places: number): number | null => {
  if (typeof value !== 'string' || !new RegExp(`^\\d{1,${whole}}(?:\\.\\d{1,${places}})?$`).test(value)) return null;
  const [integer, decimal=''] = value.split('.');
  return Number(integer) * 10**places + Number(decimal.padEnd(places, '0'));
};
export const money = (v: number) => `${Math.trunc(v/100)}.${String(v%100).padStart(2,'0')}`;
export const quantity = (v: number) => `${Math.trunc(v/1000)}.${String(v%1000).padStart(3,'0')}`;
export const cents = (v: string): number => scaled(v, 12, 2) ?? fail('El importe total supera el límite operativo.');
export const milliUnits = (v: string): number => scaled(v, 4, 3) ?? fail('La cantidad no es válida.');
export function parseDraft(raw: unknown): Draft {
  const data = record(raw);
  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 50) return fail('Agrega entre 1 y 50 productos.');
  const ids = new Set<string>();
  const items = data.items.map((value): SaleLineInput => {
    const line = record(value);
    const id = saleId(line.productId);
    if (ids.has(id)) return fail('No se permite repetir un producto.');
    ids.add(id);
    const milli = typeof line.quantity === 'string' ? scaled(line.quantity.trim().replace(',', '.'), 4, 3) : null;
    if (milli === null || milli <= 0) return fail('Ingresa una cantidad válida (máximo 9999,999).');
    return { productId: id, quantity: quantity(milli), milli };
  });
  return { customerId: data.customerId == null || data.customerId === '' ? null : saleId(data.customerId), items };
}
export function parseConfirm(raw: unknown): ConfirmInput {
  const data = record(raw);
  if (data.receiptType !== 'BOLETA' && data.receiptType !== 'FACTURA') return fail('Selecciona el tipo de comprobante.');
  if (!Array.isArray(data.itemIds) || data.itemIds.length < 1 || data.itemIds.length > 50)
    return fail('Carga el borrador antes de confirmar sus productos.');
  const itemIds = data.itemIds.map(saleId);
  if (new Set(itemIds).size !== itemIds.length) return fail('La revisión contiene líneas repetidas.');
  if (!Array.isArray(data.payments) || data.payments.length < 1 || data.payments.length > 12) return fail('Registra entre 1 y 12 pagos.');
  const payments = data.payments.map((value): Payment => {
    const p = record(value);
    if (p.method !== 'EFECTIVO' && p.method !== 'YAPE' && p.method !== 'PLIN' && p.method !== 'TARJETA') return fail('El medio de pago no es válido.');
    const amount = scaled(p.amount, 8, 2);
    if (amount === null || amount <= 0) return fail('Cada pago requiere un importe positivo de hasta dos decimales.');
    if (p.method === 'EFECTIVO') {
      const cash = scaled(p.cashReceived, 8, 2);
      if (cash === null || cash < amount) return fail('El efectivo recibido debe cubrir el importe aplicado.');
      return { method: p.method, amount, cashReceived: cash };
    }
    if (p.cashReceived != null || p.verified !== true) return fail('Confirma el cobro electrónico en el medio de pago antes de registrarlo.');
    return { method: p.method, amount, cashReceived: null };
  });
  return { receiptType: data.receiptType, itemIds, payments };
}
/** Editar un borrador vuelve a crear sus líneas en la misma transacción.
 * Comparar IDs antes de registrar efectos distingue incluso cambios con el mismo total. */
export function validateReviewedItems(input: ConfirmInput, lines: readonly Pick<SaleLine, 'id'>[]) {
  const reviewed = new Set(input.itemIds);
  if (reviewed.size !== lines.length || lines.some(line => !reviewed.has(line.id))) {
    throw new SaleError('El borrador cambió. Vuelve a cargarlo y verifica los pagos antes de confirmar.', 409, 'SALE_DRAFT_CHANGED');
  }
}
export function validatePaymentTotal(input: ConfirmInput, total: string, customer: Customer | null) {
  const totalCents = cents(total);
  if (input.payments.reduce((sum, p) => sum + p.amount, 0) !== totalCents) return fail('Los importes aplicados deben cubrir exactamente el total.');
  if (input.receiptType === 'FACTURA' && (customer?.type !== 'RUC' || !validRuc(customer.number))) return fail('Una factura exige un cliente con RUC válido.');
  if (input.receiptType === 'BOLETA' && totalCents > 70000 && !customer) return fail('Identifica al cliente para una boleta que supera S/ 700.');
}
function validRuc(s: string) {
  if (!/^\d{11}$/.test(s)) return false;
  const weights = [5,4,3,2,7,6,5,4,3,2];
  return (11 - weights.reduce((sum, w, i) => sum + w * Number(s[i]), 0)%11)%10 === Number(s[10]);
}
