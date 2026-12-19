import { saleId, SaleError, type Actor } from '../../domain/Sale.js';
import type { CashierReadPort, ReadFilter } from '../ports/CashierReadPort.js';

const statuses = ['PENDIENTE','COMPLETADA','CANCELADA'] as const;
const receiptStatuses = ['PENDIENTE','ENVIADO','ACEPTADO','ACEPTADO_CON_OBSERVACION','RECHAZADO','ANULADO'] as const;
const methods = ['EFECTIVO','YAPE','PLIN','TARJETA'] as const;
const receiptTypes = ['BOLETA','FACTURA'] as const;
const invalid = (): never => { throw new SaleError('Revisa los filtros de la consulta.'); };

function optional(value: unknown) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return invalid();
  return value.trim() || null;
}
function choice<T extends string>(value: unknown, options: readonly T[]) {
  const input = optional(value);
  return input === null ? null : options.find(option => option === input) ?? invalid();
}
function date(value: unknown) {
  const input = optional(value);
  if (input === null) return null;
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(input)) return invalid();
  const d = new Date(input + 'T00:00:00.000Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== input) return invalid();
  return input;
}
type Query = Readonly<Record<string, unknown>>;
function filters(query: Query): ReadFilter {
  const from = date(query.from), to = date(query.to);
  const q = optional(query.q), cursor = optional(query.before), size = optional(query.limit);
  if ((from && to && from > to) || (q && q.length > 80) || (size && (!/^\d{1,2}$/.test(size) || Number(size) < 1 || Number(size) > 50))) return invalid();
  return {q, from, to, before: cursor === null ? null : saleId(cursor), limit: size === null ? 20 : Number(size)};
}
function page<T extends {id: string}>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, next: rows.length > limit ? items.at(-1)!.id : null };
}
export class CashierReadService {
  constructor(private readonly repository: CashierReadPort) {}
  dashboard(actor: Actor) { return this.repository.dashboard(actor); }
  async history(actor: Actor, query: Query) {
    const f = filters(query);
    return page(await this.repository.history(actor, {...f,status:choice(query.status,statuses),method:choice(query.method,methods)}), f.limit);
  }
  async receipts(actor: Actor, query: Query) {
    const f = filters(query);
    return page(await this.repository.receipts(actor, {...f,status:choice(query.status,receiptStatuses),type:choice(query.type,receiptTypes)}), f.limit);
  }
  async receipt(actor: Actor, id: unknown) {
    const result = await this.repository.receipt(actor, saleId(id));
    if (!result) throw new SaleError('Comprobante interno no encontrado.',404);
    return result;
  }
}
