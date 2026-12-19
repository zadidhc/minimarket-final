import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { authHeader, notifySessionExpired } from '../../auth/session';
import { formatBusinessTimestamp, formatNumber, useLocale } from '../../i18n';
import { apiFetch } from '../../network/browserConnection';
import { pen } from './SaleCheckout';
import './cashier-receipts.css';

type Receipt = { id:string; saleId:string; saleNumber:string; type:string; series:string; number:string; status:string; issuedAt:string; total:string; customerName:string|null; paymentRecorded:boolean };
type Detail = Receipt & {
 subtotal:string; vat:string;
 items:{id:string;name:string;quantity:string;total:string;unitPrice:string;discount:string}[];
 payments:{method:string;amount:string;cashReceived:string|null;change:string|null}[];
 customer:{type:string;number:string;name:string}|null;
 branch:{name:string;address:string|null};
 business:{legalName:string;tradeName:string|null;ruc:string};
};
type Result = {items:Receipt[];next:string|null};
type Filters = {q:string;type:string;status:string;from:string;to:string};
const LIST = '/comprobantes';
const EMPTY:Filters = {q:'',type:'',status:'',from:'',to:''};
const API = '/api/sales/receipts';
const code=(row:Receipt)=>row.series+'-'+row.number.padStart(8,'0');

async function request<T>(url:string,signal:AbortSignal):Promise<T>{
 const response=await apiFetch(url,{headers:authHeader(),signal});
 if(response.status===401)notifySessionExpired();
 if(!response.ok)throw new Error(String(response.status));
 return response.json() as Promise<T>;
}

function AppLink({to,navigate,children,className,id}:{to:string;navigate:(to:string)=>void;children:ReactNode;className?:string;id?:string}){
 function follow(event:MouseEvent<HTMLAnchorElement>){
  if(event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){
   event.preventDefault();navigate(to);
  }
 }
 return <a id={id} className={className} href={to} onClick={follow}>{children}</a>;
}

