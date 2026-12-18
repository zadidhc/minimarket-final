import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../generated/prisma/client.js';

let sharedClient: PrismaClient | undefined;
let sharedUrl: string | undefined;

/**
 * Devuelve una única instancia compartida de PrismaClient (pool PostgreSQL único) para todos los módulos.
 */
export function getPrismaClient(databaseUrl = process.env.DATABASE_URL): PrismaClient {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL no está configurada.');
  }

  if (sharedClient && sharedUrl === databaseUrl) {
    return sharedClient;
  }

  sharedUrl = databaseUrl;
  sharedClient = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });
  return sharedClient;
}

/**
 * Cierra el pool compartido al apagar el servidor.
 */
export async function disconnectPrismaClient(): Promise<void> {
  if (sharedClient) {
    const client = sharedClient;
    sharedClient = undefined;
    sharedUrl = undefined;
    await client.$disconnect();
  }
}
