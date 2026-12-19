export type RegisterStatus = 'ACTIVA' | 'INACTIVA';
export type RegisterInput = { branchId: bigint; code: string; name: string; status: RegisterStatus };

export class CashRegisterError extends Error {
  constructor(readonly statusCode: number, message: string, readonly field?: string) {
    super(message);
    this.name = 'CashRegisterError';
  }
}

const invalid = (message: string, field?: string): never => { throw new CashRegisterError(400, message, field); };
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : invalid('Revisa los datos de la caja.');
}
export function registerReference(value: unknown, field = 'id'): bigint {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    return invalid('La referencia de caja, sucursal o cajero no es válida.', field);
  }
  return BigInt(value);
}
export function registerInput(value: unknown): RegisterInput {
  const raw = record(value);
  const branchId = registerReference(raw.branchId, 'branchId');
  const code = typeof raw.code === 'string' ? raw.code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9_-]{1,30}$/.test(code)) return invalid('Usa de 1 a 30 letras, números, guiones o guiones bajos para el código de caja.', 'code');
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) return invalid('Ingresa un nombre de caja de hasta 100 caracteres.', 'name');
  if (raw.status !== 'ACTIVA' && raw.status !== 'INACTIVA') return invalid('Selecciona el estado de la caja.', 'status');
  return { branchId, code, name, status: raw.status };
}
export function assignmentInput(value: unknown): boolean {
  const raw = record(value);
  if (typeof raw.assigned !== 'boolean') return invalid('Indica si se debe asignar la caja.');
  return raw.assigned;
}

export function assertRegisterChange(
  previous: { branchId: string; status: RegisterStatus; openShift: boolean; hasHistory: boolean; assignedCount: number },
  next: RegisterInput,
): void {
  const moving = previous.branchId !== String(next.branchId);
  if (previous.openShift && (moving || next.status !== previous.status)) {
    throw new CashRegisterError(409, 'Cierra el turno abierto antes de cambiar el estado o la sucursal de la caja.');
  }
  if (moving && previous.hasHistory) {
    throw new CashRegisterError(409, 'No se puede trasladar una caja con historial de turnos. Registra una nueva en la sucursal de destino.', 'branchId');
  }
  if (moving && previous.assignedCount > 0) {
    throw new CashRegisterError(409, 'Retira las asignaciones de la caja antes de cambiarla de sucursal.', 'branchId');
  }
}
