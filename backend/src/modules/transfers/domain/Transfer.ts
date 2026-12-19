export type TransferAction = 'dispatch' | 'receive' | 'cancel';
export type TransferStatus = 'PENDIENTE' | 'EN_TRANSITO' | 'RECIBIDA' | 'CANCELADA';

export const transitions: Readonly<Record<TransferAction, {from: TransferStatus; to: TransferStatus}>> = {
  dispatch: {from: 'PENDIENTE', to: 'EN_TRANSITO'},
  receive: {from: 'EN_TRANSITO', to: 'RECIBIDA'},
  cancel: {from: 'PENDIENTE', to: 'CANCELADA'},
};

export class TransferError extends Error {
  constructor(readonly code: string, readonly statusCode = 422) {
    super(code);
    this.name = 'TransferError';
  }
}

export function transferId(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    throw new TransferError('TRANSFER_INVALID_FORM');
  }
  return value;
}

export type TransferDraft = {
  originBranchId: string; destinationBranchId: string; reason: string; notes: string | null;
  items: {productId: string; batchId: string | null; quantity: string}[];
};

export function transferDraft(value: unknown): TransferDraft {
  if (!value || typeof value !== 'object') throw new TransferError('TRANSFER_INVALID_FORM');
  const form = value as Record<string, unknown>;
  const originBranchId = transferId(form.originBranchId);
  const destinationBranchId = transferId(form.destinationBranchId);
  const reason = typeof form.reason === 'string' ? form.reason.trim() : '';
  const notes = typeof form.notes === 'string' ? form.notes.trim() || null : null;
  if (originBranchId === destinationBranchId) throw new TransferError('TRANSFER_DISTINCT_BRANCHES');
  if (!reason || reason.length > 50 || (notes?.length ?? 0) > 1000 || !Array.isArray(form.items) ||
      form.items.length < 1 || form.items.length > 100) throw new TransferError('TRANSFER_INVALID_FORM');
  const keys = new Set<string>();
  const items = form.items.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new TransferError('TRANSFER_INVALID_FORM');
    const row = raw as Record<string, unknown>;
    const productId = transferId(row.productId);
    const batchId = row.batchId == null || row.batchId === '' ? null : transferId(row.batchId);
    const quantity = typeof row.quantity === 'string' ? row.quantity : '';
    if (!/^\d{1,4}(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0) throw new TransferError('TRANSFER_INVALID_QUANTITY');
    const key = productId + ':' + (batchId ?? '');
    if (keys.has(key)) throw new TransferError('TRANSFER_DUPLICATE_LINE');
    keys.add(key);
    return {productId, batchId, quantity};
  });
  return {originBranchId, destinationBranchId, reason, notes, items};
}
