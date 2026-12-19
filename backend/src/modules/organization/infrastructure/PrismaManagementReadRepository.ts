import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import type { InventoryFilters, InventoryPage, ManagementReadPort } from '../application/ManagementReadPort.js';
import { HttpError } from '../../../shared/http/error-handler.js';

type Row = Record<string, unknown>;
export class PrismaManagementReadRepository implements ManagementReadPort {
  constructor(private readonly db: PrismaClient) {}

  private async business(branchId: string): Promise<string> {
    if (!/^\d+$/.test(branchId)) throw new HttpError(403, 'Sucursal no autorizada.');
    const rows = await this.db.$queryRaw<{id:string}[]>`SELECT business_id::text AS id FROM branches WHERE id=${branchId}::bigint`;
    if (!rows[0]) throw new HttpError(403, 'Sucursal no autorizada.');
    return rows[0].id;
  }

  async overview(actorBranchId: string, branchId?: string): Promise<Row> {
    const businessId = await this.business(actorBranchId);
    const branches = await this.db.$queryRaw<Row[]>`
      SELECT b.id::text, b.code, b.name, b.address, b.phone, b.status,
        b.establishment_code, b.tax_configuration, b.ubigeo_code,
        d.name AS district
      FROM branches b LEFT JOIN districts d ON d.code=b.ubigeo_code
      WHERE b.business_id=${businessId}::bigint ORDER BY b.code`;
    if (branchId && !branches.some(b=>b.id===branchId)) throw new HttpError(403,'Sucursal no autorizada.');
    const scope = Prisma.sql`SELECT id FROM branches WHERE business_id=${businessId}::bigint ${branchId ? Prisma.sql`AND id=${branchId}::bigint` : Prisma.empty}`;
    const today = Prisma.sql`(s.occurred_at AT TIME ZONE 'America/Lima')::date=(now() AT TIME ZONE 'America/Lima')::date`;
    const localDate = Prisma.sql`(now() AT TIME ZONE 'America/Lima')::date`;
    const [metrics, byBranch, byPayment, alerts, users, roles, business, registers, series, report] = await Promise.all([
      this.db.$queryRaw<Row[]>`
        WITH scoped AS (${scope}), completed AS (
          SELECT s.id FROM sales s JOIN cash_shifts sh ON sh.id=s.cash_shift_id
          JOIN cash_registers c ON c.id=sh.cash_register_id
          WHERE c.branch_id IN (SELECT id FROM scoped) AND s.status='COMPLETADA' AND ${today}
        )
        SELECT
          COALESCE((SELECT SUM(v.total) FROM v_sale_totals v JOIN completed s ON s.id=v.sale_id),0)::text AS sales,
          (SELECT COUNT(*)::int FROM completed) AS sales_count,
          (SELECT COUNT(*)::int FROM inventories i WHERE i.branch_id IN (SELECT id FROM scoped) AND i.quantity_on_hand<=i.minimum_stock) AS low_stock,
          (SELECT COUNT(*)::int FROM batches l JOIN inventories i ON i.id=l.inventory_id WHERE i.branch_id IN (SELECT id FROM scoped) AND l.quantity_available>0 AND l.expiration_date BETWEEN ${localDate} AND ${localDate}+7) AS expiring,
          (SELECT COUNT(*)::int FROM batches l JOIN inventories i ON i.id=l.inventory_id WHERE i.branch_id IN (SELECT id FROM scoped) AND l.quantity_available>0 AND l.expiration_date<${localDate}) AS expired,
          (SELECT COUNT(*)::int FROM cash_shifts sh JOIN cash_registers c ON c.id=sh.cash_register_id WHERE c.branch_id IN (SELECT id FROM scoped) AND sh.closed_at IS NULL) AS open_shifts,
          (SELECT COUNT(*)::int FROM cash_registers WHERE branch_id IN (SELECT id FROM scoped) AND status='ACTIVA') AS registers,
          (SELECT COUNT(*)::int FROM receipt_documents d JOIN receipt_series rs ON rs.id=d.receipt_series_id WHERE rs.branch_id IN (SELECT id FROM scoped) AND d.status='RECHAZADO' AND d.is_current) AS rejected`,
      this.db.$queryRaw<Row[]>`
        SELECT b.name, COALESCE(SUM(v.total),0)::text AS total
        FROM branches b LEFT JOIN cash_registers c ON c.branch_id=b.id
        LEFT JOIN cash_shifts sh ON sh.cash_register_id=c.id
        LEFT JOIN sales s ON s.cash_shift_id=sh.id AND s.status='COMPLETADA' AND ${today}
        LEFT JOIN v_sale_totals v ON v.sale_id=s.id
        WHERE b.id IN (${scope}) GROUP BY b.id,b.name ORDER BY b.name`,
      this.db.$queryRaw<Row[]>`
        SELECT p.payment_method AS method, SUM(p.amount)::text AS total, COUNT(*)::int AS count
        FROM payments p JOIN sales s ON s.id=p.sale_id
        JOIN cash_shifts sh ON sh.id=s.cash_shift_id JOIN cash_registers c ON c.id=sh.cash_register_id
        WHERE c.branch_id IN (${scope}) AND s.status='COMPLETADA' AND ${today}
        GROUP BY p.payment_method ORDER BY SUM(p.amount) DESC`,
      this.db.$queryRaw<Row[]>`
        SELECT b.name AS branch, 'Stock' AS type, p.name || ' — ' || i.quantity_on_hand::text || ' disponibles' AS detail, 'ALERTA' AS state
        FROM inventories i JOIN products p ON p.id=i.product_id JOIN branches b ON b.id=i.branch_id
        WHERE b.id IN (${scope}) AND i.quantity_on_hand<=i.minimum_stock
        UNION ALL
        SELECT b.name, 'Vencimiento', p.name || ' · ' || l.batch_code || ' · ' || l.expiration_date::text,
          CASE WHEN l.expiration_date<${localDate} THEN 'VENCIDO' ELSE 'POR VENCER' END
        FROM batches l JOIN inventories i ON i.id=l.inventory_id JOIN branches b ON b.id=i.branch_id JOIN products p ON p.id=i.product_id
        WHERE b.id IN (${scope}) AND l.quantity_available>0 AND l.expiration_date<=${localDate}+7
        UNION ALL
        SELECT b.name, 'Comprobante', rs.series || '-' || d.number::text, 'RECHAZADO'
        FROM receipt_documents d JOIN receipt_series rs ON rs.id=d.receipt_series_id JOIN branches b ON b.id=rs.branch_id
        WHERE b.id IN (${scope}) AND d.status='RECHAZADO' AND d.is_current LIMIT 100`,
      this.db.$queryRaw<Row[]>`
        SELECT u.id::text,u.username,u.name || ' ' || u.last_name AS name,b.name AS branch,r.name AS role,u.status, COALESCE(creator.username,'—') AS created_by
        FROM users u JOIN branches b ON b.id=u.branch_id JOIN roles r ON r.id=u.role_id
        LEFT JOIN users creator ON creator.id=u.created_by_user_id
        WHERE b.id IN (${scope}) ORDER BY u.username LIMIT 200`,
      this.db.$queryRaw<Row[]>`
        SELECT r.id::text,r.name,r.description,r.status,
        (SELECT COUNT(*)::int FROM users u WHERE u.role_id=r.id AND u.branch_id IN (${scope})) AS user_count,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('name',p.name,'description',p.description) ORDER BY p.name)
          FROM permission_role pr JOIN permissions p ON p.id=pr.permission_id WHERE pr.role_id=r.id),'[]'::jsonb) AS permissions
        FROM roles r ORDER BY r.name`,
      this.db.$queryRaw<Row[]>`SELECT trade_name,legal_name,ruc,phone,email,tax_address,tax_regime,logo_url FROM businesses WHERE id=${businessId}::bigint`,
      this.db.$queryRaw<Row[]>`
        SELECT c.id::text,c.code,c.name,b.name AS branch,c.status,
        EXISTS(SELECT 1 FROM cash_shifts sh WHERE sh.cash_register_id=c.id AND sh.closed_at IS NULL) AS open
        FROM cash_registers c JOIN branches b ON b.id=c.branch_id WHERE b.id IN (${scope}) ORDER BY b.code,c.code`,
      this.db.$queryRaw<Row[]>`
        SELECT b.name AS branch, r.receipt_type,r.series,r.last_number::text,r.is_active
        FROM receipt_series r JOIN branches b ON b.id=r.branch_id WHERE b.id IN (${scope}) ORDER BY b.code,r.series`,
      this.db.$queryRaw<Row[]>`
        SELECT s.number::text, (s.occurred_at AT TIME ZONE 'America/Lima')::text AS date,b.name AS branch,v.total::text AS total,s.status
        FROM sales s JOIN cash_shifts sh ON sh.id=s.cash_shift_id JOIN cash_registers c ON c.id=sh.cash_register_id
        JOIN branches b ON b.id=c.branch_id JOIN v_sale_totals v ON v.sale_id=s.id
        WHERE b.id IN (${scope}) AND s.status='COMPLETADA' AND ${today}
        ORDER BY s.occurred_at DESC LIMIT 200`,
    ]);
    return {branches, metrics:metrics[0], byBranch, byPayment, alerts, users, roles, business:business[0], registers, series, report};
  }

