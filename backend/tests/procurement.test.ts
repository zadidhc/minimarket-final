import {MemorySessionActivityStore} from '../src/modules/auth/infrastructure/persistence/MemorySessionActivityStore.js';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthService } from '../src/modules/auth/application/use-cases/AuthService.js';
import { ROLES, type AuthUser } from '../src/modules/auth/domain/User.js';
import { MemoryUserRepository } from '../src/modules/auth/infrastructure/persistence/MemoryUserRepository.js';
import { HmacTokenService } from '../src/modules/auth/infrastructure/security/HmacTokenService.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import { StockReceiptService } from '../src/modules/procurement/application/use-cases/StockReceiptService.js';
import {
  ReceiptError,
  applyEntry,
  assertTransition,
  fromScaled,
  lineTotal,
  toScaled,
  validateNewReceipt,
} from '../src/modules/procurement/domain/StockReceipt.js';
import { MemoryStockReceiptRepository } from '../src/modules/procurement/infrastructure/persistence/MemoryStockReceiptRepository.js';
import { MemoryTransactionManager } from '../src/shared/infrastructure/persistence/MemoryTransactionManager.js';

const ALMACENERO: AuthUser = {
  id: '1', username: 'almacenero', fullName: 'Lucía Almacén', role: ROLES.ALMACENERO,
  branchId: '1', branchName: 'Principal', permissions: ['inventory:read', 'procurement:manage'],
};

const newReceipt = (items: Array<{ productId: string; quantity: number; unitCost: number; batchCode?: string; expirationDate?: string }> = [{ productId: '1', quantity: 10, unitCost: 2.5 }]) => ({
  supplierId: '1', documentType: 'FACTURA', documentNumber: 'F001-123', notes: 'Pedido semanal', items,
});

function setup() {
  const repo = new MemoryStockReceiptRepository();
  return { repo, service: new StockReceiptService(repo, new MemoryTransactionManager()) };
}

describe('Dominio: recepción de mercadería', () => {
  it('valida proveedor, líneas, cantidades, costos y productos repetidos', () => {
    expect(validateNewReceipt(newReceipt()).items[0]).toEqual({ productId: '1', quantity: 10, unitCost: 2.5 });
    expect(() => validateNewReceipt({ ...newReceipt(), supplierId: '' })).toThrowError('Selecciona un proveedor.');
    expect(() => validateNewReceipt(newReceipt([]))).toThrowError(/al menos un producto/);
    expect(() => validateNewReceipt(newReceipt([{ productId: '1', quantity: 0, unitCost: 1 }]))).toThrowError(/cantidad/);
    expect(() => validateNewReceipt(newReceipt([{ productId: '1', quantity: 1.2345, unitCost: 1 }]))).toThrowError(/3 decimales/);
    expect(() => validateNewReceipt(newReceipt([{ productId: '1', quantity: 1, unitCost: -1 }]))).toThrowError(/costo unitario/);
    expect(() => validateNewReceipt(newReceipt([{ productId: '1', quantity: 1, unitCost: 1 }, { productId: '1', quantity: 2, unitCost: 1 }]))).toThrowError(/ya está/);
    expect(() => validateNewReceipt({ ...newReceipt(), documentNumber: null })).toThrowError(/número del documento/);
  });

  it('solo permite confirmar o anular recepciones PENDIENTES', () => {
    expect(() => assertTransition('PENDIENTE', 'RECIBIDA')).not.toThrow();
    expect(() => assertTransition('PENDIENTE', 'ANULADA')).not.toThrow();
    expect(() => assertTransition('RECIBIDA', 'RECIBIDA')).toThrowError(ReceiptError);
    expect(() => assertTransition('ANULADA', 'RECIBIDA')).toThrowError(/PENDIENTES/);
    expect(() => assertTransition('RECIBIDA', 'ANULADA')).toThrowError(/anular/);
  });

  it('calcula el costo promedio ponderado con aritmética decimal exacta', () => {
    // 10 u × S/ 2.0000 + 30 u × S/ 3.0000 = S/ 110 / 40 u = S/ 2.7500
    expect(applyEntry({ quantity: '10.000', averageCost: '2.0000' }, 30, 3)).toEqual({ quantity: '40.000', averageCost: '2.7500' });
    // Sin stock previo, el costo promedio es el costo de la entrada.
    expect(applyEntry({ quantity: '0.000', averageCost: '0.0000' }, '12.500', '4.1235')).toEqual({ quantity: '12.500', averageCost: '4.1235' });
    // Redondeo half-up a 4 decimales: (1 × 1.0000 + 2 × 1.0001) / 3 = 1.0000666… → 1.0001
    expect(applyEntry({ quantity: '1.000', averageCost: '1.0000' }, 2, 1.0001).averageCost).toBe('1.0001');
    expect(() => applyEntry({ quantity: '9999.000', averageCost: '1.0000' }, 1, 1)).toThrowError(/máximo/);
    expect(lineTotal('3.000', '1.3333')).toBe('4.00');
    expect(fromScaled(toScaled('0.105', 2), 2)).toBe('0.11');
  });
});

