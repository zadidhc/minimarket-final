/**
 * Prueba de integración contra PostgreSQL REAL (opcional).
 * Solo se ejecuta si se define RECEIPTS_IT_DATABASE_URL apuntando a una base de PRUEBA con
 * db/init/01-schema.sql, 02-seed.sql, 03-seed-dev.sql y el usuario «almacenero» de scripts-seed-dev.ts.
 * Ejemplo (Docker): docker compose exec -e RECEIPTS_IT_DATABASE_URL="$DATABASE_URL" backend npx vitest run tests/procurement.postgres.test.ts
 * Deja la base como estaba: borra al final las filas que creó (marcadas con la nota PRUEBA-IT).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { ROLES, type AuthUser } from '../src/modules/auth/domain/User.js';
import { StockReceiptService } from '../src/modules/procurement/application/use-cases/StockReceiptService.js';
import { PrismaStockReceiptRepository } from '../src/modules/procurement/infrastructure/persistence/PrismaStockReceiptRepository.js';
import { PrismaTransactionManager } from '../src/shared/infrastructure/prisma/PrismaTransactionManager.js';
import { disconnectPrismaClient, getPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';

const url = process.env.RECEIPTS_IT_DATABASE_URL;
const NOTE = 'PRUEBA-IT';

describe.skipIf(!url)('PostgreSQL: confirmación transaccional de recepciones', () => {
  // Se crean en beforeAll para que el archivo no exija DATABASE_URL cuando la prueba se omite.
  let db: ReturnType<typeof getPrismaClient>;
  let service: StockReceiptService;
  let actor: AuthUser;
  let supplierId = '';
  let productIds: string[] = [];
  const batchCode = 'IT-' + randomUUID();
  let trackedId = '';
  let snapshot: Array<{ product_id: string; quantity: string; cost: string }> = [];

  const stock = async (productId: string) => {
    const [row] = await db.$queryRaw<Array<{ quantity: string; cost: string }>>`
      SELECT quantity_on_hand::text AS quantity, average_unit_cost::text AS cost FROM inventories
      WHERE branch_id = ${actor.branchId}::bigint AND product_id = ${productId}::bigint`;
    return row ?? { quantity: '0.000', cost: '0.0000' };
  };

  beforeAll(async () => {
    db = getPrismaClient(url);
    service = new StockReceiptService(new PrismaStockReceiptRepository(db), new PrismaTransactionManager(db));
    const [user] = await db.$queryRaw<Array<{ id: string; branch_id: string }>>`
      SELECT id::text, branch_id::text FROM users WHERE username = 'almacenero'`;
    if (!user) throw new Error('Falta el usuario almacenero (ejecuta scripts-seed-dev.ts).');
    actor = { id: user.id, branchId: user.branch_id, username: 'almacenero', fullName: 'Almacenero', role: ROLES.ALMACENERO, branchName: '', permissions: ['procurement:manage'] };
    supplierId = (await db.$queryRaw<Array<{ id: string }>>`SELECT id::text FROM suppliers ORDER BY id LIMIT 1`)[0]!.id;
    productIds = (await db.$queryRaw<Array<{ id: string }>>`
      SELECT id::text FROM products WHERE tracks_expiration = FALSE AND status = 'ACTIVO' ORDER BY id LIMIT 2`).map((r) => r.id);
    if (productIds.length < 2) throw new Error('Se necesitan dos productos activos sin control de vencimiento.');
    trackedId = (await db.$queryRaw<Array<{id:string}>>`SELECT id::text FROM products WHERE tracks_expiration = TRUE AND status = 'ACTIVO' ORDER BY id LIMIT 1`)[0]?.id ?? '';
    if (!trackedId) throw new Error('Se necesita un producto activo con control de vencimiento.');
    snapshot = await db.$queryRaw`SELECT product_id::text, quantity_on_hand::text AS quantity, average_unit_cost::text AS cost
      FROM inventories WHERE branch_id = ${actor.branchId}::bigint`;
  });

  afterAll(async () => {
    if (!actor) return;
    // Limpieza de lo creado por la prueba y restauración del inventario previo.
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM inventory_movements WHERE stock_receipt_item_id IN (
        SELECT i.id FROM stock_receipt_items i JOIN stock_receipts r ON r.id = i.stock_receipt_id WHERE r.notes = ${NOTE})`;
      await tx.$executeRaw`DELETE FROM stock_receipt_items WHERE stock_receipt_id IN (SELECT id FROM stock_receipts WHERE notes = ${NOTE})`;
      await tx.$executeRaw`DELETE FROM stock_receipts WHERE notes = ${NOTE}`;
      await tx.$executeRaw`DELETE FROM batches b USING inventories i WHERE b.inventory_id=i.id AND i.branch_id=${actor.branchId}::bigint AND i.product_id=${trackedId}::bigint AND b.batch_code=${batchCode}`;
      for (const id of [...productIds, trackedId]) {
        const before = snapshot.find((s) => s.product_id === id);
        if (before) await tx.$executeRaw`UPDATE inventories SET quantity_on_hand = ${before.quantity}::numeric, average_unit_cost = ${before.cost}::numeric WHERE branch_id = ${actor.branchId}::bigint AND product_id = ${id}::bigint`;
        else await tx.$executeRaw`DELETE FROM inventories WHERE branch_id = ${actor.branchId}::bigint AND product_id = ${id}::bigint AND NOT EXISTS (SELECT 1 FROM inventory_movements m WHERE m.inventory_id = inventories.id)`;
      }
    });
    await disconnectPrismaClient();
  });

  it('confirma: incrementa el stock, registra ENTRADA y recalcula el costo promedio en PostgreSQL', async () => {
    const [p1] = productIds as [string, string];
    const before = await stock(p1);
    const created = await service.create(actor, { supplierId, documentType: 'FACTURA', documentNumber: 'F001-IT1', notes: NOTE, items: [{ productId: p1, quantity: 12, unitCost: 3.25 }] });
    expect(created.status).toBe('PENDIENTE');
    expect(await stock(p1)).toEqual(before); // PENDIENTE no mueve stock

    const confirmed = await service.confirm(actor, created.id);
    expect(confirmed.status).toBe('RECIBIDA');
    const after = await stock(p1);
    expect(Number(after.quantity)).toBeCloseTo(Number(before.quantity) + 12, 3);
    const [movement] = await db.$queryRaw<Array<{ movement_type: string; quantity: string; unit_cost: string }>>`
      SELECT m.movement_type, m.quantity::text, m.unit_cost::text FROM inventory_movements m
      JOIN stock_receipt_items i ON i.id = m.stock_receipt_item_id WHERE i.stock_receipt_id = ${created.id}::bigint`;
    expect(movement).toEqual({ movement_type: 'ENTRADA', quantity: '12.000', unit_cost: '3.2500' });
    // El detalle muestra el movimiento con stock resultante y costo promedio reconstruidos del historial.
    expect(confirmed.movements?.[0]).toMatchObject({ stockAfter: after.quantity, costAfter: after.cost });
  });

  it('edita una recepción PENDIENTE (reemplaza líneas) y proyecta el impacto', async () => {
    const [p1, p2] = productIds as [string, string];
    const created = await service.create(actor, { supplierId, documentType: 'GUIA_REMISION', documentNumber: 'T001-IT2', notes: NOTE, items: [{ productId: p1, quantity: 1, unitCost: 1 }] });
    const edited = await service.update(actor, created.id, { supplierId, documentType: 'FACTURA', documentNumber: 'F001-IT2', notes: NOTE, items: [{ productId: p1, quantity: 3, unitCost: 2 }, { productId: p2, quantity: 4, unitCost: 5 }] });
    expect(edited.documentNumber).toBe('F001-IT2');
    expect(edited.items.map((i) => [i.quantity, i.unitCost])).toEqual([['3.000', '2.0000'], ['4.000', '5.0000']]);
    expect(edited.items.every((i) => i.impact)).toBe(true);
    expect(edited.total).toBe('26.00');
    expect((await service.cancel(actor, created.id)).status).toBe('ANULADA');
    await expect(service.update(actor, created.id, { supplierId, items: [{ productId: p1, quantity: 1, unitCost: 1 }] })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('revierte TODO si una línea falla (no quedan actualizaciones parciales)', async () => {
    const [p1, p2] = productIds as [string, string];
    const before1 = await stock(p1);
    const original2 = await stock(p2);
    // Se deja el 2.º producto casi en el máximo de numeric(7,3): su línea fallará al confirmar.
    await db.$executeRaw`INSERT INTO inventories (branch_id, product_id, quantity_on_hand) VALUES (${actor.branchId}::bigint, ${p2}::bigint, 9999.000)
      ON CONFLICT (branch_id, product_id) DO UPDATE SET quantity_on_hand = 9999.000`;
    const created = await service.create(actor, { supplierId, documentType: null, documentNumber: null, notes: NOTE, items: [{ productId: p1, quantity: 5, unitCost: 1 }, { productId: p2, quantity: 5, unitCost: 1 }] });
    await expect(service.confirm(actor, created.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(await stock(p1)).toEqual(before1); // la 1.ª línea NO quedó aplicada
    expect((await stock(p2)).quantity).toBe('9999.000');
    expect((await service.get(actor, created.id)).status).toBe('PENDIENTE');
    const [moves] = await db.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*)::int AS n FROM inventory_movements m
      JOIN stock_receipt_items i ON i.id = m.stock_receipt_item_id WHERE i.stock_receipt_id = ${created.id}::bigint`;
    expect(moves?.n).toBe(0);
    await db.$executeRaw`UPDATE inventories SET quantity_on_hand = ${original2.quantity}::numeric WHERE branch_id = ${actor.branchId}::bigint AND product_id = ${p2}::bigint`;
    expect((await service.cancel(actor, created.id)).status).toBe('ANULADA');
  });

  it('confirma lote y stock general juntos, reutiliza lote y vincula movimientos en PostgreSQL', async () => {
    const before = await stock(trackedId);
    const item = { productId: trackedId, quantity: 2, unitCost: 1.25, batchCode, expirationDate:'2099-12-31' };
    const body = { supplierId, notes:NOTE, items:[item] };
    const draft = await service.create(actor,body);
    expect(draft.items[0]).toMatchObject({batchCode,expirationDate:'2099-12-31'});
    expect(await stock(trackedId)).toEqual(before);
    const readBatch = async () => (await db.$queryRaw<Array<{id:string;quantity:string}>>`
      SELECT b.id::text, b.quantity_available::text AS quantity FROM batches b JOIN inventories i ON i.id=b.inventory_id
      WHERE i.branch_id=${actor.branchId}::bigint AND i.product_id=${trackedId}::bigint AND b.batch_code=${batchCode}`)[0]!;
    const batch = await readBatch();
    expect(batch.quantity).toBe('0.000');
    await service.confirm(actor,draft.id);
    expect((await readBatch()).quantity).toBe('2.000');
    expect(Number((await stock(trackedId)).quantity)).toBeCloseTo(Number(before.quantity)+2,3);
    const [move] = await db.$queryRaw<Array<{batch_id:string;quantity:string}>>`
      SELECT m.batch_id::text,m.quantity::text FROM inventory_movements m JOIN stock_receipt_items i ON i.id=m.stock_receipt_item_id WHERE i.stock_receipt_id=${draft.id}::bigint`;
    expect(move).toEqual({batch_id:batch.id,quantity:'2.000'});
    const second = await service.create(actor,body);
    await service.confirm(actor,second.id);
    expect(await readBatch()).toEqual({id:batch.id,quantity:'4.000'});
    expect(Number((await stock(trackedId)).quantity)).toBeCloseTo(Number(before.quantity)+4,3);
    await expect(service.confirm(actor,second.id)).rejects.toMatchObject({statusCode:409});
    expect((await readBatch()).quantity).toBe('4.000');
  });

  it('dos confirmaciones simultáneas: solo una aplica el stock (bloqueo FOR UPDATE)', async () => {
    const [p1] = productIds as [string, string];
    const created = await service.create(actor, { supplierId, documentType: null, documentNumber: null, notes: NOTE, items: [{ productId: p1, quantity: 2, unitCost: 4 }] });
    const before = await stock(p1);
    const results = await Promise.allSettled([service.confirm(actor, created.id), service.confirm(actor, created.id)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(Number((await stock(p1)).quantity)).toBeCloseTo(Number(before.quantity) + 2, 3);
  });
});
