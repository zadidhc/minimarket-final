/**
 * Dominio de recepción de mercadería (entradas de proveedor).
 * No depende de Express ni de Prisma: solo reglas del negocio (RN-17, RN-18, Tabla 5).
 */

export const RECEIPT_STATUS = {
  PENDIENTE: 'PENDIENTE',
  RECIBIDA: 'RECIBIDA',
  ANULADA: 'ANULADA',
} as const;

export type ReceiptStatus = (typeof RECEIPT_STATUS)[keyof typeof RECEIPT_STATUS];

export const DOCUMENT_TYPES = ['FACTURA', 'GUIA_REMISION', 'BOLETA', 'OTRO'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Motivo registrado en inventory_movements para una entrada por compra. */
export const RECEIPT_MOVEMENT_REASON = 'RECEPCION_MERCADERIA';

/** Límites de las columnas numeric(7,3) y numeric(7,4) del MER. */
export const MAX_QUANTITY = 9999.999;
export const MAX_UNIT_COST = 999.9999;
export const MAX_ITEMS = 100;

export class ReceiptError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'ReceiptError';
  }
}

export type NewReceiptItem = { productId: string; quantity: number; unitCost: number; batchCode?: string; expirationDate?: string };

export type NewReceipt = {
  supplierId: string;
  documentType: DocumentType | null;
  documentNumber: string | null;
  notes: string | null;
  items: NewReceiptItem[];
};

const isId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,18}$/.test(value) && Number(value) > 0;

/** Comprueba que un número no tenga más decimales de los que admite su columna. */
export function hasMaxDecimals(value: number, decimals: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(decimals)) === value;
}

function decimal(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string' && /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw.trim())) return Number(raw);
  return Number.NaN;
}

function optionalText(raw: unknown, label: string, max: number): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') throw new ReceiptError(`${label} no es válido.`);
  const value = raw.trim();
  if (value.length > max) throw new ReceiptError(`${label} supera ${max} caracteres.`);
  return value || null;
}

/**
 * Valida y normaliza una nueva recepción antes de registrarla como PENDIENTE.
 * Regla: proveedor, al menos una línea, cantidades > 0, costos ≥ 0 y sin productos repetidos.
 */
export function validateNewReceipt(raw: unknown): NewReceipt {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ReceiptError('Datos de recepción inválidos.');
  }
  const data = raw as Record<string, unknown>;

  const supplierId = String(data.supplierId ?? '');
  if (!isId(supplierId)) throw new ReceiptError('Selecciona un proveedor.');

  const documentTypeRaw = optionalText(data.documentType, 'El tipo de documento', 40);
  if (documentTypeRaw !== null && !(DOCUMENT_TYPES as readonly string[]).includes(documentTypeRaw)) {
    throw new ReceiptError('Selecciona un tipo de documento válido.');
  }
  const documentType = documentTypeRaw as DocumentType | null;
  const documentNumber = optionalText(data.documentNumber, 'El número de documento', 50);
  if (documentType && !documentNumber) throw new ReceiptError('Ingresa el número del documento del proveedor.');
  if (!documentType && documentNumber) throw new ReceiptError('Selecciona el tipo de documento del proveedor.');
  const notes = optionalText(data.notes, 'La observación', 500);

  if (!Array.isArray(data.items) || data.items.length === 0) {
    throw new ReceiptError('Agrega al menos un producto a la recepción.');
  }
  if (data.items.length > MAX_ITEMS) throw new ReceiptError(`Una recepción admite como máximo ${MAX_ITEMS} productos.`);

  const seen = new Set<string>();
  const items = data.items.map((line, index): NewReceiptItem => {
    const position = `Línea ${index + 1}`;
    if (!line || typeof line !== 'object' || Array.isArray(line)) {
      throw new ReceiptError(`${position}: datos del producto inválidos.`);
    }
    const row = line as Record<string, unknown>;
    const productId = String(row.productId ?? '');
    if (!isId(productId)) throw new ReceiptError(`${position}: selecciona un producto.`);
    if (seen.has(productId)) throw new ReceiptError(`${position}: el producto ya está en la recepción; suma la cantidad en una sola línea.`);
    seen.add(productId);

    const quantity = decimal(row.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY || !hasMaxDecimals(quantity, 3)) {
      throw new ReceiptError(`${position}: la cantidad debe ser mayor que 0, hasta ${MAX_QUANTITY} y con máximo 3 decimales.`);
    }
    const unitCost = decimal(row.unitCost);
    if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > MAX_UNIT_COST || !hasMaxDecimals(unitCost, 4)) {
      throw new ReceiptError(`${position}: el costo unitario debe estar entre 0 y ${MAX_UNIT_COST}, con máximo 4 decimales.`);
    }
    const batchCode = optionalText(row.batchCode, `${position}: código de lote`, 100);
    const expirationDate = optionalText(row.expirationDate, `${position}: fecha de vencimiento`, 10);
    if (Boolean(batchCode) !== Boolean(expirationDate)) {
      throw new ReceiptError(`${position}: indica el código de lote y la fecha de vencimiento juntos.`);
    }
    if (expirationDate) {
      const date = new Date(expirationDate + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expirationDate) || expirationDate.startsWith('0000-') ||
          !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== expirationDate) {
        throw new ReceiptError(`${position}: fecha de vencimiento inválida.`);
      }
    }
    return { productId, quantity, unitCost, ...(batchCode && expirationDate ? { batchCode, expirationDate } : {}) };
  });

  return { supplierId, documentType, documentNumber, notes, items };
}

