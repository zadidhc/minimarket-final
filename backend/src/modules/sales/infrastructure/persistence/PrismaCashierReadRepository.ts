import { Prisma, type PrismaClient } from '../../../../generated/prisma/client.js';
import type { PrismaDbHandle } from '../../../../shared/infrastructure/prisma/PrismaTransactionManager.js';
import type { CashierReadPort, Dashboard, HistoryFilter, HistoryRow, ReceiptDetail, ReceiptFilter, ReceiptRow } from '../../application/ports/CashierReadPort.js';
import type { Actor } from '../../domain/Sale.js';

const scope = ({id,branchId}: Actor) => Prisma.sql`sh.user_id=${id}::bigint AND r.branch_id=${branchId}::bigint`;
const sales = Prisma.sql`FROM sales s JOIN cash_shifts sh ON sh.id=s.cash_shift_id JOIN cash_registers r ON r.id=sh.cash_register_id`;
const totals = Prisma.sql`LEFT JOIN LATERAL (
  SELECT round(COALESCE(sum(a.line_total),0),2)::text AS total,
    round(COALESCE(sum(a.net_amount),0),2)::text AS subtotal, round(COALESCE(sum(a.vat_amount),0),2)::text AS vat
  FROM v_sale_item_amounts a WHERE a.sale_id=s.id
) v ON true`;
const docJoin = Prisma.sql`JOIN receipts rc ON rc.sale_id=s.id JOIN receipt_documents d ON d.receipt_id=rc.id AND d.is_current
  JOIN receipt_series rs ON rs.id=d.receipt_series_id AND rs.branch_id=r.branch_id`;
const receiptFields = Prisma.sql`d.id::text AS id, s.id::text AS "saleId", s.number::text AS "saleNumber",
  rs.receipt_type AS type, rs.series, d.number::text AS number, d.status,
  to_json(d.issued_at)#>>'{}' AS "issuedAt", v.total,
  CASE WHEN (SELECT count(*) FROM businesses)=1 THEN c.legal_name ELSE null END AS "customerName",
  EXISTS(SELECT 1 FROM payments p WHERE p.sale_id=s.id) AS "paymentRecorded"`;
// Las fechas son días de Lima; comparar directamente las marcas de tiempo permite usar sus índices.
const bounds = (field: Prisma.Sql, {from,to}: Pick<HistoryFilter, 'from'|'to'>) => Prisma.sql`
  ${from ? Prisma.sql`AND ${field} >= (${from}::date::timestamp AT TIME ZONE 'America/Lima')` : Prisma.empty}
  ${to ? Prisma.sql`AND ${field} < ((${to}::date+1)::timestamp AT TIME ZONE 'America/Lima')` : Prisma.empty}`;
const saleNumberMatch = (q: string) => Prisma.sql`starts_with(s.number::text, ${q.replace(/^0+(?=\d)/,'')})`;
function receiptMatch(q: string) {
  const token = q.toUpperCase().replace(/[\s-]+/g,'');
  // Una búsqueda con solo separadores nunca gana la coincidencia de prefijo vacío.
  if (!token) return Prisma.sql`false`;
  return Prisma.sql`(starts_with(rs.series||lpad(d.number::text,8,'0'),${token})
    OR starts_with(rs.series||d.number::text,${token}) OR starts_with(d.number::text,${token})
    OR starts_with(lpad(d.number::text,8,'0'),${token}))`;
}
function receiptRows(query: ReceiptFilter, actor: Actor) {
  return Prisma.sql`WHERE ${scope(actor)} AND s.status='COMPLETADA'
    ${query.before ? Prisma.sql`AND d.id < ${query.before}::bigint` : Prisma.empty}
    ${query.status ? Prisma.sql`AND d.status=${query.status}` : Prisma.empty}
    ${query.type ? Prisma.sql`AND rs.receipt_type=${query.type}` : Prisma.empty}
    ${bounds(Prisma.sql`d.issued_at`,query)}
    ${query.q ? Prisma.sql`AND (${saleNumberMatch(query.q)} OR ${receiptMatch(query.q)})` : Prisma.empty}
    ORDER BY d.id DESC LIMIT ${query.limit+1}`;
}

export class PrismaCashierReadRepository implements CashierReadPort {
  constructor(private readonly db: PrismaClient) {}

  history(actor: Actor, filter: HistoryFilter, db: PrismaDbHandle = this.db): Promise<HistoryRow[]> {
    const {q, before, status, method, limit}=filter;
    return db.$queryRaw<HistoryRow[]>`
      WITH permitted AS (
        SELECT s.id,s.number,s.status,s.occurred_at ${sales}
        WHERE ${scope(actor)}
          ${before ? Prisma.sql`AND s.id < ${before}::bigint` : Prisma.empty}
          ${status ? Prisma.sql`AND s.status=${status}` : Prisma.empty}
          ${method ? Prisma.sql`AND EXISTS (SELECT 1 FROM payments p WHERE p.sale_id=s.id AND p.payment_method=${method})` : Prisma.empty}
          ${bounds(Prisma.sql`s.occurred_at`,filter)}
          ${q ? Prisma.sql`AND (${saleNumberMatch(q)} OR EXISTS (
            SELECT 1 FROM receipts rc
            JOIN receipt_documents d ON d.receipt_id=rc.id AND d.is_current
            JOIN receipt_series rs ON rs.id=d.receipt_series_id AND rs.branch_id=r.branch_id
            WHERE rc.sale_id=s.id AND ${receiptMatch(q)}))` : Prisma.empty}
        ORDER BY s.id DESC LIMIT ${limit+1}
      )
      SELECT s.id::text AS id,s.number::text AS number,s.status,to_json(s.occurred_at)#>>'{}' AS "occurredAt",v.total,
        ARRAY(SELECT DISTINCT p.payment_method FROM payments p WHERE p.sale_id=s.id ORDER BY p.payment_method) AS methods
      FROM permitted s ${totals} ORDER BY s.id DESC`;
  }

