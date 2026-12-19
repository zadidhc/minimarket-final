import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthError, ROLES } from '../src/modules/auth/domain/User.js';
import { authErrorHandler, requireAuth, requireBranchScope, requirePermission, requireRole } from '../src/modules/auth/infrastructure/http/authRoutes.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import { HmacTokenService } from '../src/modules/auth/infrastructure/security/HmacTokenService.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { createTestAuth, TEST_SECRET, TEST_USER } from './helpers/auth.js';

const user = {
  id: '1',
  username: 'cajero',
  fullName: 'Caja Principal',
  role: 'ADMINISTRADOR',
  branchId: '1',
  branchName: 'Tienda principal',
  permissions: ['catalog:read', 'catalog:write'],
};

describe('ScryptPasswordHasher', () => {
  const hasher = new ScryptPasswordHasher();

  it('verifica la contraseña correcta y rechaza otra', async () => {
    const hash = await hasher.hash('clave-segura-123');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(hash).not.toContain('clave-segura-123');
    expect(await hasher.verify('clave-segura-123', hash)).toBe(true);
    expect(await hasher.verify('otra-clave', hash)).toBe(false);
  });

  it('usa una sal distinta en cada hash y rechaza formatos desconocidos', async () => {
    expect(await hasher.hash('repetida')).not.toBe(await hasher.hash('repetida'));
    expect(await hasher.verify('x', 'texto-plano')).toBe(false);
  });
});

describe('HmacTokenService', () => {
  it('emite tokens verificables y rechaza los alterados', () => {
    const tokens = new HmacTokenService(TEST_SECRET, 60);
    const { token } = tokens.issue(user);
    expect(tokens.verify(token)?.user).toEqual(user);

    const [data = '', signature = ''] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...user, role: 'OTRO', exp: 9_999_999_999 })).toString('base64url');
    expect(tokens.verify(`${forged}.${signature}`)).toBeNull();
    expect(tokens.verify(`${data}.firma-falsa`)).toBeNull();
    expect(new HmacTokenService(`${TEST_SECRET}-distinto`, 60).verify(token)).toBeNull();
  });

  it('rechaza tokens expirados', () => {
    let now = Date.parse('2026-12-11T10:00:00Z');
    const tokens = new HmacTokenService(TEST_SECRET, 60, () => now);
    const { token } = tokens.issue(user);
    now += 61_000;
    expect(tokens.verify(token)).toBeNull();
  });

  it('exige un secreto de al menos 32 caracteres', () => {
    expect(() => new HmacTokenService('corto', 60)).toThrow();
  });
});

describe('AuthService', () => {
  it('inicia sesión sin distinguir mayúsculas en el usuario', async () => {
    const auth = await createTestAuth();
    const session = await auth.login('  CAJERO ', TEST_USER.password);
    expect(session.user).toEqual(user);
    await expect(auth.authenticateCurrent(session.token)).resolves.toEqual(user);
  });

  it('rechaza contraseña incorrecta, usuario inexistente, usuario inactivo y rol inactivo con el mismo mensaje', async () => {
    const auth = await createTestAuth();
    const attempts: Array<[string, string]> = [
      [TEST_USER.username, 'incorrecta'],
      ['nadie', TEST_USER.password],
      ['antiguo', TEST_USER.password],
      ['rolinactivo', TEST_USER.password],
    ];
    for (const [username, password] of attempts) {
      await expect(auth.login(username, password)).rejects.toMatchObject({
        statusCode: 401,
        message: 'Usuario o contraseña incorrectos.',
      });
    }
  });

  it('pide usuario y contraseña cuando faltan', async () => {
    const auth = await createTestAuth();
    await expect(auth.login('', '')).rejects.toMatchObject({ statusCode: 400 });
    await expect(auth.authenticateCurrent(undefined)).rejects.toBeInstanceOf(AuthError);
  });
});

