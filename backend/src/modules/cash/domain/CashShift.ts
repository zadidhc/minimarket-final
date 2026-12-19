export type CashDetails = Record<string, string | number>;

export class CashShiftError extends Error {
  constructor(readonly statusCode: number, message: string, readonly code: string, readonly details?: CashDetails) {
    super(message);
    this.name = 'CashShiftError';
  }
}

/** Monetary API values are decimal strings, never binary floating-point numbers. */
export function parseCashAmount(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    throw new CashShiftError(400, 'Ingresa un importe válido en soles, no negativo y con hasta dos decimales.', 'INVALID_AMOUNT');
  }
  const [soles, cents = ''] = value.split('.') as [string, string?];
  return BigInt(soles).toString() + '.' + cents.padEnd(2, '0');
}

export function parseCashId(value: unknown): bigint {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    throw new CashShiftError(400, 'La caja o el turno indicado no es válido.', 'INVALID_ID');
  }
  return BigInt(value);
}

function toCents(amount: string): bigint {
  return BigInt(amount.replace('.', ''));
}

function fromCents(cents: bigint): string {
  const sign = cents < 0n ? '-' : '';
  const positive = cents < 0n ? -cents : cents;
  return sign + (positive / 100n).toString() + '.' + (positive % 100n).toString().padStart(2, '0');
}

export function cashDifference(countedCash: string, expectedCash: string): string {
  return fromCents(toCents(countedCash) - toCents(expectedCash));
}

export function assertCanCloseShift(countedCash: string, expectedCash: string, pendingSales: number): void {
  const difference = cashDifference(countedCash, expectedCash);
  const details = { expectedCash, difference, pendingSales };
  if (pendingSales > 0) {
    throw new CashShiftError(409, 'Completa o cancela las ventas pendientes antes de cerrar el turno.', 'PENDING_SALES', details);
  }
  if (difference !== '0.00') {
    throw new CashShiftError(409, 'El efectivo contado no coincide con el esperado. Revisa el conteo para cerrar el turno.', 'CASH_MISMATCH', details);
  }
}
