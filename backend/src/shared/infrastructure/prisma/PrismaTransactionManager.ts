import type { Prisma, PrismaClient } from '../../../generated/prisma/client.js';
import type {
  TransactionContext,
  TransactionPort,
} from '../../application/ports/TransactionPort.js';

export type PrismaDbHandle = PrismaClient | Prisma.TransactionClient;

/**
 * Resuelve el cliente Prisma activo: si hay una transacción en curso la reutiliza,
 * de lo contrario usa el PrismaClient principal.
 */
export function resolvePrismaClient(
  fallback: PrismaClient,
  tx?: TransactionContext,
): PrismaDbHandle {
  return (tx as Prisma.TransactionClient | undefined) ?? fallback;
}

/**
 * Adaptador Prisma para TransactionPort usando transacciones ACID de PostgreSQL.
 */
export class PrismaTransactionManager implements TransactionPort {
  constructor(private readonly db: PrismaClient) {}

  async run<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return this.db.$transaction((tx) => work(tx));
  }
}