export function CashierReceipts({path,navigate}:{path:string;navigate:(path:string)=>void}){
 const language=useLocale(), tr=(es:string,en:string)=>language==='en'?en:es;
 const statuses:Record<string,string>={
  PENDIENTE:tr('Pendiente','Pending'),ENVIADO:tr('Enviado','Sent'),ACEPTADO:tr('Aceptado','Accepted'),
  ACEPTADO_CON_OBSERVACION:tr('Aceptado con observación','Accepted with observations'),
  RECHAZADO:tr('Rechazado','Rejected'),ANULADO:tr('Anulado','Voided')
 };
 const types:Record<string,string>={BOLETA:tr('Boleta','Sales receipt'),FACTURA:tr('Factura','Invoice')};
 const methods:Record<string,string>={EFECTIVO:tr('Efectivo','Cash'),TARJETA:tr('Tarjeta','Card'),YAPE:'Yape',PLIN:'Plin'};
 const legal=tr('Documento interno. No acredita emisión electrónica ni validez tributaria.','Internal document. It is not proof of electronic issuance or a valid tax document.');
 const rawId=path===LIST?null:path.slice(LIST.length+1);
 const id=rawId&&/^\d+$/.test(rawId)?rawId:null;
 const isDetail=rawId!==null;
 const [draft,setDraft]=useState<Filters>(EMPTY),[active,setActive]=useState<Filters>(EMPTY);
 const [cursor,setCursor]=useState<string|null>(null),[list,setList]=useState<Result|null>(null);
 const [detail,setDetail]=useState<Detail|null>(null);
 const [loading,setLoading]=useState(true),[failed,setFailed]=useState<string|null>(null),[retry,setRetry]=useState(0);
 const [invalid,setInvalid]=useState(false);
 const [loadedPath,setLoadedPath]=useState('');
 const endDate=useRef<HTMLInputElement>(null);
 const focusNew=useRef(false);
 const current=loadedPath===path;
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setFailed(null);
  if(isDetail){
   setDetail(null);
   if(!id){setFailed('404');setLoading(false);setLoadedPath(path);return;}
   request<Detail>(API+'/'+encodeURIComponent(id),controller.signal).then(setDetail).catch(e=>{
    if(!controller.signal.aborted)setFailed(e instanceof Error?e.message:'');
   }).finally(()=>{if(!controller.signal.aborted){setLoading(false);setLoadedPath(path);}});
  }else{
   const params=new URLSearchParams();
   for(const [key,value] of Object.entries(active))if(value.trim())params.set(key,value.trim());
   if(cursor)params.set('before',cursor);
   request<Result>(API+'?'+params.toString(),controller.signal).then(result=>setList(previous=>({
     items:cursor&&previous?[...previous.items,...result.items.filter(item=>!previous.items.some(row=>row.id===item.id))]:result.items,next:result.next
   }))).catch(e=>{if(!controller.signal.aborted)setFailed(e instanceof Error?e.message:'');})
    .finally(()=>{if(!controller.signal.aborted){setLoading(false);setLoadedPath(path);}});
  }
  return ()=>controller.abort();
 },[path,id,isDetail,active,cursor,retry]);
 useEffect(()=>{
  if(!loading&&focusNew.current){
   focusNew.current=false;
   if(!failed&&cursor&&!list?.next)document.getElementById('cashier-receipt-last-link')?.focus();
  }
 },[loading,failed,cursor,list?.next]);
 const textError=failed==='400'&&!isDetail?tr('Revisa los filtros de la consulta.','Check the search filters.'):tr('No se pudieron consultar los comprobantes internos.','Could not load internal receipts.');
 function update(key:keyof Filters,value:string){setDraft(previous=>({...previous,[key]:value}));setInvalid(false);}
 function apply(event:FormEvent){
  event.preventDefault();
  if(draft.from&&draft.to&&draft.from>draft.to){setInvalid(true);endDate.current?.focus();return;}
  setInvalid(false);setCursor(null);setList(null);setLoading(true);setActive({...draft});
 }
 const typeName=(value:string)=>types[value]??tr('Comprobante interno','Internal receipt');
 const status=(value:string)=><span className="cashier-receipt-status" data-status={value}>{statuses[value]??tr('Sin estado disponible','Status unavailable')}</span>;
 const busy=!current||loading;

 return <section className="cashier-receipts">
  <header className="cashier-receipt-heading cashier-receipt-screen">
   <div>
    {isDetail&&<AppLink to={LIST} navigate={navigate}>{tr('Volver al historial','Back to receipt history')}</AppLink>}
    <h1>{isDetail?tr('Detalle del comprobante interno','Internal receipt detail'):tr('Historial de comprobantes','Receipt history')}</h1>
    <p>{legal}</p>
   </div>
   {isDetail&&current&&!loading&&!failed&&detail?<button className="artico-primary" type="button" onClick={()=>window.print()}>{tr('Imprimir ticket interno','Print internal ticket')}</button>:null}
  </header>

  {!isDetail&&<form className="artico-panel cashier-receipt-filters" onSubmit={apply} aria-label={tr('Filtros de comprobantes','Receipt filters')}>
   <label>{tr('Comprobante o venta','Receipt or sale')}<input type="search" maxLength={80} value={draft.q} onChange={event=>update('q',event.target.value)} placeholder={tr('Ej. B001-00000001','E.g. B001-00000001')}/></label>
   <label>{tr('Tipo de comprobante','Receipt type')}<select value={draft.type} onChange={event=>update('type',event.target.value)}><option value="">{tr('Todos','All')}</option>{Object.entries(types).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
   <label>{tr('Estado del documento','Document status')}<select value={draft.status} onChange={event=>update('status',event.target.value)}><option value="">{tr('Todos','All')}</option>{Object.entries(statuses).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
   <label>{tr('Desde','From')}<input type="date" value={draft.from} onChange={event=>update('from',event.target.value)}/></label>
   <label>{tr('Hasta','To')}<input type="date" ref={endDate} value={draft.to} aria-invalid={invalid||undefined} aria-describedby={invalid?'cashier-receipt-invalid':undefined} onChange={event=>update('to',event.target.value)}/></label>
   <div className="cashier-receipt-actions">
    <button className="artico-primary" type="submit">{tr('Aplicar filtros','Apply filters')}</button>
    <button type="button" className="artico-btn artico-btn--secondary" onClick={()=>{setDraft(EMPTY);setCursor(null);setList(null);setLoading(true);setInvalid(false);setActive({...EMPTY});}}>{tr('Limpiar filtros','Clear filters')}</button>
   </div>
   {invalid&&<p className="cashier-receipt-error" id="cashier-receipt-invalid" role="alert">{tr('La fecha final debe ser igual o posterior a la inicial.','The end date must be on or after the start date.')}</p>}
  </form>}
  <div className="cashier-receipt-screen" role="status">{busy?tr('Consultando comprobantes…','Loading receipts…'):!isDetail&&!failed&&list?.items.length?tr('Comprobantes cargados: ','Receipts loaded: ')+formatNumber(list.items.length):null}</div>
  {current&&failed!==null&&<div className="artico-panel cashier-receipt-screen" role="alert"><p>{isDetail&&failed==='404'?tr('No se encontró el comprobante interno.','Internal receipt not found.'):textError}</p>{failed!=='404'&&<button type="button" className="artico-btn artico-btn--secondary" onClick={()=>setRetry(value=>value+1)}>{tr('Reintentar','Retry')}</button>}</div>}

  {!isDetail&&current&&list&&<section aria-labelledby="cashier-receipt-results" className="artico-panel cashier-receipt-list">
   <h2 id="cashier-receipt-results" tabIndex={-1}>{tr('Comprobantes internos','Internal receipts')}</h2>
   {!list.items.length?<p>{tr('No hay comprobantes para estos filtros.','No receipts match these filters.')}</p>:
    <ul>{list.items.map((row,index)=><li key={row.id}>
     <div><strong>{typeName(row.type)}</strong><br/><span className="cashier-receipt-code">{code(row)}</span></div>
     <div><strong>{tr('Fecha / Venta','Date / Sale')}</strong><br/>{formatBusinessTimestamp(row.issuedAt)} · #{row.saleNumber}</div>
     <div><strong>{tr('Cliente','Customer')}</strong><br/>{row.customerName??tr('Sin identificar','Unidentified')}</div>
     <div><strong>{tr('Total','Total')}</strong><br/><span className="cashier-receipt-code">{pen(row.total)}</span></div>
     <div><strong>{tr('Estado del documento','Document status')}</strong><br/>{status(row.status)}</div>
     <div><strong>{tr('Pago en caja','Payment at the register')}</strong><br/>{row.paymentRecorded?tr('Registrado','Recorded'):tr('Sin pagos registrados','No payments recorded')}</div>
     <AppLink id={index===list.items.length-1?'cashier-receipt-last-link':undefined} className="cashier-receipt-link" to={LIST+'/'+row.id} navigate={navigate}>{tr('Ver detalle','View detail')}<span className="sr-only"> {code(row)}</span></AppLink>
    </li>)}</ul>}
   {list.next&&<button type="button" className="artico-btn artico-btn--secondary" aria-disabled={loading} onClick={()=>{if(!loading&&list.next){focusNew.current=true;setCursor(list.next);}}}>{tr('Cargar más comprobantes','Load more receipts')}</button>}
  </section>}

  {isDetail&&current&&detail&&!failed&&!loading&&<div className="cashier-receipt-detail">
   <article className="artico-panel cashier-ticket">
    <header><p className="cashier-ticket-internal">{tr('Comprobante interno','Internal receipt')}</p><h2>{typeName(detail.type)} <span className="cashier-receipt-code">{code(detail)}</span></h2><p>{legal}</p></header>
    <dl className="cashier-ticket-facts">
     <div><dt>{tr('Emisor','Issuer')}</dt><dd>{detail.business.legalName}</dd></div>
     <div><dt>RUC</dt><dd className="cashier-receipt-code">{detail.business.ruc}</dd></div>
     <div><dt>{tr('Sucursal','Branch')}</dt><dd>{detail.branch.name}{detail.branch.address?' · '+detail.branch.address:''}</dd></div>
     <div><dt>{tr('Fecha y hora','Date and time')}</dt><dd>{formatBusinessTimestamp(detail.issuedAt)}</dd></div>
     <div><dt>{tr('Venta asociada','Related sale')}</dt><dd><span className="cashier-receipt-code">#{detail.saleNumber}</span> <AppLink className="cashier-receipt-screen cashier-receipt-link" to={'/ventas/nueva/'+detail.saleId} navigate={navigate}>{tr('Ver venta','View sale')}</AppLink></dd></div>
     <div><dt>{tr('Cliente','Customer')}</dt><dd>{detail.customer?<>{detail.customer.name} · {detail.customer.type} {detail.customer.number}</>:tr('Sin identificar','Unidentified')}</dd></div>
    </dl>
    <p className="cashier-ticket-registry">{tr('Los nombres y los datos de contacto se consultan del registro actual.', 'Names and contact details reflect the current registry.')}</p>
    <h3>{tr('Productos','Items')}</h3>
    <ul className="cashier-ticket-items">{detail.items.map(item=><li key={item.id}><strong>{item.name}</strong><span>{tr('Cant.','Qty')}: {formatNumber(item.quantity,{maximumFractionDigits:3})}</span><span>{tr('P. unit.','Unit price')}: {pen(item.unitPrice)}</span><span>{tr('Desc. unit.','Unit discount')}: {pen(item.discount)}</span><strong>{pen(item.total)}</strong></li>)}</ul>
    <dl className="cashier-ticket-totals"><div><dt>{tr('Subtotal sin IGV','Subtotal before VAT')}</dt><dd>{pen(detail.subtotal)}</dd></div><div><dt>{tr('IGV','VAT')}</dt><dd>{pen(detail.vat)}</dd></div><div><dt>{tr('Total','Total')}</dt><dd>{pen(detail.total)}</dd></div></dl>
   </article>
   <aside className="artico-panel cashier-ticket-payments" aria-label={tr('Estados y pagos','Statuses and payments')}>
    <h2>{tr('Estado y pagos','Status and payments')}</h2>
    <dl className="cashier-ticket-facts">
     <div><dt>{tr('Estado del documento','Document status')}</dt><dd>{status(detail.status)}</dd></div>
     <div><dt>{tr('Pago en caja','Payment at the register')}</dt><dd>{detail.payments.length?tr('Registrado','Recorded'):tr('Sin pagos registrados','No payments recorded')}</dd></div>
    </dl>
    <h3>{tr('Desglose de pagos','Payment breakdown')}</h3>
    <ul>{detail.payments.map((payment,index)=><li key={index}><strong>{methods[payment.method]??payment.method}: {pen(payment.amount)}</strong>
     {payment.cashReceived!==null&&<span>{tr('Recibido','Received')}: {pen(payment.cashReceived)}</span>}
     {payment.change!==null&&<span>{tr('Vuelto','Change')}: {pen(payment.change)}</span>}
    </li>)}</ul>
   </aside>
  </div>}
 </section>;
}
