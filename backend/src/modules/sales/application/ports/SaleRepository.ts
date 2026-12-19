import type { TransactionContext } from '../../../../shared/application/ports/TransactionPort.js';
import type { Actor, ConfirmInput, Draft, SaleDetail, SaleHead, SaleStatus } from '../../domain/Sale.js';

export interface SaleRepository {
  availability(actor: Actor, ids: string[]): Promise<{id: string; stock: string; low: boolean}[]>;
  lockShift(actor: Actor, tx: TransactionContext): Promise<string>;
  lockSale(shiftId: string, id: string, tx: TransactionContext): Promise<SaleStatus>;
  list(actor: Actor, before?: string): Promise<SaleHead[]>;
  get(actor: Actor, id: string, tx?: TransactionContext): Promise<SaleDetail | null>;
  save(actor: Actor, shiftId: string, id: string | null, draft: Draft, tx: TransactionContext): Promise<string>;
  close(actor: Actor, sale: SaleDetail, input: ConfirmInput, tx: TransactionContext): Promise<void>;
  cancel(id: string, tx: TransactionContext): Promise<void>;
}