  private inventorySource(actorBranchId: string, q = '') {
    const like = '%'+q.replace(/[\\%_]/g,value=>'\\'+value)+'%';
    return Prisma.sql`
      FROM products p JOIN categories c ON c.id=p.category_id
      LEFT JOIN inventories i ON i.product_id=p.id AND i.branch_id=${actorBranchId}::bigint
      WHERE (p.status='ACTIVO' OR i.id IS NOT NULL)
        ${q ? Prisma.sql`AND (p.code ILIKE ${like} OR p.name ILIKE ${like} OR c.name ILIKE ${like})` : Prisma.empty}`;
  }

  async inventoryPage(actorBranchId: string, {q,page,pageSize}: InventoryFilters): Promise<InventoryPage> {
    await this.business(actorBranchId);
    const source = this.inventorySource(actorBranchId,q);
    const today = Prisma.sql`(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date`;
    const offset = (page-1)*pageSize;
    return this.db.$transaction(async tx => {
      const [count] = await tx.$queryRaw<{total:number}[]>`SELECT COUNT(*)::int AS total ${source}`;
      const total = count?.total ?? 0;
      const items = offset >= total ? [] : await tx.$queryRaw<Row[]>`
        SELECT p.id::text,p.code,p.name,c.name AS category,
          COALESCE(i.quantity_on_hand,0)::text AS quantity, COALESCE(i.minimum_stock,0)::text AS minimum,
          COALESCE(i.average_unit_cost,0)::text AS average_cost,
          EXISTS(SELECT 1 FROM batches l WHERE l.inventory_id=i.id AND l.quantity_available>0 AND l.expiration_date<${today}) AS expired,
          EXISTS(SELECT 1 FROM batches l WHERE l.inventory_id=i.id AND l.quantity_available>0 AND l.expiration_date BETWEEN ${today} AND ${today}+7) AS expiring
        ${source}
        ORDER BY p.name,p.id LIMIT ${pageSize} OFFSET ${offset}`;
      return {items,total};
    }, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }

  async inventoryAvailability(actorBranchId:string, productIds:string[]) {
    await this.business(actorBranchId);
    return this.db.$queryRaw<{id:string;stock:string;low:boolean}[]>`
      SELECT p.id::text, COALESCE(i.quantity_on_hand,0)::text AS stock,
        COALESCE(i.quantity_on_hand > 0 AND i.quantity_on_hand <= i.minimum_stock,false) AS low
      ${this.inventorySource(actorBranchId)}
      AND p.status='ACTIVO' AND p.id=ANY(${productIds}::text[]::bigint[])`;
  }

  // Legacy warehouse-home sample. Dedicated inventory use cases have their own paginated endpoint.
  async inventory(actorBranchId: string): Promise<Row[]> {
    await this.business(actorBranchId);
    const localDate = Prisma.sql`(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date`;
    return this.db.$queryRaw<Row[]>`
      SELECT p.id::text,p.code,p.name,c.name AS category,COALESCE(i.quantity_on_hand,0)::numeric(7,3)::text AS quantity,
        COALESCE(i.minimum_stock,0)::numeric(7,3)::text AS minimum,COALESCE(i.average_unit_cost,0)::numeric(14,4)::text AS average_cost,
        p.tracks_expiration AS tracks_expiration,
        EXISTS(SELECT 1 FROM batches l WHERE l.inventory_id=i.id AND l.quantity_available>0 AND l.expiration_date<${localDate}) AS expired,
        EXISTS(SELECT 1 FROM batches l WHERE l.inventory_id=i.id AND l.quantity_available>0 AND l.expiration_date BETWEEN ${localDate} AND ${localDate}+7) AS expiring,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('code',l.batch_code,'expires',l.expiration_date,'quantity',l.quantity_available::text) ORDER BY l.expiration_date,l.id) FROM batches l WHERE l.inventory_id=i.id),'[]'::jsonb) AS lots
      ${this.inventorySource(actorBranchId)} ORDER BY p.name,p.id LIMIT 500`;
  }
}
