import {Prisma, type PrismaClient} from '../../../generated/prisma/client.js';
import type {Scope, TransferDetail, TransferHead, TransferOptions, TransferPort} from '../application/TransferService.js';
import {TransferError, transitions, type TransferDraft, type TransferAction} from '../domain/Transfer.js';

type DB = Prisma.TransactionClient;
type Branch = {id: string; status: string};
type Item = {id: string; productId: string; batchId: string | null; quantity: string; code: string | null; expiration: string | null; unitCost: string | null};
const maxQuantity = '9999.999';
const sameBusiness = (scope: Scope) => Prisma.sql`
  o.business_id = d.business_id AND own.business_id = o.business_id
  AND (${scope.admin} OR own.id IN (o.id, d.id))`;
const heads = (scope: Scope) => Prisma.sql`
  SELECT t.id::text, t.origin_branch_id::text AS "originBranchId", o.name AS "originName",
    t.destination_branch_id::text AS "destinationBranchId", d.name AS "destinationName",
    t.reason, t.notes, t.status, u.name || ' ' || u.last_name AS "userName",
    to_json(t.occurred_at)#>>'{}' AS "occurredAt"
  FROM stock_transfers t JOIN users u ON u.id=t.user_id
  JOIN branches o ON o.id=t.origin_branch_id JOIN branches d ON d.id=t.destination_branch_id
  JOIN branches own ON own.id=${scope.branchId}::bigint
  WHERE ${sameBusiness(scope)}`;

