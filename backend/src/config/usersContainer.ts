import { ScryptPasswordHasher } from '../modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { MemoryUserAccountRepository } from '../modules/users/infrastructure/persistence/MemoryUserAccountRepository.js';
import { PrismaUserAccountRepository } from '../modules/users/infrastructure/persistence/PrismaUserAccountRepository.js';
import { UserAccountService } from '../modules/users/application/use-cases/UserAccountService.js';
import { MemoryTransactionManager } from '../shared/infrastructure/persistence/MemoryTransactionManager.js';
import { PrismaTransactionManager } from '../shared/infrastructure/prisma/PrismaTransactionManager.js';
import { getPrismaClient } from '../shared/infrastructure/prisma/prismaClient.js';

let instance: UserAccountService | undefined;

export function userAccountService(): UserAccountService {
  if (instance) return instance;
  const mode = process.env.PERSISTENCE ?? 'prisma';
  const hasher = new ScryptPasswordHasher();
  if (mode === 'memory') {
    return (instance = new UserAccountService(new MemoryUserAccountRepository(), hasher, new MemoryTransactionManager()));
  }
  if (mode === 'prisma') {
    const db = getPrismaClient();
    return (instance = new UserAccountService(new PrismaUserAccountRepository(db), hasher, new PrismaTransactionManager(db)));
  }
  throw new Error(`PERSISTENCIA inválida: ${mode}`);
}
