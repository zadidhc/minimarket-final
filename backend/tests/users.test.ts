import {MemorySessionActivityStore} from '../src/modules/auth/infrastructure/persistence/MemorySessionActivityStore.js';
import { describe, expect, it } from 'vitest';
import { ROLES, type AuthUser } from '../src/modules/auth/domain/User.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { MemoryTransactionManager } from '../src/shared/infrastructure/persistence/MemoryTransactionManager.js';
import { UserAccountService } from '../src/modules/users/application/use-cases/UserAccountService.js';
import type { UpdateUserAccountInput } from '../src/modules/users/domain/UserAccount.js';
import { MemoryUserAccountRepository } from '../src/modules/users/infrastructure/persistence/MemoryUserAccountRepository.js';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import { MemoryUserRepository } from '../src/modules/auth/infrastructure/persistence/MemoryUserRepository.js';
import { AuthService } from '../src/modules/auth/application/use-cases/AuthService.js';
import { HmacTokenService } from '../src/modules/auth/infrastructure/security/HmacTokenService.js';

const actor: AuthUser = {
  id: '1',
  username: 'admin',
  fullName: 'Administrador',
  role: ROLES.ADMINISTRADOR,
  branchId: '1',
  branchName: 'Tienda principal',
  permissions: [],
};

function setup() {
  const repo = new MemoryUserAccountRepository(
    [{
      id: '1', username: 'admin', name: 'Administrador', lastName: 'Principal',
      phone: null, status: 'ACTIVO', passwordHash: 'hash-no-debe-exponerse',
      branchId: '1', branch: 'Tienda principal', roleId: '1', role: ROLES.ADMINISTRADOR,
      createdBy: null, createdByUserId: null,
    }],
    [
      { id: '1', name: 'Tienda principal', businessId: '1' },
      { id: '2', name: 'Sucursal Norte', businessId: '1' },
      { id: '3', name: 'Sucursal otra', businessId: '2' },
      { id: '4', name: 'Sucursal inactiva', businessId: '1', status: 'INACTIVA' },
    ],
    [
      { id: '1', name: ROLES.ADMINISTRADOR },
      { id: '2', name: ROLES.ALMACENERO },
      { id: '3', name: ROLES.CAJERO },
      { id: '4', name: 'ROL_INACTIVO', status: 'INACTIVO' },
    ],
  );
  const service = new UserAccountService(repo, new ScryptPasswordHasher(), new MemoryTransactionManager());
  return { repo, service };
}