describe('API HTTP de autenticación', () => {
  const servers: Array<{ close: () => void }> = [];

  afterEach(() => {
    while (servers.length > 0) {
      servers.pop()?.close();
    }
  });

  async function startTestServer() {
    const app = createApp(new MemoryCatalogRepository(), await createTestAuth());
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    servers.push(server);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  const post = (url: string, body: unknown, token?: string) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

  it('login, /me, logout y protección de las rutas del catálogo', async () => {
    const baseUrl = await startTestServer();

    expect((await fetch(`${baseUrl}/health`)).status).toBe(200);
    const anonymous = await fetch(`${baseUrl}/api/products`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('www-authenticate')).toBe('Bearer');
    expect((await fetch(`${baseUrl}/api/products`, { headers: { Authorization: 'Bearer abc.def' } })).status).toBe(401);

    const wrong = await post(`${baseUrl}/api/auth/login`, { username: TEST_USER.username, password: 'mala' });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: 'Usuario o contraseña incorrectos.' });
    expect((await post(`${baseUrl}/api/auth/login`, {})).status).toBe(400);

    const login = await post(`${baseUrl}/api/auth/login`, TEST_USER);
    expect(login.status).toBe(200);
    const session = (await login.json()) as { token: string; expiresAt: string; user: typeof user };
    expect(session.user).toEqual(user);
    expect(JSON.stringify(session)).not.toContain('passwordHash');

    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${session.token}` } });
    expect(await me.json()).toEqual({ user });

    const products = await fetch(`${baseUrl}/api/products`, { headers: { Authorization: `Bearer ${session.token}` } });
    expect(products.status).toBe(200);

    expect((await post(`${baseUrl}/api/auth/logout`, {}, session.token)).status).toBe(204);
    expect((await fetch(`${baseUrl}/api/auth/me`, {headers:{Authorization:`Bearer ${session.token}`}})).status).toBe(401);
  });

  it('protege mutaciones de catálogo por rol y aplica alcance por sucursal/permiso', async () => {
    const baseUrl = await startTestServer();
    const cajeroLogin = await post(`${baseUrl}/api/auth/login`, { username: 'vendedor', password: TEST_USER.password });
    expect(cajeroLogin.status).toBe(200);
    const { token: cajeroToken } = (await cajeroLogin.json()) as { token: string };

    // Cajero puede leer productos/categorías, pero recibe 403 al intentar crear producto.
    expect((await fetch(`${baseUrl}/api/products`, { headers: { Authorization: `Bearer ${cajeroToken}` } })).status).toBe(200);
    const forbiddenCreate = await post(
      `${baseUrl}/api/products`,
      {
        categoryId: '1',
        name: 'Intento sin permiso',
        unitOfMeasure: 'NIU',
        salePrice: 5,
        tracksExpiration: false,
        defaultVatAffectation: 'GRAVADO',
      },
      cajeroToken,
    );
    expect(forbiddenCreate.status).toBe(403);

    // Verificar middlewares requireRole, requirePermission y requireBranchScope.
    const authSvc = await createTestAuth();
    const scopedApp = express();
    scopedApp.use(express.json());
    scopedApp.get(
      '/branches/:branchId/stock',
      requireAuth(authSvc),
      requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO),
      requirePermission('inventory:write'),
      requireBranchScope((req) => String(req.params.branchId)),
      (_req, res) => res.json({ ok: true }),
    );
    scopedApp.use(authErrorHandler);

    const server = await new Promise<ReturnType<typeof scopedApp.listen>>((resolve) => {
      const s = scopedApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    servers.push(server);
    const scopedUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const almSession = await authSvc.login('almacenero', TEST_USER.password);
    const scopedCashier = await authSvc.login('vendedor', TEST_USER.password);
    expect(
      (await fetch(`${scopedUrl}/branches/2/stock`, { headers: { Authorization: `Bearer ${almSession.token}` } })).status,
    ).toBe(200);
    expect(
      (await fetch(`${scopedUrl}/branches/1/stock`, { headers: { Authorization: `Bearer ${almSession.token}` } })).status,
    ).toBe(403);
    expect(
      (await fetch(`${scopedUrl}/branches/2/stock`, { headers: { Authorization: `Bearer ${scopedCashier.token}` } })).status,
    ).toBe(403);
  });
});
