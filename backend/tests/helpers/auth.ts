import {MemorySessionActivityStore} from '../../src/modules/auth/infrastructure/persistence/MemorySessionActivityStore.js';
import { AuthService } from '../../src/modules/auth/application/use-cases/AuthService.js';
import { ROLES } from '../../src/modules/auth/domain/User.js';
import { MemoryUserRepository } from '../../src/modules/auth/infrastructure/persistence/MemoryUserRepository.js';
import { HmacTokenService } from '../../src/modules/auth/infrastructure/security/HmacTokenService.js';
import { ScryptPasswordHasher } from '../../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';

export const TEST_SECRET = 'secreto-de-pruebas-con-al-menos-32-caracteres';
export const TEST_USER = { username: 'cajero', password: 'clave-segura-123' };

/** AuthService en memoria con usuarios activos por rol y un usuario inactivo (antiguo). */
export async function createTestAuth(now: () => number = Date.now) {
  const hasher = new ScryptPasswordHasher();
  const passwordHash = await hasher.hash(TEST_USER.password);
  const users = new MemoryUserRepository([
    {
      id: '1',
      username: TEST_USER.username,
      fullName: 'Caja Principal',
      role: ROLES.ADMINISTRADOR,
      branchId: '1',
      branchName: 'Tienda principal',
      permissions: ['catalog:read', 'catalog:write'],
      status: 'ACTIVO',
      roleStatus: 'ACTIVO',
      passwordHash,
    },
    {
      id: '2',
      username: 'antiguo',
      fullName: 'Usuario Inactivo',
      role: ROLES.ADMINISTRADOR,
      branchId: '1',
      branchName: 'Tienda principal',
      permissions: ['catalog:read', 'catalog:write'],
      status: 'INACTIVO',
      roleStatus: 'ACTIVO',
      passwordHash,
    },
    {
      id: '3',
      username: 'vendedor',
      fullName: 'Vendedor Sucursal 1',
      role: ROLES.CAJERO,
      branchId: '1',
      branchName: 'Tienda principal',
      permissions: ['catalog:read', 'sales:write'],
      status: 'ACTIVO',
      roleStatus: 'ACTIVO',
      passwordHash,
    },
    {
      id: '4',
      username: 'almacenero',
      fullName: 'Almacenero Sucursal 2',
      role: ROLES.ALMACENERO,
      branchId: '2',
      branchName: 'Sucursal Norte',
      permissions: ['catalog:read', 'inventory:write'],
      status: 'ACTIVO',
      roleStatus: 'ACTIVO',
      passwordHash,
    },
    {
      id: '5',
      username: 'rolinactivo',
      fullName: 'Rol Deshabilitado',
      role: ROLES.CAJERO,
      branchId: '1',
      branchName: 'Tienda principal',
      permissions: [],
      status: 'ACTIVO',
      roleStatus: 'INACTIVO',
      passwordHash,
    },
  ]);
  return new AuthService(users, hasher, new HmacTokenService(TEST_SECRET, 3600, now), new MemorySessionActivityStore(now));
}
