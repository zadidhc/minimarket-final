import type {
  TransactionContext,
  TransactionPort,
} from '../../application/ports/TransactionPort.js';

/**
 * Adaptador de transacción en memoria (no-op) para pruebas unitarias y modo PERSISTENCE=memory.
 */
export class MemoryTransactionManager implements TransactionPort {
  async run<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return work(undefined);
  }
}