describe('UserAccountService', () => {
  it('recorta nombres y teléfono antes de validar y exige confirmar la contraseña', async () => {
    const { service } = setup();
    await expect(service.create(actor, {
      username: 'recortado',
      name: ' Ana ',
      lastName: ' Perez ',
      phone: ' 999 111 222 ',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).resolves.toMatchObject({ name: 'Ana', lastName: 'Perez', phone: '999 111 222' });
    await expect(service.update(actor, '1', {
      name: ' Administrador ',
      lastName: ' Principal ',
      phone: ' 999 111 222 ',
      branchId: '1',
      roleId: '1',
    })).resolves.toMatchObject({ name: 'Administrador', lastName: 'Principal', phone: '999 111 222' });
    await expect(service.create(actor, {
      username: 'otro',
      name: '   ',
      lastName: 'Perez',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.create(actor, {
      username: 'telefono_invalido',
      name: 'Ana',
      lastName: 'Perez',
      phone: 'teléfono',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.create(actor, {
      username: 'telefono_valido',
      name: 'Ana',
      lastName: 'Perez',
      phone: '+51 999 111 222',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).resolves.toMatchObject({ phone: '+51 999 111 222' });
    await expect(service.create(actor, {
      username: 'telefono_invalido_2',
      name: 'Ana',
      lastName: 'Perez',
      phone: 'abc',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.create(actor, {
      username: 'confirmacion_invalida',
      name: 'Ana',
      lastName: 'Perez',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'otra',
    })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('lista, crea y actualiza usuarios sin exponer el hash', async () => {
    const { repo, service } = setup();
    const created = await service.create(actor, {
      username: '  CAJERO_1 ',
      name: 'Ana',
      lastName: 'Perez',
      phone: null,
      branchId: '2',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    });
    expect(created.username).toBe('cajero_1');
    expect(JSON.stringify(created)).not.toContain('passwordHash');
    expect(JSON.stringify(created)).not.toContain('hash-no');
    const passwordBeforeEdit = (await repo.get(created.id, '1'))?.passwordHash;

    const updated = await service.update(actor, created.id, {
      name: 'Ana María',
      lastName: 'Pérez',
      phone: '999999999',
      branchId: '2',
      roleId: '3',
    });
    expect(updated.username).toBe('cajero_1');
    expect(JSON.stringify(updated)).not.toContain('passwordHash');
    expect((await repo.get(created.id, '1'))?.passwordHash).toBe(passwordBeforeEdit);
    const attemptedRename = {
      username: 'otro_usuario',
      name: 'Ana María',
      lastName: 'Pérez',
      branchId: '2',
      roleId: '3',
    } as UpdateUserAccountInput;
    await expect(service.update(actor, created.id, attemptedRename)).rejects.toMatchObject({ statusCode: 400 });
    expect((await repo.get(created.id, '1'))?.username).toBe('cajero_1');
  });

  it('solo ofrece sucursales y roles activos y filtra la lista', async () => {
    const { repo, service } = setup();
    const options = await repo.options('1');
    expect(options.branches.map(branch => branch.id)).toEqual(['1', '2']);
    expect(options.roles.map(role => role.id)).toEqual(['1', '2', '3']);
    await expect(repo.validateBranchAndRole('4', '3', '1')).resolves.toBe(false);
    await expect(repo.validateBranchAndRole('1', '4', '1')).resolves.toBe(false);
    await service.create(actor, {
      username: 'cajero_norte',
      name: 'Ana',
      lastName: 'Pérez',
      branchId: '2',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    });
    const filtered = await service.list(actor, { q: 'cajero', branchId: '2', role: ROLES.CAJERO, status: 'ACTIVO' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.username).toBe('cajero_norte');
  });

  it('rechaza cuentas fuera del negocio y protege al propio administrador', async () => {
    const { service } = setup();
    await expect(service.create(actor, {
      username: 'nuevo',
      name: 'Nuevo',
      lastName: 'Usuario',
      branchId: '3',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).rejects.toMatchObject({ statusCode: 403 });

    await expect(service.setStatus(actor, '1', 'INACTIVO')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('elimina solamente cuentas inactivas sin referencias y protege la cuenta propia', async () => {
    const { repo, service } = setup();
    const input = { name: 'Prueba', lastName: 'Usuario', phone: null, branchId: '1', roleId: '3', passwordHash: 'hash', createdByUserId: '1' };
    const target = await repo.create({ ...input, username: 'borrable' }, '1');
    await expect(service.delete(actor, '1')).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.delete(actor, '999')).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.delete(actor, target.id)).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.delete({ ...actor, role: ROLES.CAJERO }, target.id)).rejects.toMatchObject({ statusCode: 403 });
    const other = await repo.create({ ...input, username: 'otro_negocio', branchId: '3' }, '2');
    await repo.setStatus(other.id, 'INACTIVO', '2');
    await expect(service.delete(actor, other.id)).rejects.toMatchObject({ statusCode: 404 });
    await service.setStatus(actor, target.id, 'INACTIVO');
    await service.delete(actor, target.id);
    expect(await repo.get(target.id, '1')).toBeNull();
  });

  it('conserva al usuario inactivo que tiene registros asociados', async () => {
    const { repo, service } = setup();
    const input = { name: 'Prueba', lastName: 'Usuario', phone: null, branchId: '1', roleId: '3', passwordHash: 'hash' };
    const creator = await repo.create({ ...input, username: 'creador', createdByUserId: '1' }, '1');
    await repo.create({ ...input, username: 'creado', createdByUserId: creator.id }, '1');
    await service.setStatus(actor, creator.id, 'INACTIVO');
    await expect(service.delete(actor, creator.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(await repo.get(creator.id, '1')).toMatchObject({ status: 'INACTIVO' });
  });

  it('protege al último administrador activo', async () => {
    const { service } = setup();
    await expect(service.setStatus(actor, '1', 'INACTIVO')).rejects.toMatchObject({ statusCode: 403 }); // propia cuenta
    await expect(service.update(actor, '1', {
      name: 'Administrador',
      lastName: 'Principal',
      branchId: '1',
      roleId: '3',
    })).rejects.toMatchObject({ statusCode: 403 }); // protección del rol propio
    const manager: AuthUser = { ...actor, id: '99' };
    await expect(service.setStatus(manager, '1', 'INACTIVO')).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.update(manager, '1', {
      name: 'Administrador',
      lastName: 'Principal',
      branchId: '1',
      roleId: '3',
    })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('permite perfil propio pero bloquea cambio de rol propio y protege el último admin', async () => {
    const { repo, service } = setup();
    await expect(service.update(actor, '1', {
      name: 'Administrador',
      lastName: 'Actualizado',
      phone: '+51999999999',
      branchId: '1',
      roleId: '1',
    })).resolves.toMatchObject({ id: '1', lastName: 'Actualizado' });

    await repo.create({
      username: 'segundo',
      name: 'Segundo',
      lastName: 'Admin',
      phone: null,
      branchId: '1',
      roleId: '1',
      passwordHash: 'hash',
      createdByUserId: '1',
    }, '1');
    await expect(service.update(actor, '1', {
      name: 'Administrador',
      lastName: 'Principal',
      branchId: '1',
      roleId: '3',
    })).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rechaza usuario duplicado y actualiza contraseña sin devolver el hash', async () => {
    const { repo, service } = setup();
    await service.create(actor, {
      username: 'duplicado',
      name: 'Ana',
      lastName: 'Uno',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    });
    const previousHash = (await repo.get('2', '1'))?.passwordHash;
    await expect(service.create(actor, {
      username: 'duplicado',
      name: 'Otra',
      lastName: 'Persona',
      branchId: '1',
      roleId: '3',
      password: 'clave-prueba',
      confirmPassword: 'clave-prueba',
    })).rejects.toMatchObject({ statusCode: 409, message: 'Ese usuario ya existe.' });

    const updated = await service.update(actor, '2', {
      name: 'Ana',
      lastName: 'Uno',
      branchId: '1',
      roleId: '3',
      password: 'clave-nueva',
      confirmPassword: 'clave-nueva',
    });
    expect(JSON.stringify(updated)).not.toContain('passwordHash');
    const updatedHash = (await repo.get('2', '1'))?.passwordHash;
    expect(updatedHash).not.toBe(previousHash);
    await expect(new ScryptPasswordHasher().verify('clave-nueva', updatedHash ?? '')).resolves.toBe(true);
  });

  it('expone los casos HTTP de autenticación, permisos y CRUD completo', async () => {
    const hasher = new ScryptPasswordHasher();
    const adminHash = await hasher.hash('clave-prueba');
    const cajeroHash = await hasher.hash('clave-prueba');
    const warehouseHash = await hasher.hash('clave-prueba');
    const auth = new AuthService(
      new MemoryUserRepository([
        { id: '1', username: 'admin', fullName: 'Administrador', role: ROLES.ADMINISTRADOR, branchId: '1', branchName: 'Tienda principal', permissions: ['users:manage'], status: 'ACTIVO', roleStatus: 'ACTIVO', passwordHash: adminHash },
        { id: '4', username: 'cajero', fullName: 'Cajero', role: ROLES.CAJERO, branchId: '1', branchName: 'Tienda principal', permissions: [], status: 'ACTIVO', roleStatus: 'ACTIVO', passwordHash: cajeroHash },
        { id: '5', username: 'almacenero', fullName: 'Almacenero', role: ROLES.ALMACENERO, branchId: '1', branchName: 'Tienda principal', permissions: [], status: 'ACTIVO', roleStatus: 'ACTIVO', passwordHash: warehouseHash },
      ]),
      hasher,
      new HmacTokenService('secreto-http-users-con-al-menos-32-caracteres', 3600),
      new MemorySessionActivityStore(),
    );
    const { service } = setup();
    const app = createApp(new MemoryCatalogRepository(), auth, undefined, service);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const get = (url: string, token?: string) => fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const send = (method: string, url: string, body: unknown, token?: string) => fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });

      expect((await get(`${base}/api/admin/users`)).status).toBe(401);
      const cajero = await send('POST', `${base}/api/auth/login`, { username: 'cajero', password: 'clave-prueba' });
      const cajeroToken = (await cajero.json() as { token: string }).token;
      expect((await get(`${base}/api/admin/users`, cajeroToken)).status).toBe(403);
      expect((await get(`${base}/api/ruta-que-no-existe`, cajeroToken)).status).toBe(404);
      const warehouse = await send('POST', `${base}/api/auth/login`, { username: 'almacenero', password: 'clave-prueba' });
      const warehouseToken = (await warehouse.json() as { token: string }).token;
      expect((await get(`${base}/api/admin/users`, warehouseToken)).status).toBe(403);

      const adminLogin = await send('POST', `${base}/api/auth/login`, { username: 'admin', password: 'clave-prueba' });
      const token = (await adminLogin.json() as { token: string }).token;
      const nullBody = await send('POST', `${base}/api/admin/users`, null, token);
      expect(nullBody.status).toBe(400);
      expect(await nullBody.json()).toMatchObject({ error: 'Datos de formulario inválidos.' });
      const missingBody = await fetch(`${base}/api/admin/users`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      expect(missingBody.status).toBe(400);
      expect(await missingBody.json()).toMatchObject({ error: 'Datos de formulario inválidos.' });
      const primitiveBody = await send('PUT', `${base}/api/admin/users/2`, 'datos inválidos', token);
      expect(primitiveBody.status).toBe(400);
      expect(await primitiveBody.json()).toMatchObject({ error: 'Datos de formulario inválidos.' });
      const options = await get(`${base}/api/admin/users/options`, token);
      expect(options.status).toBe(200);
      const optionData = await options.json() as { branches: { id: string }[]; roles: { id: string }[] };
      expect(optionData.branches).toContainEqual(expect.objectContaining({ id: '1' }));
      expect(optionData.roles).toHaveLength(3);
      const list = await get(`${base}/api/admin/users?q=&status=TODOS`, token);
      expect(list.status).toBe(200);
      expect(Array.isArray(await list.json())).toBe(true);

      const created = await send('POST', `${base}/api/admin/users`, {
        username: 'nuevo',
        name: 'Nuevo',
        lastName: 'Usuario',
        phone: '999999999',
        branchId: '1',
        roleId: '3',
        password: 'clave-prueba',
        confirmPassword: 'clave-prueba',
      }, token);
      expect(created.status).toBe(201);
      const account = await created.json() as { id: string; status: string; createdBy: string };
      expect(account).toMatchObject({ status: 'ACTIVO', createdBy: 'admin' });
      expect(JSON.stringify(account)).not.toContain('passwordHash');
      expect(JSON.stringify(account)).not.toContain('password_hash');

      expect((await send('POST', `${base}/api/admin/users`, {
        username: 'nuevo',
        name: 'Nuevo',
        lastName: 'Usuario',
        branchId: '1',
        roleId: '3',
        password: 'clave-prueba',
        confirmPassword: 'clave-prueba',
      }, token)).status).toBe(409);

      expect((await send('PUT', `${base}/api/admin/users/${account.id}`, {
        name: 'Nuevo',
        lastName: 'Actualizado',
        phone: null,
        branchId: '1',
        roleId: '3',
      }, token)).status).toBe(200);
      const deactivated = await send('PATCH', `${base}/api/admin/users/${account.id}/status`, { status: 'INACTIVO' }, token);
      expect(deactivated.status).toBe(200);
      expect(await deactivated.json()).toMatchObject({ status: 'INACTIVO' });
      const reactivated = await send('PATCH', `${base}/api/admin/users/${account.id}/status`, { status: 'ACTIVO' }, token);
      expect(reactivated.status).toBe(200);
      expect(await reactivated.json()).toMatchObject({ status: 'ACTIVO' });
      const remove = (id: string, authToken?: string) => fetch(`${base}/api/admin/users/${id}`, {
        method: 'DELETE',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      expect((await remove(account.id)).status).toBe(401);
      expect((await remove(account.id, cajeroToken)).status).toBe(403);
      expect((await remove('1', token)).status).toBe(403);
      expect((await remove(account.id, token)).status).toBe(409);
      expect((await send('PATCH', `${base}/api/admin/users/${account.id}/status`, { status: 'INACTIVO' }, token)).status).toBe(200);
      expect((await remove(account.id, token)).status).toBe(200);
      expect((await remove(account.id, token)).status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
