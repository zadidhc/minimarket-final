import type { CatalogRepository } from '../modules/catalog/application/ports/CatalogRepository.js';
import { MemoryCatalogRepository } from '../modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import { PrismaCatalogRepository } from '../modules/catalog/infrastructure/persistence/PrismaCatalogRepository.js';
import { getPrismaClient } from '../shared/infrastructure/prisma/prismaClient.js';

let instance: CatalogRepository | undefined;

/**
 * PUNTO DE VARIABILIDAD: lee la variable de entorno PERSISTENCE para inyectar el adaptador
 * de almacenamiento sin modificar los casos de uso ni el controlador HTTP.
 */
export function catalogRepository(): CatalogRepository {
  if (instance) return instance;
  const mode = process.env.PERSISTENCE ?? 'prisma';
  if (mode === 'memory') return (instance = new MemoryCatalogRepository());
  if (mode === 'prisma') {
    return (instance = new PrismaCatalogRepository(getPrismaClient()));
  }
  throw new Error(`PERSISTENCE inválido: ${mode}`);
}