export class PrismaTransfers implements TransferPort {
  constructor(private readonly db: PrismaClient) {}
  list(scope: Scope, before: string | null) {
    return this.db.$queryRaw<TransferHead[]>`${heads(scope)} AND
      (${before}::bigint IS NULL OR t.id < ${before}::bigint) ORDER BY t.id DESC LIMIT 51`;
  }
  private async head(db: DB, scope: Scope, id: string, lock = false) {
    const [head] = await db.$queryRaw<TransferHead[]>`${heads(scope)} AND t.id=${id}::bigint
      ${lock ? Prisma.sql`FOR UPDATE OF t` : Prisma.empty}`;
    if (!head) throw new TransferError('TRANSFER_NOT_FOUND', 404);
    return head;
  }
  async detail(scope: Scope, id: string, db: DB = this.db) {
    // Leer cabecera, alcance y líneas en el mismo snapshot. Un borrador puede cambiar
    // sus sucursales y reemplazar todas sus líneas entre dos consultas READ COMMITTED.
    const [result] = await db.$queryRaw<TransferDetail[]>`
      SELECT h.*, COALESCE(details.items, '[]'::jsonb) AS items
      FROM (${heads(scope)} AND t.id=${id}::bigint) h
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
          'id',i.id::text,'productId',p.id::text,'productCode',p.code,'productName',p.name,
          'quantity',i.quantity::text,'batchId',b.id::text,'batchCode',b.batch_code,
          'expirationDate',to_char(b.expiration_date,'YYYY-MM-DD')) ORDER BY i.id) AS items
        FROM stock_transfer_items i JOIN products p ON p.id=i.product_id
        LEFT JOIN batches b ON b.id=i.batch_id WHERE i.stock_transfer_id=h.id::bigint
      ) details ON true`;
    if (!result) throw new TransferError('TRANSFER_NOT_FOUND', 404);
    return result;
  }
  async options(scope: Scope, origin?: string): Promise<TransferOptions> {
    const branches = await this.db.$queryRaw<TransferOptions['branches']>`
      SELECT b.id::text, b.name FROM branches b JOIN branches own ON own.id=${scope.branchId}::bigint AND own.business_id=b.business_id
      WHERE b.status='ACTIVA' ORDER BY b.name, b.id`;
    const selected = origin ?? scope.branchId;
    if (!branches.some(b => b.id === selected)) {
      if (origin) throw new TransferError('TRANSFER_BRANCH_UNAVAILABLE', 422);
      return {branches, products: [], batches: []};
    }
    const [products, batches] = await Promise.all([
      this.db.$queryRaw<TransferOptions['products']>`
        SELECT p.id::text,p.name,p.code,p.tracks_expiration AS "tracksExpiration", p.unit_of_measure AS "unitOfMeasure", i.quantity_on_hand::text AS stock
        FROM inventories i JOIN products p ON p.id=i.product_id WHERE i.branch_id=${selected}::bigint
        AND i.quantity_on_hand>0 AND p.status='ACTIVO' ORDER BY p.name,p.id`,
      this.db.$queryRaw<TransferOptions['batches']>`
        SELECT b.id::text,p.id::text AS "productId",b.batch_code AS code,to_char(b.expiration_date,'YYYY-MM-DD') AS "expirationDate",
          b.quantity_available::text AS stock FROM batches b JOIN inventories i ON i.id=b.inventory_id JOIN products p ON p.id=i.product_id
        WHERE i.branch_id=${selected}::bigint AND i.quantity_on_hand>0 AND b.quantity_available>0 AND p.status='ACTIVO'
        ORDER BY b.expiration_date,b.id`,
    ]);
    return {branches, products, batches};
  }
  private permission(scope: Scope, branchId: string) {
    if (!scope.admin && scope.branchId !== branchId) throw new TransferError('TRANSFER_FORBIDDEN_BRANCH', 403);
  }
  private async branches(db: DB, scope: Scope, origin: string, destination: string, active: 'both' | 'destination') {
    const rows = await db.$queryRaw<Branch[]>`
      SELECT b.id::text,b.status FROM branches b JOIN branches own ON own.id=${scope.branchId}::bigint AND own.business_id=b.business_id
      WHERE b.id IN (${origin}::bigint,${destination}::bigint) ORDER BY b.id FOR SHARE OF b`;
    if (rows.length !== 2 || rows.some(b => b.status !== 'ACTIVA' && (active === 'both' || b.id === destination))) {
      throw new TransferError('TRANSFER_BRANCH_UNAVAILABLE');
    }
  }
  save(scope: Scope, actor: string, draft: TransferDraft, id?: string) {
    return this.db.$transaction(async db => {
      if (id) {
        const previous = await this.head(db, scope, id, true);
        this.permission(scope, previous.originBranchId);
        if (previous.status !== 'PENDIENTE') throw new TransferError('TRANSFER_STATE_CONFLICT', 409);
      }
      await this.branches(db, scope, draft.originBranchId, draft.destinationBranchId, 'both');
      const keys = draft.items.map(x => x.productId);
      const products = await db.$queryRaw<{id: string; tracks: boolean; unit: string}[]>`
        SELECT p.id::text,p.tracks_expiration AS tracks,p.unit_of_measure AS unit FROM products p
        JOIN inventories i ON i.product_id=p.id WHERE p.status='ACTIVO' AND i.branch_id=${draft.originBranchId}::bigint
        AND p.id=ANY(${keys}::text[]::bigint[]) ORDER BY p.id FOR SHARE OF p`;
      for (const item of draft.items) {
        const product = products.find(x => x.id === item.productId);
        if (!product) throw new TransferError('TRANSFER_PRODUCT_UNAVAILABLE');
        if (product.unit === 'NIU' && !Number.isInteger(Number(item.quantity))) throw new TransferError('TRANSFER_INVALID_QUANTITY');
        if (product.tracks !== Boolean(item.batchId)) throw new TransferError('TRANSFER_BATCH_INVALID');
        if (item.batchId) {
          const [batch] = await db.$queryRaw<{id: bigint}[]>`SELECT b.id FROM batches b JOIN inventories i ON i.id=b.inventory_id
            WHERE b.id=${item.batchId}::bigint AND i.branch_id=${draft.originBranchId}::bigint AND i.product_id=${item.productId}::bigint`;
          if (!batch) throw new TransferError('TRANSFER_BATCH_INVALID');
        }
      }
      let transfer = id;
      if (transfer) {
        await db.$executeRaw`DELETE FROM stock_transfer_items WHERE stock_transfer_id=${transfer}::bigint`;
        await db.$executeRaw`UPDATE stock_transfers SET origin_branch_id=${draft.originBranchId}::bigint,
          destination_branch_id=${draft.destinationBranchId}::bigint, reason=${draft.reason}, notes=${draft.notes} WHERE id=${transfer}::bigint`;
      } else {
        const [row] = await db.$queryRaw<{id: string}[]>`
          INSERT INTO stock_transfers(origin_branch_id,destination_branch_id,user_id,reason,notes)
          VALUES(${draft.originBranchId}::bigint,${draft.destinationBranchId}::bigint,${actor}::bigint,${draft.reason},${draft.notes})
          RETURNING id::text`;
        transfer = row!.id;
      }
      for (const item of draft.items) {
        await db.$executeRaw`INSERT INTO stock_transfer_items(stock_transfer_id,product_id,batch_id,quantity)
          VALUES(${transfer}::bigint,${item.productId}::bigint,${item.batchId}::bigint,${item.quantity}::numeric)`;
      }
      return this.detail(scope, transfer, db);
    });
  }
  action(scope: Scope, actor: string, id: string, action: TransferAction) {
    return this.db.$transaction(async db => {
      const head = await this.head(db, scope, id, true);
      const branch = action === 'receive' ? head.destinationBranchId : head.originBranchId;
      this.permission(scope, branch);
      const rule = transitions[action];
      if (head.status !== rule.from) throw new TransferError('TRANSFER_STATE_CONFLICT', 409);
      if (action !== 'cancel') {
        await this.branches(db, scope, head.originBranchId, head.destinationBranchId, action === 'receive' ? 'destination' : 'both');
        const items = await db.$queryRaw<Item[]>`
          SELECT i.id::text,i.product_id::text AS "productId",i.batch_id::text AS "batchId",i.quantity::text,
            b.batch_code AS code,to_char(b.expiration_date,'YYYY-MM-DD') AS expiration,
            m.unit_cost::text AS "unitCost" FROM stock_transfer_items i LEFT JOIN batches b ON b.id=i.batch_id
          LEFT JOIN LATERAL (SELECT unit_cost FROM inventory_movements WHERE stock_transfer_item_id=i.id
            AND movement_type='SALIDA' ORDER BY id LIMIT 1) m ON true
          WHERE i.stock_transfer_id=${id}::bigint ORDER BY i.product_id,i.batch_id NULLS FIRST,i.id`;
        if (!items.length) throw new TransferError('TRANSFER_INVALID_FORM');
        // All workflows lock inventory in product order. Left sides charge on dispatch only.
        const groups = new Map<string, Item[]>();
        for (const item of items) {
          const ordered = groups.get(item.productId) ?? [];
          ordered.push(item);
          groups.set(item.productId, ordered);
        }
        for (const [product, group] of groups) {
          if (action === 'dispatch') await this.dispatch(db, actor, branch, product, group);
          else await this.receive(db, actor, branch, product, group);
        }
      }
      await db.$executeRaw`UPDATE stock_transfers SET status=${rule.to} WHERE id=${id}::bigint`;
      return this.detail(scope, id, db);
    });
  }
  private movement(db: DB, actor: string, inventory: string, batch: string | null, item: Item, type: 'ENTRADA' | 'SALIDA', cost: string) {
    return db.$executeRaw`INSERT INTO inventory_movements(inventory_id,batch_id,user_id,movement_type,quantity,reason,stock_transfer_item_id,unit_cost)
      VALUES(${inventory}::bigint,${batch}::bigint,${actor}::bigint,${type},${item.quantity}::numeric,'TRANSFERENCIA',${item.id}::bigint,${cost}::numeric)`;
  }
  private async dispatch(db: DB, actor: string, branch: string, product: string, lines: Item[]) {
    const amounts = lines.map(i => i.quantity);
    const [inventory] = await db.$queryRaw<{id: string; cost: string}[]>`
      WITH sum_qty AS (SELECT SUM(x::numeric) AS qty FROM unnest(${amounts}::text[]) x)
      UPDATE inventories i SET quantity_on_hand=i.quantity_on_hand-s.qty FROM sum_qty s
      WHERE i.branch_id=${branch}::bigint AND i.product_id=${product}::bigint AND i.quantity_on_hand >= s.qty
      RETURNING i.id::text,i.average_unit_cost::text AS cost`;
    if (!inventory) throw new TransferError('TRANSFER_INSUFFICIENT_STOCK', 409);
    for (const item of lines) {
      if (item.batchId && await db.$executeRaw`UPDATE batches SET quantity_available=quantity_available-${item.quantity}::numeric
        WHERE id=${item.batchId}::bigint AND inventory_id=${inventory.id}::bigint AND quantity_available >= ${item.quantity}::numeric` !== 1) {
        throw new TransferError('TRANSFER_INSUFFICIENT_BATCH', 409);
      }
      await this.movement(db, actor, inventory.id, item.batchId, item, 'SALIDA', inventory.cost);
    }
  }
  private async receive(db: DB, actor: string, branch: string, product: string, lines: Item[]) {
    const amounts = lines.map(i => i.quantity);
    const costs = lines.map(i => {
      if (i.unitCost === null) throw new TransferError('TRANSFER_MISSING_DISPATCH', 409);
      return i.unitCost;
    });
    await db.$executeRaw`INSERT INTO inventories(branch_id,product_id) VALUES(${branch}::bigint,${product}::bigint)
      ON CONFLICT(branch_id,product_id) DO NOTHING`;
    const [inventory] = await db.$queryRaw<{id: string}[]>`
      WITH sums AS (SELECT SUM(q::numeric) AS qty, SUM(q::numeric*c::numeric) AS value FROM unnest(${amounts}::text[],${costs}::text[]) x(q,c))
      UPDATE inventories i SET average_unit_cost=round((i.quantity_on_hand*i.average_unit_cost+s.value)/(i.quantity_on_hand+s.qty),4),
        quantity_on_hand=i.quantity_on_hand+s.qty FROM sums s
      WHERE i.branch_id=${branch}::bigint AND i.product_id=${product}::bigint AND i.quantity_on_hand+s.qty <= ${maxQuantity}::numeric
      RETURNING i.id::text`;
    if (!inventory) throw new TransferError('TRANSFER_DESTINATION_LIMIT', 409);
    for (const item of lines) {
      let batch: string | null = null;
      if (item.batchId) {
        // The DDL identifies the lot by inventory, code AND expiry. Keep that exact identity across branches.
        const [target] = await db.$queryRaw<{id: string}[]>`
          INSERT INTO batches(inventory_id,batch_code,expiration_date,quantity_available)
          VALUES(${inventory.id}::bigint,${item.code},${item.expiration}::date,${item.quantity}::numeric)
          ON CONFLICT(inventory_id,batch_code,expiration_date) DO UPDATE
          SET quantity_available=batches.quantity_available+excluded.quantity_available
          WHERE batches.quantity_available+excluded.quantity_available <= ${maxQuantity}::numeric RETURNING id::text`;
        if (!target) throw new TransferError('TRANSFER_DESTINATION_LIMIT', 409);
        batch = target.id;
      }
      await this.movement(db, actor, inventory.id, batch, item, 'ENTRADA', item.unitCost!);
    }
  }
}
