import type { AddressInfo } from 'node:net';
import express, { type Express } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { persistenceMode, usesPrisma } from '../src/config/persistenceMode.js';
import { AuthError, type AuthUser } from '../src/modules/auth/domain/User.js';
import { authErrorHandler, requireRole, requirePermission, requireBranchScope } from '../src/modules/auth/infrastructure/http/authRoutes.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import { createOrganizationRouter, organizationErrorHandler } from '../src/modules/organization/infrastructure/organizationRoutes.js';
import { OrganizationError } from '../src/modules/organization/domain/OrganizationError.js';
import type { OrganizationRepository } from '../src/modules/organization/application/OrganizationService.js';
import { errorHandler, HttpError } from '../src/shared/http/error-handler.js';
import { parsePagination } from '../src/shared/http/routeHelpers.js';
import { createTestAuth, TEST_USER } from './helpers/auth.js';

const servers: Array<ReturnType<Express['listen']>> = [];
async function serve(app: Express) {
  const server = await new Promise<ReturnType<Express['listen']>>((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe('Paginación: contrato anterior', () => {
  it.each([
    ['', '', 1, 10],
    ['-1', '100', 1, 50],
    ['200000', '0', 100000, 10],
    ['NaN', '-1', 1, 1],
    ['2', '25', 2, 25],
    ['1.5', '2.5', 1.5, 2.5],
  ])('page=%s pageSize=%s', (page, pageSize, expectedPage, expectedSize) => {
    expect(parsePagination(key => key === 'page' ? page : pageSize)).toEqual({ page: expectedPage, pageSize: expectedSize });
  });
});

describe('Composición de persistencia', () => {
  it('usa Prisma por defecto y permite memoria', () => {
    vi.stubEnv('PERSISTENCE', undefined);
    expect(persistenceMode()).toBe('prisma');
    expect(usesPrisma()).toBe(true);
    vi.stubEnv('PERSISTENCE', 'memory');
    expect(persistenceMode()).toBe('memory');
    expect(usesPrisma()).toBe(false);
  });
  it('rechaza la configuración inválida y conserva el mensaje de usuarios', () => {
    vi.stubEnv('PERSISTENCE', 'unknown');
    expect(() => persistenceMode()).toThrow('PERSISTENCE inválido: unknown');
    expect(() => persistenceMode('PERSISTENCIA inválida')).toThrow('PERSISTENCIA inválida: unknown');
    expect(usesPrisma()).toBe(false);
  });
});

const actor: AuthUser = {
  id: '1', username: 'demo', fullName: 'Usuario demo', role: 'CAJERO',
  branchId: '1', branchName: 'Principal', permissions: ['catalog:read'],
};

describe('Políticas HTTP', () => {
  it('preserva 401 con cabecera Bearer, 403 de rol y permiso, y alcance por sucursal', async () => {
    const app = express();
    app.use((req, res, next) => {
      if (req.get('x-test-user')) res.locals.user = actor;
      next();
    });
    const ok = (_req: express.Request, res: express.Response) => { res.sendStatus(204); };
    app.get('/role', requireRole('ADMINISTRADOR'), ok);
    app.get('/permission', requirePermission('catalog:write'), ok);
    app.get('/branch/:id', requireBranchScope(req => String(req.params.id)), ok);
    app.use(authErrorHandler);
    app.use(errorHandler);
    const url = await serve(app);
    const anonymous = await fetch(url + '/role');
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('www-authenticate')).toBe('Bearer');
    const headers = { 'x-test-user': '1' };
    for (const path of ['/role', '/permission', '/branch/2']) {
      expect((await fetch(url + path, { headers })).status).toBe(403);
    }
    expect((await fetch(url + '/branch/1', { headers })).status).toBe(204);
  });

  it('conserva 401 para anónimos, 403 para rutas protegidas y 404 para rutas inexistentes', async () => {
    const auth = await createTestAuth();
    const authenticate = vi.spyOn(auth, 'authenticateCurrent');
    const url = await serve(createApp(new MemoryCatalogRepository(), auth));
    expect((await fetch(url + '/api/products')).status).toBe(401);
    const login = await auth.login('vendedor', TEST_USER.password);
    const headers = { Authorization: 'Bearer ' + login.token };
    authenticate.mockClear();
    expect((await fetch(url + '/api/health')).status).toBe(200);
    expect(authenticate).not.toHaveBeenCalled();
    const missing = await fetch(url + '/api/no-existe?dato=solo-prueba', { headers });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Ruta no encontrada.' });
    expect(authenticate).toHaveBeenCalledTimes(1);
    expect((await fetch(url + '/api/admin/branches', { headers })).status).toBe(403);
    expect((await fetch(url + '/api/stock-receipts', { headers })).status).toBe(403);
    expect((await fetch(url + '/api/admin/users', { headers })).status).toBe(403);
  });

  it('conserva la carga diferida y la respuesta 503 de organización en modo memoria', async () => {
    vi.stubEnv('PERSISTENCE', 'memory');
    const auth = await createTestAuth();
    const session = await auth.login(TEST_USER.username, TEST_USER.password);
    const url = await serve(createApp(new MemoryCatalogRepository(), auth));
    const headers = { Authorization: 'Bearer ' + session.token };
    expect((await fetch(url + '/api/admin/overview', { headers })).status).toBe(503);
    const organization = await fetch(url + '/api/workspace/business', { headers });
    expect(organization.status).toBe(503);
    expect(await organization.json()).toEqual({ error: 'La configuración requiere PostgreSQL.' });
    expect((await fetch(url + '/api/categories', { headers })).status).toBe(200);
  });

  it('delega errores ajenos sin convertirlos en errores de autenticación', async () => {
    const app = express();
    app.get('/auth', async () => { throw new AuthError('Sesión inválida', 401); });
    app.get('/http', async () => { throw new HttpError(409, 'Conflicto'); });
    app.get('/unexpected', async () => {
      throw Object.assign(new Error('detalle privado de prueba'), { body: { titular: 'dato sintético' } });
    });
    app.use(authErrorHandler);
    app.use(errorHandler);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const url = await serve(app);
    expect((await fetch(url + '/auth')).status).toBe(401);
    expect(await (await fetch(url + '/http')).json()).toEqual({ error: 'Conflicto' });
    const unexpected = await fetch(url + '/unexpected');
    expect(unexpected.status).toBe(500);
    expect(await unexpected.json()).toEqual({ error: 'Error interno del servidor' });
    const requestId = unexpected.headers.get('X-Request-Id');
    expect(requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(log.mock.calls).toEqual([['Error inesperado en backend', { requestId }]]);
  });

  it('traduce la validación del lector JSON sin registrar el cuerpo de prueba', async () => {
    const app = express();
    app.use(express.json({ limit: '32b' }));
    app.post('/validar', (_req, res) => { res.sendStatus(204); });
    app.use(errorHandler);
    const url = (await serve(app)) + '/validar';
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const request = (body: string, contentType = 'application/json') =>
      fetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body });

    expect((await request('{"dato":"válido"}')).status).toBe(204);
    const malformed = await request('{"dato":');
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: 'El cuerpo de la solicitud no es válido.' });
    const oversized = await request(JSON.stringify({ dato: 'a'.repeat(35) }));
    expect(oversized.status).toBe(413);
    expect(await oversized.json()).toEqual({ error: 'El cuerpo de la solicitud supera el límite.' });
    const otherEncoding = await request('{}', 'application/json; charset=iso-8859-1');
    expect(otherEncoding.status).toBe(415);
    expect(await otherEncoding.json()).toEqual({ error: 'La codificación de la solicitud no es compatible.' });
    expect(log).not.toHaveBeenCalled();
  });
});

describe('Organización: traducción de errores fuera del caso de uso', () => {
  it.each([
    ['invalid', 400], ['forbidden', 403], ['not-found', 404], ['conflict', 409],
  ] as const)('traduce %s a %i', async (kind, status) => {
    const repo = { business: async () => { throw new OrganizationError(kind, 'Mensaje conservado'); } } as unknown as OrganizationRepository;
    const app = express();
    app.use((_req, res, next) => { res.locals.user = actor; next(); });
    app.use(createOrganizationRouter(() => repo));
    app.use(organizationErrorHandler);
    app.use(errorHandler);
    const result = await fetch((await serve(app)) + '/workspace/business');
    expect(result.status).toBe(status);
    expect(await result.json()).toEqual({ error: 'Mensaje conservado' });
  });
});
