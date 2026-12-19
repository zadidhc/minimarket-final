/**
 * Inicializa usuarios ficticios de desarrollo por rol (ADMINISTRADOR, ALMACENERO, CAJERO)
 * sin sobrescribir usuarios ya existentes ni almacenar contraseñas en SQL o Git.
 *
 * Uso:
 *   docker compose exec backend npx tsx src/scripts-seed-dev.ts [contraseña_dev]
 * Si no se indica DEV_SEED_PASSWORD, genera claves aleatorias por cuenta nueva
 * y las muestra una sola vez en terminal interactiva. Nunca modifica cuentas existentes.
 * Solo fuera de producción.
 */
import { randomBytes } from 'node:crypto';
import { ROLES } from './modules/auth/domain/User.js';
import { ScryptPasswordHasher } from './modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { disconnectPrismaClient, getPrismaClient } from './shared/infrastructure/prisma/prismaClient.js';

const DEMO_RUC = '20000000001';
const DEMO_BRANCH_CODE = 'PRINCIPAL';

if (process.env.NODE_ENV === 'production') {
  console.error('El seed de cuentas demo no se puede ejecutar en producción.');
  process.exit(1);
}

const [argPassword] = process.argv.slice(2);
const configuredPassword = argPassword ?? process.env.DEV_SEED_PASSWORD;
if (configuredPassword !== undefined && configuredPassword.length < 8) {
  console.error('DEV_SEED_PASSWORD debe tener al menos 8 caracteres.');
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

    // Sin clave configurada, cada cuenta nueva recibe una clave diferente.
    const password = configuredPassword ?? randomBytes(18).toString('base64url');
    const passwordHash = await hasher.hash(password);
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
    // Mostrar una sola vez, únicamente en una terminal interactiva local.
    // CI y pruebas automáticas no imprimen contraseñas.
    if (configuredPassword === undefined && process.stdout.isTTY) {
      console.log(`Clave inicial de ${spec.username}: ${password}`);
    }
  }
  // Provision only the known demo cashier and demo box; other cashiers require explicit assignment.
  await db.$executeRaw`
    INSERT INTO cash_register_assignments (user_id, cash_register_id)
    SELECT u.id, cr.id FROM users u JOIN roles r ON r.id = u.role_id
    JOIN cash_registers cr ON cr.branch_id = u.branch_id
    WHERE u.username = 'cajero' AND u.branch_id = ${branch.id} AND u.status = 'ACTIVO'
      AND r.name = 'CAJERO' AND r.status = 'ACTIVO' AND cr.code = 'CAJA-01' AND cr.status = 'ACTIVA'
    ON CONFLICT DO NOTHING
  `;
} finally {
  await disconnectPrismaClient();
}