  receipts(actor: Actor, filter: ReceiptFilter) {
    return this.db.$queryRaw<ReceiptRow[]>`
      SELECT ${receiptFields} ${sales} ${docJoin} ${totals} LEFT JOIN customers c ON c.id=s.customer_id ${receiptRows(filter,actor)}`;
  }

  receipt(actor: Actor, id: string) {
    return this.db.$transaction(async db => {
      const [head] = await db.$queryRaw<Omit<ReceiptDetail, 'items'|'payments'>[]>`
        SELECT ${receiptFields},v.subtotal,v.vat,
          CASE WHEN c.id IS NOT NULL AND (SELECT count(*) FROM businesses)=1
            THEN jsonb_build_object('type',c.document_type,'number',c.document_number,'name',c.legal_name) ELSE null END AS customer,
          jsonb_build_object('name',b.name,'address',b.address) AS branch,
          jsonb_build_object('legalName',o.legal_name,'tradeName',o.trade_name,'ruc',o.ruc) AS business
        ${sales} ${docJoin} ${totals}
        JOIN branches b ON b.id=r.branch_id JOIN businesses o ON o.id=b.business_id LEFT JOIN customers c ON c.id=s.customer_id
        WHERE ${scope(actor)} AND d.id=${id}::bigint AND s.status='COMPLETADA'`;
      if (!head) return null;
      const items = await db.$queryRaw<ReceiptDetail['items']>`
        SELECT a.sale_item_id::text AS id,p.name,a.quantity::text AS quantity,a.unit_price::text AS "unitPrice",
          a.unit_discount::text AS discount,a.line_total::text AS total
        FROM v_sale_item_amounts a JOIN products p ON p.id=a.product_id
        WHERE a.sale_id=${head.saleId}::bigint ORDER BY a.sale_item_id`;
      const payments = await db.$queryRaw<ReceiptDetail['payments']>`
        SELECT payment_method AS method,amount::text AS amount,cash_received::text AS "cashReceived",change_due::text AS change
        FROM v_payment_details WHERE sale_id=${head.saleId}::bigint ORDER BY id`;
      return {...head,items,payments};
    },{isolationLevel:'RepeatableRead'});
  }

  dashboard(actor: Actor) {
    return this.db.$transaction(async db => {
      const [today] = await db.$queryRaw<Dashboard['today'][]>`
        SELECT count(*)::int AS "completedSales",round(COALESCE(sum(v.total::numeric),0),2)::text AS total
        ${sales} ${totals}
        WHERE ${scope(actor)} AND s.status='COMPLETADA'
          AND s.occurred_at>=(((now() AT TIME ZONE 'America/Lima')::date)::timestamp AT TIME ZONE 'America/Lima')
          AND s.occurred_at<((((now() AT TIME ZONE 'America/Lima')::date)+1)::timestamp AT TIME ZONE 'America/Lima')`;
      const [shift] = await db.$queryRaw<NonNullable<Dashboard['shift']>[]>`
        WITH active AS (
          SELECT sh.id,r.name,sh.opening_cash FROM cash_shifts sh
          JOIN cash_registers r ON r.id=sh.cash_register_id
          WHERE ${scope(actor)} AND sh.closed_at IS NULL
          ORDER BY sh.opened_at DESC,sh.id DESC LIMIT 1
        ), summary AS (
          SELECT count(*) FILTER(WHERE s.status='COMPLETADA')::int AS completed,
            count(*) FILTER(WHERE s.status='PENDIENTE')::int AS pending,
            round(COALESCE(sum(v.total::numeric) FILTER(WHERE s.status='COMPLETADA'),0),2)::text AS total
          FROM active JOIN sales s ON s.cash_shift_id=active.id ${totals}
        ), paid AS (
          SELECT p.payment_method AS method,sum(p.amount) AS total FROM active
          JOIN sales s ON s.cash_shift_id=active.id AND s.status='COMPLETADA'
          JOIN payments p ON p.sale_id=s.id GROUP BY p.payment_method
        )
        SELECT active.id::text AS id,active.name AS "registerName",active.opening_cash::text AS "openingCash",
          round(active.opening_cash+COALESCE((SELECT total FROM paid WHERE method='EFECTIVO'),0),2)::text AS "expectedCash",
          summary.completed AS "completedSales",summary.pending AS "pendingSales",summary.total,
          COALESCE((SELECT jsonb_agg(jsonb_build_object('method',method,'total',round(total,2)::text) ORDER BY method) FROM paid),'[]'::jsonb) AS methods
        FROM active CROSS JOIN summary`;
      const recentSales = (await this.history(actor,{before:null,q:null,from:null,to:null,status:null,method:null,limit:5},db)).slice(0,5);
      return {today:today!,shift:shift??null,recentSales};
    },{isolationLevel:'RepeatableRead'});
  }
}