describe('Casos de uso: StockReceiptService', () => {
  it('registra PENDIENTE sin tocar el stock y confirma: suma stock, movimiento y costo promedio', async () => {
    const { repo, service } = setup();
    const created = await service.create(ALMACENERO, newReceipt([{ productId: '1', quantity: 10, unitCost: 2 }, { productId: '2', quantity: 24, unitCost: 0.8 }]));
    expect(created.status).toBe('PENDIENTE');
    expect(created.total).toBe('39.20');
    expect(repo.inventories).toHaveLength(0);
    expect(repo.movements).toHaveLength(0);

    const confirmed = await service.confirm(ALMACENERO, created.id);
    expect(confirmed.status).toBe('RECIBIDA');
    expect(confirmed.confirmedAt).not.toBeNull();
    expect(repo.inventories.map((i) => [i.productId, i.quantity, i.averageCost])).toEqual([
      ['1', '10.000', '2.0000'],
      ['2', '24.000', '0.8000'],
    ]);
    expect(repo.movements).toHaveLength(2);
    expect(repo.movements[0]).toMatchObject({ type: 'ENTRADA', quantity: '10.000', unitCost: '2.0000', reason: 'RECEPCION_MERCADERIA' });

    // Segunda entrada del mismo producto recalcula el costo promedio.
    const second = await service.create(ALMACENERO, newReceipt([{ productId: '1', quantity: 30, unitCost: 3 }]));
    await service.confirm(ALMACENERO, second.id);
    expect(repo.inventories.find((i) => i.productId === '1')).toMatchObject({ quantity: '40.000', averageCost: '2.7500' });
  });

  it('no confirma dos veces ni confirma una recepción anulada', async () => {
    const { repo, service } = setup();
    const a = await service.create(ALMACENERO, newReceipt());
    await service.confirm(ALMACENERO, a.id);
    await expect(service.confirm(ALMACENERO, a.id)).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.cancel(ALMACENERO, a.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.movements).toHaveLength(1);

    const b = await service.create(ALMACENERO, newReceipt());
    expect((await service.cancel(ALMACENERO, b.id)).status).toBe('ANULADA');
    await expect(service.confirm(ALMACENERO, b.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.inventories[0]?.quantity).toBe('10.000');
  });

  it('rechaza ausencia de lote obligatorio, proveedores inexistentes y recepciones de otra sucursal', async () => {
    const { service } = setup();
    await expect(service.create(ALMACENERO, newReceipt([{ productId: '3', quantity: 1, unitCost: 1 }]))).rejects.toThrowError(/requiere lote/);
    await expect(service.create(ALMACENERO, { ...newReceipt(), supplierId: '99' })).rejects.toThrowError(/proveedor/);
    await expect(service.create(ALMACENERO, newReceipt([{ productId: '77', quantity: 1, unitCost: 1 }]))).rejects.toThrowError(/no existe/);
    const own = await service.create(ALMACENERO, newReceipt());
    const otherBranch = { ...ALMACENERO, branchId: '2' };
    await expect(service.get(otherBranch, own.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.confirm(otherBranch, own.id)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('Recepción con lote (RN-11, RN-14, RN-18)', () => {
  it('valida pares de campos y fechas reales, no acepta lotes en productos sin control', async () => {
    const { service } = setup();
    const item = { productId: '3', quantity: 2, unitCost: 1, batchCode: 'L001' };
    expect(() => validateNewReceipt(newReceipt([item]))).toThrowError(/juntos/);
    expect(() => validateNewReceipt(newReceipt([{...item, expirationDate:'2027-02-30'}]))).toThrowError(/inválida/);
    await expect(service.create(ALMACENERO,newReceipt([{...item, productId:'1', expirationDate:'2027-03-01'}]))).rejects.toThrowError(/no utiliza lotes/);
  });
  it('guarda lote con saldo cero, confirma recepción mixta y reutiliza lote sin duplicar', async () => {
    const { repo, service } = setup();
    const item = { productId:'3', quantity:2, unitCost:1, batchCode:'L001', expirationDate:'2027-03-01' };
    const draft = await service.create(ALMACENERO,newReceipt([item,{productId:'1',quantity:3,unitCost:2}]));
    expect(draft.items[0]).toMatchObject({batchCode:'L001',expirationDate:'2027-03-01'});
    expect(repo.batches[0]?.quantity).toBe('0.000');
    expect(repo.movements).toHaveLength(0);
    const confirmed = await service.confirm(ALMACENERO,draft.id);
    expect(confirmed.status).toBe('RECIBIDA');
    expect(repo.batches[0]?.quantity).toBe('2.000');
    expect(repo.movements.find(m=>m.batchId!==null)).toMatchObject({batchId:repo.batches[0]?.id,quantity:'2.000'});
    expect(repo.movements.find(m=>m.batchId===null)).toMatchObject({quantity:'3.000'});
    const second = await service.create(ALMACENERO,newReceipt([item]));
    await service.confirm(ALMACENERO,second.id);
    expect(repo.batches).toHaveLength(1);
    expect(repo.batches[0]?.quantity).toBe('4.000');
    expect(repo.inventories.find(i=>i.productId==='3')?.quantity).toBe('4.000');
    const cancelled = await service.create(ALMACENERO,newReceipt([{...item,batchCode:'L002'}]));
    await service.cancel(ALMACENERO,cancelled.id);
    expect(repo.batches.find(b=>b.batchCode==='L002')?.quantity).toBe('0.000');
  });
});

describe('API HTTP de recepciones', () => {
  const servers: Array<{ close: () => void }> = [];
  afterEach(() => { while (servers.length) servers.pop()?.close(); });

  async function start() {
    const hasher = new ScryptPasswordHasher();
    const passwordHash = await hasher.hash('clave-segura-123');
    const base = { branchId: '1', branchName: 'Principal', status: 'ACTIVO', roleStatus: 'ACTIVO', passwordHash };
    const users = new MemoryUserRepository([
      { ...base, id: '1', username: 'almacenero', fullName: 'Lucía Almacén', role: ROLES.ALMACENERO, permissions: ['procurement:manage'] },
      { ...base, id: '2', username: 'cajero', fullName: 'Diego Caja', role: ROLES.CAJERO, permissions: ['sales:manage'] },
      { ...base, id: '3', username: 'sinpermiso', fullName: 'Sin Permiso', role: ROLES.ALMACENERO, permissions: ['inventory:read'] },
    ]);
    const auth = new AuthService(users, hasher, new HmacTokenService('secreto-de-pruebas-con-al-menos-32-caracteres', 3600), new MemorySessionActivityStore());
    const repo = new MemoryStockReceiptRepository();
    const app = createApp(new MemoryCatalogRepository(), auth, new StockReceiptService(repo, new MemoryTransactionManager()));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    servers.push(server);
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const login = async (username: string) => {
      const r = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'clave-segura-123' }) });
      return { Authorization: 'Bearer ' + ((await r.json()) as { token: string }).token, 'Content-Type': 'application/json' };
    };
    return { url, login, repo };
  }

  it('flujo completo: listado, nueva recepción, detalle, confirmación y permisos', async () => {
    const { url, login, repo } = await start();
    expect((await fetch(`${url}/api/stock-receipts`)).status).toBe(401);
    expect((await fetch(`${url}/api/stock-receipts`, { headers: await login('cajero') })).status).toBe(403);
    expect((await fetch(`${url}/api/stock-receipts`, { headers: await login('sinpermiso') })).status).toBe(403);

    const headers = await login('almacenero');
    const options = (await (await fetch(`${url}/api/stock-receipts/options`, { headers })).json()) as { suppliers: unknown[]; products: unknown[] };
    expect(options.suppliers).toHaveLength(1);
    expect(options.products).toHaveLength(3);

    const bad = await fetch(`${url}/api/stock-receipts`, { method: 'POST', headers, body: JSON.stringify({ supplierId: '1', items: [] }) });
    expect(bad.status).toBe(400);

    const created = await fetch(`${url}/api/stock-receipts`, { method: 'POST', headers, body: JSON.stringify(newReceipt()) });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };

    const list = (await (await fetch(`${url}/api/stock-receipts?status=PENDIENTE`, { headers })).json()) as { total: number };
    expect(list.total).toBe(1);
    const detail = (await (await fetch(`${url}/api/stock-receipts/${id}`, { headers })).json()) as { items: unknown[] };
    expect(detail.items).toHaveLength(1);

    const confirmed = await fetch(`${url}/api/stock-receipts/${id}/confirm`, { method: 'POST', headers });
    expect(confirmed.status).toBe(200);
    expect(((await confirmed.json()) as { status: string }).status).toBe('RECIBIDA');
    expect(repo.inventories[0]).toMatchObject({ quantity: '10.000', averageCost: '2.5000' });
    expect((await fetch(`${url}/api/stock-receipts/${id}/confirm`, { method: 'POST', headers })).status).toBe(409);
    expect((await fetch(`${url}/api/stock-receipts/abc`, { headers })).status).toBe(404);
  });
});

describe('Dominio: reconstrucción del historial', () => {
  it('reproduce stock y costo promedio a partir de los movimientos', async () => {
    const { replayMovements, assertEditable } = await import('../src/modules/procurement/domain/StockReceipt.js');
    const steps = replayMovements([
      { movementType: 'ENTRADA', quantity: '24.000', unitCost: '6.5000' },
      { movementType: 'SALIDA', quantity: '4.000', unitCost: '6.5000' },
      { movementType: 'ENTRADA', quantity: '12.000', unitCost: '7.1000' },
    ]);
    expect(steps.map((s) => [s.before.quantity, s.after.quantity, s.after.averageCost])).toEqual([
      ['0.000', '24.000', '6.5000'],
      ['24.000', '20.000', '6.5000'],
      ['20.000', '32.000', '6.7250'],
    ]);
    expect(() => assertEditable('RECIBIDA')).toThrowError(/solo lectura/);
  });
});

describe('Casos de uso: edición, proyección y movimientos (Paso 2 y detalle)', () => {
  it('proyecta stock y costo en PENDIENTE, permite editar y muestra movimientos al confirmar', async () => {
    const { service } = setup();
    const first = await service.create(ALMACENERO, newReceipt([{ productId: '1', quantity: 24, unitCost: 6.5 }]));
    await service.confirm(ALMACENERO, first.id);

    const draft = await service.create(ALMACENERO, newReceipt([{ productId: '1', quantity: 5, unitCost: 7 }]));
    expect(draft.items[0]?.impact).toEqual({ stockBefore: '24.000', costBefore: '6.5000', stockAfter: '29.000', costAfter: '6.5862' });

    const edited = await service.update(ALMACENERO, draft.id, newReceipt([{ productId: '1', quantity: 12, unitCost: 7.1 }, { productId: '2', quantity: 6, unitCost: 1.2 }]));
    expect(edited.status).toBe('PENDIENTE');
    expect(edited.items).toHaveLength(2);
    expect(edited.items[0]?.impact).toMatchObject({ stockAfter: '36.000', costAfter: '6.7000' });

    const done = await service.confirm(ALMACENERO, draft.id);
    expect(done.movements?.map((m) => [m.productCode, m.stockBefore, m.stockAfter, m.costAfter])).toEqual([
      ['ABA-001', '24.000', '36.000', '6.7000'],
      ['BEB-001', '0.000', '6.000', '1.2000'],
    ]);
    await expect(service.update(ALMACENERO, draft.id, newReceipt())).rejects.toMatchObject({ statusCode: 409 });
  });

  it('busca por el código visible ENT-AAAA-NNNN', async () => {
    const { service } = setup();
    const r = await service.create(ALMACENERO, newReceipt());
    const found = await service.list(ALMACENERO, { status: '', q: `ENT-2026-${r.id.padStart(4, '0')}`, page: 1, pageSize: 10 });
    expect(found.items.map((i) => i.id)).toEqual([r.id]);
  });
});
