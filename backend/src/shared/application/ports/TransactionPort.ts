/**
 * Contexto opaco de transacción para desacoplar casos de uso de Prisma.
 */
export type TransactionContext = unknown;

/**
 * Puerto transversal para ejecutar operaciones atómicas entre repositorios de un mismo caso de uso.
 */
export interface TransactionPort {
  run<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T>;
}
