import { randomBytes } from 'node:crypto';
import { ROLES } from '../modules/auth/domain/User.js';
import type { UserRepository } from '../modules/auth/application/ports/UserRepository.js';
import { AuthService } from '../modules/auth/application/use-cases/AuthService.js';
import { MemoryUserRepository } from '../modules/auth/infrastructure/persistence/MemoryUserRepository.js';
import { PrismaUserRepository } from '../modules/auth/infrastructure/persistence/PrismaUserRepository.js';
import { HmacTokenService } from '../modules/auth/infrastructure/security/HmacTokenService.js';
import { ScryptPasswordHasher } from '../modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { getPrismaClient } from '../shared/infrastructure/prisma/prismaClient.js';

const DEFAULT_TTL_HOURS = 8;
const DEMO_USERNAME = 'admin';
const DEMO_PASSWORD = 'admin12345';

let instance: AuthService | undefined;

function signingSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret) {
    return secret;
  }
  console.warn(
    '[auth] AUTH_SECRET no está definido: se usa un secreto aleatorio y las sesiones se cerrarán al reiniciar el backend.',
  );
  return randomBytes(48).toString('base64url');
}

function ttlSeconds(): number {
  const hours = Number(process.env.AUTH_TOKEN_TTL_HOURS ?? DEFAULT_TTL_HOURS);
  return Math.round((Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_TTL_HOURS) * 3600);
}

/** En modo memoria no hay tabla users: se crea un usuario de demostración (ADMIN_USERNAME / ADMIN_PASSWORD). */
function memoryUsers(hasher: ScryptPasswordHasher): UserRepository {
  const username = process.env.ADMIN_USERNAME?.trim() || DEMO_USERNAME;
  const password = process.env.ADMIN_PASSWORD || DEMO_PASSWORD;
  if (!process.env.ADMIN_PASSWORD) {
    console.warn(`[auth] PERSISTENCE=memory: usuario de demostración "${username}" con la contraseña por defecto.`);
  }
  const ready = hasher.hash(password).then(
    (passwordHash) =>
      new MemoryUserRepository([
        {
          id: '1',
          username,
          fullName: 'Administrador (memoria)',
          role: ROLES.ADMINISTRADOR,
          branchId: '1',
          branchName: 'Tienda principal',
          permissions: ['catalog:read', 'catalog:write'],
          status: 'ACTIVO',
          roleStatus: 'ACTIVO',
          passwordHash,
        },
      ]),
  );
  return { findByUsername: async (name) => (await ready).findByUsername(name) };
}

export function authService(): AuthService {
  if (instance) return instance;
  const hasher = new ScryptPasswordHasher();
  const tokens = new HmacTokenService(signingSecret(), ttlSeconds());
  const mode = process.env.PERSISTENCE ?? 'prisma';
  if (mode === 'memory') {
    return (instance = new AuthService(memoryUsers(hasher), hasher, tokens));
  }
  if (mode === 'prisma') {
    const db = getPrismaClient();
    return (instance = new AuthService(new PrismaUserRepository(db), hasher, tokens));
  }
  throw new Error(`PERSISTENCE inválido: ${mode}`);
}