/**
 * Transiciones permitidas (Tabla 5 del entregable):
 * PENDIENTE → RECIBIDA (confirmar) y PENDIENTE → ANULADA (anular). Ninguna otra.
 */
export function assertTransition(current: string, next: ReceiptStatus): void {
  if (current !== RECEIPT_STATUS.PENDIENTE) {
    const verb = next === RECEIPT_STATUS.RECIBIDA ? 'confirmar' : 'anular';
    throw new ReceiptError(`No se puede ${verb} una recepción en estado ${current}. Solo se permiten recepciones PENDIENTES.`, 409);
  }
}

/* ---------- Aritmética decimal exacta (sin errores de coma flotante) ---------- */

/** Convierte un valor decimal a entero escalado (p. ej. "12.5", 3 → 12500n). */
export function toScaled(value: number | string, decimals: number): bigint {
  const text = typeof value === 'number' ? value.toFixed(decimals) : value.trim();
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new ReceiptError('Valor numérico inválido.');
  const fraction = (match[3] ?? '').padEnd(decimals + 1, '0');
  let scaled = BigInt(match[2]! + fraction.slice(0, decimals));
  if (Number(fraction[decimals]) >= 5) scaled += 1n; // redondeo half-up
  return match[1] ? -scaled : scaled;
}

/** Convierte un entero escalado a texto decimal (12500n, 3 → "12.500"). */
export function fromScaled(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(decimals + 1, '0');
  const integer = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals);
  return `${negative ? '-' : ''}${integer}${decimals ? '.' + fraction : ''}`;
}

export type StockSnapshot = { quantity: string; averageCost: string };

/**
 * Costo promedio ponderado móvil:
 *   nuevo costo = (stock actual × costo actual + cantidad recibida × costo recibido) / (stock actual + cantidad recibida)
 * Resultado redondeado a 4 decimales, como inventories.average_unit_cost (numeric(14,4)).
 */
export function applyEntry(current: StockSnapshot, quantity: number | string, unitCost: number | string): StockSnapshot {
  return applyEntries(current, [{quantity, unitCost}]);
}

/** Todas las líneas de un ingreso atómico usan un solo redondeo de costo. */
function applyEntries(
  current: StockSnapshot,
  entries: ReadonlyArray<{quantity:number|string; unitCost:number|string}>,
): StockSnapshot {
  const q0 = toScaled(current.quantity, 3);
  const c0 = toScaled(current.averageCost, 4);
  let incoming=0n, value=0n;
  for(const entry of entries){
    const q=toScaled(entry.quantity,3);
    if(q<=0n)throw new ReceiptError('La cantidad recibida debe ser mayor que cero.');
    incoming+=q;
    value+=q*toScaled(entry.unitCost,4);
  }
  if(q0+incoming > toScaled(MAX_QUANTITY,3)){
    throw new ReceiptError(`El stock resultante supera el máximo permitido (${MAX_QUANTITY}).`,409);
  }
  const base=q0>0n?q0:0n;
  const total=base+incoming;
  value+=base*c0;
  const average=(value*2n+total)/(total*2n);
  return {quantity:fromScaled(q0+incoming,3), averageCost:fromScaled(average,4)};
}

/** Importe de una línea (cantidad × costo) con 2 decimales. */
export function lineTotal(quantity: number | string, unitCost: number | string): string {
  const raw = toScaled(quantity, 3) * toScaled(unitCost, 4); // escala 7
  return fromScaled((raw + 50000n) / 100000n, 2);
}

/** Verifica que una recepción todavía pueda editarse (solo PENDIENTE). */
export function assertEditable(current: string): void {
  if (current !== RECEIPT_STATUS.PENDIENTE) {
    throw new ReceiptError(`La recepción está ${current} y es de solo lectura. Solo se editan recepciones PENDIENTES.`, 409);
  }
}

export type HistoryMovement = { movementType: string; quantity: string; unitCost: string; transferId?: string | null };
export type ReplayStep = { before: StockSnapshot; after: StockSnapshot };

/**
 * Reconstruye el stock y el costo promedio de un inventario recorriendo sus movimientos en orden.
 * ENTRADA promedia el costo (applyEntry); SALIDA y AJUSTE cambian la cantidad y conservan el costo.
 * Se usa para mostrar «stock anterior → nuevo» y el costo resultante sin agregar columnas al MER.
 */
export function replayMovements(history: HistoryMovement[]): ReplayStep[] {
  let state: StockSnapshot = { quantity: '0.000', averageCost: '0.0000' };
  const steps: ReplayStep[] = [];
  for(let i=0;i<history.length;){
    const m=history[i]!;
    const before=state;
    let nextIndex=i+1;
    if(m.movementType==='ENTRADA'){
      // El ingreso de una transferencia de varios lotes recalcula el promedio una sola vez
      // por inventario. Sus movimientos aparecen consecutivos, bajo el mismo bloqueo de inventario.
      if(m.transferId){
        while(history[nextIndex]?.movementType==='ENTRADA'&&history[nextIndex]?.transferId===m.transferId) nextIndex++;
      }
      const q0=toScaled(before.quantity,3);
      const safe=q0<0n?{...before,quantity:'0.000'}:before;
      const next=applyEntries(safe,history.slice(i,nextIndex));
      state=q0<0n?{...next,quantity:fromScaled(q0+toScaled(next.quantity,3),3)}:next;
    } else {
      const sign=m.movementType==='SALIDA'?-1n:1n;
      state={quantity:fromScaled(toScaled(before.quantity,3)+sign*toScaled(m.quantity,3),3),averageCost:before.averageCost};
    }
    while(i<nextIndex){steps.push({before,after:state});i++;}
  }
  return steps;
}
