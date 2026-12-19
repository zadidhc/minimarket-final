export const REPORT_TYPES = ['sales','inventory','cash','receipts','transfers'] as const;
export type ReportType = typeof REPORT_TYPES[number];
export type ReportLocale = 'es' | 'en';
export const SEGMENTS = ['NATURAL','JURIDICA','NO_IDENTIFICADO','POR_VERIFICAR'] as const;
export type Segment = typeof SEGMENTS[number];
export const REPORT_PAGE_SIZE = 40;
export const REPORT_EXPORT_MAX = 2000;
type Kind = 'text'|'status'|'segment'|'date'|'number'|'money'|'cost';
export type Column = { key:string; label:string; kind:Kind };
export type ReportRow = Record<string,string|null>;
type Col = readonly [string,string,string,Kind?];
const branch = ['branch','Sucursal','Branch'] as const;
const code = ['code','Código interno','Internal code'] as const;
const product = ['product','Producto','Product'] as const;
const status = ['status','Estado','Status','status'] as const;
const date = ['date','Fecha de registro','Recorded at','date'] as const;
const quantity = ['quantity','Cantidad','Quantity','number'] as const;
const total = ['total','Total (PEN)','Total (PEN)','money'] as const;
const reportDefinitions:Record<ReportType,{title:readonly[string,string];cols:readonly Col[]}>={
 sales:{title:['Ventas','Sales'],cols:[['number','Venta','Sale'],['date','Fecha de venta','Sale date','date'],branch,code,product,quantity,
  ['subtotal','Subtotal sin IGV (PEN)','Net subtotal (PEN)','money'],['vat','IGV (PEN)','VAT (PEN)','money'],total,['segment','Tipo de cliente','Customer segment','segment']]},
 inventory:{title:['Inventario','Inventory'],cols:[branch,code,product,['quantity','Stock','Stock','number'],
  ['minimum','Mínimo','Minimum','number'],['unit_cost','Costo promedio (PEN)','Average cost (PEN)','cost']]},
 cash:{title:['Caja','Cash shifts'],cols:[['number','Turno','Shift'],branch,['register','Caja','Register'],['date','Apertura','Opened at','date'],
  ['closed','Cierre','Closed at','date'],status,['opening','Efectivo inicial (PEN)','Opening cash (PEN)','money'],
  ['applied','Efectivo aplicado (PEN)','Cash applied (PEN)','money'],['expected','Efectivo esperado (PEN)','Expected cash (PEN)','money'],
  ['counted','Efectivo contado (PEN)','Counted cash (PEN)','money']]},
 receipts:{title:['Abastecimiento','Procurement'],cols:[['number','Entrada','Receipt'],date,branch,['supplier','Proveedor','Supplier'],
  status,code,product,quantity,['unit_cost','Costo unitario (PEN)','Unit cost (PEN)','cost'],total]},
 transfers:{title:['Transferencias','Transfers'],cols:[['number','Transferencia','Transfer'],date,['origin','Origen','Origin'],
  ['destination','Destino','Destination'],status,code,product,quantity,['batch','Lote','Batch']]},
};
const values:Record<string,readonly[string,string]>={
  NATURAL:['Persona natural','Individual'],JURIDICA:['Persona jurídica','Legal entity'],
  NO_IDENTIFICADO:['No identificado','Unidentified'],POR_VERIFICAR:['Por verificar','To be verified'],
  ABIERTO:['Abierto','Open'],CERRADO:['Cerrado','Closed'],PENDIENTE:['Pendiente','Pending'],
  RECIBIDA:['Recibida','Received'],ANULADA:['Anulada','Voided'],EN_TRANSITO:['En tránsito','In transit'],
  CANCELADA:['Cancelada','Cancelled'],
};
export class ReportError extends Error {
 constructor(readonly statusCode:number,message:string){super(message);this.name='ReportError'}
}
export type ReportQuery={type:ReportType;locale:ReportLocale;branchId:bigint|null;from:string|null;to:string|null;product:string;segment:Segment|null;page:number};
export type ReportResult={title:string;columns:Column[];rows:ReportRow[];page:number;hasMore:boolean};
export interface ReportsRepository{
 rows(actorBranchId:string,query:ReportQuery,limit:number,offset:number):Promise<ReportRow[]>;
}
const read = (input:Record<string,unknown>,key:string):string=>{
 const val=input[key];
 if(val===undefined)return '';
 if(typeof val!=='string')throw new ReportError(400,'Filtro de reporte inválido.');
 return val.trim();
};
function day(value:string):string|null{
 if(!value)return null;
 if(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))throw new ReportError(400,'Fecha de reporte inválida.');
 const d=new Date(value+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)throw new ReportError(400,'Fecha de reporte inválida.');
 return value;
}
export function parseReport(input:Record<string,unknown>):ReportQuery{
 const type=read(input,'type');
 if(!REPORT_TYPES.includes(type as ReportType))throw new ReportError(400,'Tipo de reporte no válido.');
 const locale=read(input,'lang')||'es';
 if(locale!=='es'&&locale!=='en')throw new ReportError(400,'Idioma de reporte inválido.');
 const branch=read(input,'branchId');
 if(branch&&(!/^[1-9]\d{0,18}$/.test(branch)||BigInt(branch)>9223372036854775807n))throw new ReportError(400,'Sucursal inválida.');
 const from=day(read(input,'from')),to=day(read(input,'to'));
 if(from&&to&&from>to)throw new ReportError(400,'La fecha inicial no puede superar la final.');
 const product=read(input,'product');
 if(product.length>100||/[\u0000-\u001F\u007F]/.test(product))throw new ReportError(400,'El filtro de producto no es válido.');
 const segment=read(input,'segment');
 if(segment&&!SEGMENTS.includes(segment as Segment))throw new ReportError(400,'Segmento de cliente inválido.');
 if((type==='inventory'&&(from||to))||(type==='cash'&&product)||(type!=='sales'&&segment))throw new ReportError(400,'El filtro no aplica a este tipo de reporte.');
 const page=read(input,'page')||'1';
 if(!/^[1-9]\d{0,3}$/.test(page))throw new ReportError(400,'Página de reporte inválida.');
 return {type:type as ReportType,locale,branchId:branch?BigInt(branch):null,from,to,product,segment:segment?segment as Segment:null,page:Number(page)};
}
export function reportCell(c:Column,row:ReportRow,locale:ReportLocale):string{
 const val=row[c.key];
 if(val==null)return '—';
 if(c.kind==='segment'||c.kind==='status')return values[val]?.[locale==='en'?1:0]??val;
 if(c.kind==='date'){
   const day = new Date(val);
   return new Intl.DateTimeFormat(locale==='en'?'en-PE':'es-PE',{dateStyle:'short',timeStyle:'short',timeZone:'America/Lima'}).format(day);
 }
 // Plain decimal strings are kept intact in the PDF; XLSX stores numeric cells.
 return val;
}
export class Reports{
 constructor(private readonly repo:ReportsRepository){}
 async read(actorBranchId:string,query:ReportQuery,forExport=false):Promise<ReportResult>{
  const page=forExport?1:query.page, limit=forExport?REPORT_EXPORT_MAX:REPORT_PAGE_SIZE;
  const rows=await this.repo.rows(actorBranchId,query,limit+1,(page-1)*limit);
  if(forExport&&rows.length>limit)throw new ReportError(422,'El reporte supera 2000 registros. Acota los filtros para exportar.');
  const spec=reportDefinitions[query.type],lang=query.locale==='en'?1:0;
  return {title:spec.title[lang],columns:spec.cols.map(col=>({key:col[0],label:col[lang+1]!,kind:col[3]??'text'})),
   rows:rows.slice(0,limit),page,hasMore:rows.length>limit};
 }
}
