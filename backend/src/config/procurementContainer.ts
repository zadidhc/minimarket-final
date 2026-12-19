import { StockReceiptService } from '../modules/procurement/application/use-cases/StockReceiptService.js';
import { MemoryStockReceiptRepository } from '../modules/procurement/infrastructure/persistence/MemoryStockReceiptRepository.js';
import { PrismaStockReceiptRepository } from '../modules/procurement/infrastructure/persistence/PrismaStockReceiptRepository.js';
import { MemoryTransactionManager } from '../shared/infrastructure/persistence/MemoryTransactionManager.js';
import { PrismaTransactionManager } from '../shared/infrastructure/prisma/PrismaTransactionManager.js';
import { getPrismaClient } from '../shared/infrastructure/prisma/prismaClient.js';

let instance: StockReceiptService | undefined;

/**
 * Composición del módulo de abastecimiento (inyección de dependencias).
 * PERSISTENCE=prisma → PostgreSQL con transacciones ACID; PERSISTENCE=memory → adaptador en memoria.
 */
export function stockReceiptService(): StockReceiptService {
  if (instance) return instance;
  const mode = process.env.PERSISTENCE ?? 'prisma';
  if (mode === 'memory') return (instance = new StockReceiptService(new MemoryStockReceiptRepository(), new MemoryTransactionManager()));
  if (mode === 'prisma') {
    const db = getPrismaClient();
    return (instance = new StockReceiptService(new PrismaStockReceiptRepository(db), new PrismaTransactionManager(db)));
  }
  throw new Error(`PERSISTENCE inválido: ${mode}`);
}
