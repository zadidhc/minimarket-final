import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import { ReportError, type ReportQuery, type ReportRow, type ReportsRepository } from '../application/Reports.js';

export class PrismaReports implements ReportsRepository {
 constructor(private readonly db:PrismaClient){}
 async rows(actorBranch:string,q:ReportQuery,limit:number,offset:number){
  return this.db.$transaction(async tx=>{
   const [scope]=await tx.$queryRaw<{business_id:bigint}[]>`SELECT business_id FROM branches WHERE id=${actorBranch}::bigint`;
   if(!scope)throw new ReportError(403,'No se encontró el negocio de tu sucursal.');
   const business=scope.business_id;
   if(q.branchId!==null){
    const matches=await tx.$queryRaw<{id:bigint}[]>`SELECT id FROM branches WHERE business_id=${business} AND id=${q.branchId}`;
    if(!matches.length)throw new ReportError(404,'Sucursal no disponible para este reporte.');
   }
   const branch=Prisma.sql`b.business_id=${business} AND (${q.branchId}::bigint IS NULL OR b.id=${q.branchId})`;
   const product=q.product?Prisma.sql`AND strpos(lower(p.code || ' ' || p.name), lower(${q.product})) > 0`:Prisma.empty;
   const range=(column:Prisma.Sql)=>Prisma.sql`
     AND (${q.from}::date IS NULL OR ${column} >= (${q.from}::date::timestamp AT TIME ZONE 'America/Lima'))
     AND (${q.to}::date IS NULL OR ${column} < ((${q.to}::date+1)::timestamp AT TIME ZONE 'America/Lima'))`;
   const page=Prisma.sql`LIMIT ${limit} OFFSET ${offset}`;
   switch(q.type){
    case 'sales':return tx.$queryRaw<ReportRow[]>`
     SELECT v.sale_item_id::text id,s.number::text number,(to_json(s.occurred_at)#>>'{}') date,b.name branch,p.code,p.name product,
       v.quantity::text quantity,v.net_amount::text subtotal,v.vat_amount::text vat,v.line_total::text total,who.segment
     FROM sales s JOIN cash_shifts sh ON sh.id=s.cash_shift_id JOIN cash_registers r ON r.id=sh.cash_register_id
     JOIN branches b ON b.id=r.branch_id JOIN v_sale_item_amounts v ON v.sale_id=s.id JOIN products p ON p.id=v.product_id
     LEFT JOIN customers c ON c.id=s.customer_id
     CROSS JOIN LATERAL (
       SELECT CASE
         WHEN s.customer_id IS NULL THEN 'NO_IDENTIFICADO'
         WHEN c.id IS NULL OR (SELECT COUNT(*) FROM businesses)<>1 THEN 'POR_VERIFICAR'
         WHEN c.document_type<>'RUC' THEN 'NATURAL'
         WHEN right(c.document_number,1)::int <>
           (11-((SELECT SUM(substr(c.document_number,n,1)::int * (ARRAY[5,4,3,2,7,6,5,4,3,2])[n]) FROM generate_series(1,10) n)%11))%10
           THEN 'POR_VERIFICAR'
         WHEN left(c.document_number,2) IN ('10','15') THEN 'NATURAL'
         WHEN left(c.document_number,2)='20' THEN 'JURIDICA'
         ELSE 'POR_VERIFICAR' END AS segment
      ) who
     WHERE ${branch} AND s.status='COMPLETADA' ${product} ${range(Prisma.sql`s.occurred_at`)}
       AND (${q.segment}::text IS NULL OR who.segment=${q.segment})
     ORDER BY s.occurred_at DESC,s.id DESC,v.sale_item_id ASC ${page}`;
    case 'inventory':return tx.$queryRaw<ReportRow[]>`
     SELECT i.id::text id,b.name branch,p.code,p.name product,i.quantity_on_hand::text quantity,i.minimum_stock::text minimum,
       i.average_unit_cost::text unit_cost
     FROM inventories i JOIN branches b ON b.id=i.branch_id JOIN products p ON p.id=i.product_id
     WHERE ${branch} ${product} ORDER BY b.name,p.code,i.id ${page}`;
    case 'cash':return tx.$queryRaw<ReportRow[]>`
     SELECT sh.id::text id,sh.id::text number,b.name branch,r.name register,(to_json(sh.opened_at)#>>'{}') date,(to_json(sh.closed_at)#>>'{}') closed,
       CASE WHEN sh.closed_at IS NULL THEN 'ABIERTO' ELSE 'CERRADO' END status,
       sh.opening_cash::text opening,pay.applied::text applied,(sh.opening_cash+pay.applied)::text expected,sh.counted_cash::text counted
     FROM cash_shifts sh JOIN cash_registers r ON r.id=sh.cash_register_id JOIN branches b ON b.id=r.branch_id
     CROSS JOIN LATERAL (
       SELECT COALESCE(SUM(p.amount),0)::numeric(16,2) applied
       FROM sales s JOIN payments p ON p.sale_id=s.id
       WHERE s.cash_shift_id=sh.id AND s.status='COMPLETADA' AND p.payment_method='EFECTIVO'
     ) pay
     WHERE ${branch} ${range(Prisma.sql`sh.opened_at`)} ORDER BY sh.opened_at DESC,sh.id DESC ${page}`;
    case 'receipts':return tx.$queryRaw<ReportRow[]>`
     SELECT v.id::text id,sr.id::text number,(to_json(sr.received_at)#>>'{}') date,b.name branch,sp.legal_name supplier,
       sr.status,p.code,p.name product,v.quantity::text quantity,v.unit_cost::text unit_cost,v.line_total::text total
     FROM stock_receipts sr JOIN branches b ON b.id=sr.branch_id JOIN suppliers sp ON sp.id=sr.supplier_id
     JOIN v_stock_receipt_item_totals v ON v.stock_receipt_id=sr.id JOIN products p ON p.id=v.product_id
     WHERE ${branch} ${product} ${range(Prisma.sql`sr.received_at`)} ORDER BY sr.received_at DESC,sr.id DESC,v.id ASC ${page}`;
    case 'transfers':return tx.$queryRaw<ReportRow[]>`
     SELECT ti.id::text id,st.id::text number,(to_json(st.occurred_at)#>>'{}') date,o.name origin,d.name destination,
       st.status,p.code,p.name product,ti.quantity::text quantity,ba.batch_code batch
     FROM stock_transfers st JOIN branches o ON o.id=st.origin_branch_id JOIN branches d ON d.id=st.destination_branch_id
     JOIN stock_transfer_items ti ON ti.stock_transfer_id=st.id JOIN products p ON p.id=ti.product_id LEFT JOIN batches ba ON ba.id=ti.batch_id
     WHERE o.business_id=${business} AND d.business_id=${business}
       AND (${q.branchId}::bigint IS NULL OR o.id=${q.branchId} OR d.id=${q.branchId}) ${product} ${range(Prisma.sql`st.occurred_at`)}
     ORDER BY st.occurred_at DESC,st.id DESC,ti.id ASC ${page}`;
   }
  },{isolationLevel:'RepeatableRead'});
 }
}
