/**
 * Inicializa usuarios ficticios de desarrollo por rol (ADMINISTRADOR, ALMACENERO, CAJERO)
 * sin sobrescribir usuarios ya existentes ni almacenar contraseñas en SQL o Git.
 *
 * Uso:
 *   docker compose exec backend npx tsx src/scripts-seed-dev.ts [contraseña_dev]
 * También lee DEV_SEED_PASSWORD desde el entorno (solo fuera de producción).
 */
import { ROLES } from './modules/auth/domain/User.js';
import { ScryptPasswordHasher } from './modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { disconnectPrismaClient, getPrismaClient } from './shared/infrastructure/prisma/prismaClient.js';

const DEMO_RUC = '20000000001';
const DEMO_BRANCH_CODE = 'PRINCIPAL';

const [argPassword] = process.argv.slice(2);
const password =
  argPassword ??
  process.env.DEV_SEED_PASSWORD ??
  (process.env.NODE_ENV === 'production' ? '' : 'minimarket123');

if (password.length < 8) {
  console.error('Define DEV_SEED_PASSWORD (mínimo 8 caracteres) o pásala como argumento.');
  process.exit(1);
}

const DEV_USERS = [
  { username: 'admin', name: 'Andrea', lastName: 'Integración', roleName: ROLES.ADMINISTRADOR },
  { username: 'almacenero', name: 'Lucía', lastName: 'Almacén', roleName: ROLES.ALMACENERO },
  { username: 'cajero', name: 'Diego', lastName: 'Caja', roleName: ROLES.CAJERO },
] as const;

const db = getPrismaClient();
const hasher = new ScryptPasswordHasher();

try {
  const branch = await db.branches.findFirst({
    where: { code: DEMO_BRANCH_CODE, businesses: { ruc: DEMO_RUC } },
    orderBy: { id: 'asc' },
  });

  if (!branch) {
    throw new Error('No existe la sucursal PRINCIPAL de demostración. Ejecuta primero db/init/03-seed-dev.sql.');
  }

  const passwordHash = await hasher.hash(password);

  for (const spec of DEV_USERS) {
    const existing = await db.users.findUnique({ where: { username: spec.username } });
    if (existing) {
      console.log(`Usuario "${spec.username}" ya existe; conservado sin cambios.`);
      continue;
    }

    const role = await db.roles.findUnique({ where: { name: spec.roleName } });
    if (!role) {
      throw new Error(`No existe el rol ${spec.roleName}. Ejecuta primero db/init/03-seed-dev.sql.`);
    }

    await db.users.create({
      data: {
        branch_id: branch.id,
        role_id: role.id,
        username: spec.username,
        name: spec.name,
        last_name: spec.lastName,
        status: 'ACTIVO',
        password_hash: passwordHash,
      },
    });
    console.log(`Usuario "${spec.username}" creado con rol ${spec.roleName} en sucursal ${branch.code}.`);
  }
} finally {
  await disconnectPrismaClient();
}
