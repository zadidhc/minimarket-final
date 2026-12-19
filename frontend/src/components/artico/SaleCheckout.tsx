import {Feedback} from '../ui/Feedback';
import {apiFetch} from '../../network/browserConnection';
import {useEffect,useRef,useState} from 'react';
import {getLocale,t,formatBusinessTimestamp,formatNumber} from '../../i18n';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {ArticoButton,StatusBadge} from './Controls';
import {FormField} from '../ui/FormComponents';
import {ConfirmDialog} from '../ui/ConfirmDialog';

export type SaleCustomer={id:string;type:string;number:string;name:string};
export type SaleHead={id:string;number:string;status:'PENDIENTE'|'CANCELADA'|'COMPLETADA';customer:SaleCustomer|null;occurredAt:string;subtotal:string;vat:string;total:string};
export type SaleDetail=SaleHead&{
 cashShiftId?:string;
 items:{id:string;productId:string;code:string;name:string;unitOfMeasure:string;imageUrl?:string|null;quantity:string;unitPrice:string;unitDiscount:string;total:string}[];
 receipt:null|{id?:string;type:'BOLETA'|'FACTURA';series:string;number:string;date:string;status:string};
 payments:{method:string;amount:string;cashReceived:string|null;change:string|null}[];
};
export type CashTurn={shift:null|{id:string;registerId:string;branchId:string;status:string}};
export class SaleRequestError extends Error{
 constructor(message:string,readonly code?:string){super(message);}
}
export async function sendSale<T>(url:string,method:string,body?:unknown):Promise<T>{
 const r=await apiFetch(url,{method,headers:{...authHeader(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 if(r.status===401)notifySessionExpired();
 const data=await r.json();
 if(!r.ok)throw new SaleRequestError(data.error||'No se pudo completar la operación.',data.code);
 return data as T;
}

const methods=['EFECTIVO','YAPE','PLIN','TARJETA'] as const;
type Method=typeof methods[number];
type PaymentDraft={id:number;method:Method;amount:string;cashReceived:string;verified:boolean};
const methodLabels:Record<string,string>={EFECTIVO:'Efectivo',YAPE:'Yape',PLIN:'Plin',TARJETA:'Tarjeta'};
export const pen=(amount:string|number)=>new Intl.NumberFormat(getLocale()==='en'?'en-PE':'es-PE',{style:'currency',currency:'PEN'}).format(Number(amount));
const normalize=(v:string)=>v.trim().replace(',','.');
const moneyCents=(v:string)=>{
 const normalized=normalize(v);
 if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(normalized))return null;
 const [unit,dec='']=normalized.split('.');
 return Number(unit)*100+Number(dec.padEnd(2,'0'));
};
const centsText=(n:number)=>`${Math.trunc(n/100)}.${String(n%100).padStart(2,'0')}`;
function draftPayment(id:number,amount=''):PaymentDraft{
 return {id,method:'EFECTIVO',amount,cashReceived:amount,verified:false};
}

export function SaleCheckout({sale,busy,needsReview,onReload,onEdit,onCancel,onConfirm,error,onDirty}:{sale:SaleDetail;busy:boolean;needsReview:boolean;onReload:()=>void;onEdit:()=>void;onCancel:()=>void;
 onConfirm:(input:unknown)=>Promise<void>;error:string;onDirty?:(dirty:boolean)=>void}){
 const [receipt,setReceipt]=useState<'BOLETA'|'FACTURA'>('BOLETA');
 const [payments,setPayments]=useState<PaymentDraft[]>(()=>[draftPayment(1,sale.total)]);
 const [confirm,setConfirm]=useState(false),[message,setMessage]=useState(''),[attempted,setAttempted]=useState(false);
 const lastId=useRef(1),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>heading.current?.focus(),[]);
 useEffect(()=>{
  if(needsReview&&!busy){setConfirm(false);document.getElementById('sale-reload-draft')?.focus()}
 },[needsReview,busy]);
 const patch=(id:number,fields:Partial<PaymentDraft>)=>{
  setMessage('');
  setPayments(rows=>rows.map(row=>row.id===id?{...row,...fields}:row));
 };
 const amountError=(row:PaymentDraft)=>{const n=moneyCents(row.amount);return n===null||n<=0||n>9999999999?'Cada pago requiere un importe positivo de hasta dos decimales.':undefined};
 const cashError=(row:PaymentDraft)=>row.method==='EFECTIVO'&&((moneyCents(row.cashReceived)??-1)<(moneyCents(row.amount)??0)||(moneyCents(row.cashReceived)??0)>9999999999)?'El efectivo recibido debe cubrir el importe aplicado.':undefined;
 function addPayment(){
  // No generar IDs dentro del actualizador: StrictMode puede evaluarlo dos veces.
  onDirty?.(true);
  const id=++lastId.current;
  const next=draftPayment(id,applied<total?centsText(total-applied):'');
  setMessage('');
  setPayments(rows=>[...rows,next]);
  requestAnimationFrame(()=>document.getElementById('sale-method-'+id)?.focus());
 }
 const total=moneyCents(sale.total)??0, applied=payments.reduce((sum,row)=>sum+(moneyCents(row.amount)??0),0);
 function validate(){
  if(payments.some(amountError))return 'Cada pago requiere un importe positivo de hasta dos decimales.';
  if(applied!==total)return 'Los importes aplicados deben cubrir exactamente el total.';
  if(payments.some(cashError))return 'El efectivo recibido debe cubrir el importe aplicado.';
  if(payments.some(row=>row.method!=='EFECTIVO'&&!row.verified))return 'Confirma el cobro electrónico en el medio de pago antes de registrarlo.';
  if(receipt==='FACTURA'&&sale.customer?.type!=='RUC')return 'Una factura exige un cliente con RUC válido.';
  if(receipt==='BOLETA'&&total>70000&&!sale.customer)return 'Identifica al cliente para una boleta que supera S/ 700.';
  return '';
 }
 return <section className="artico-panel sale-checkout-panel">
  <div className="artico-panel-heading"><div><h2 ref={heading} tabIndex={-1} className="sale-cart-heading">{t('Cobro y comprobante')}</h2><p>{t('Venta')} #{sale.number} · {t('Borrador guardado')}</p></div></div>
  <div className="sale-payment-layout">
  <aside className="sale-payment-summary" aria-labelledby="sale-payment-summary-title"><h3 id="sale-payment-summary-title">{t('Resumen de la venta')}</h3>
  <ul className="sale-checkout-items">{sale.items.map(item=><li key={item.id}><span>{item.name} × {formatNumber(item.quantity,{maximumFractionDigits:3})}</span><strong>{pen(item.total)}</strong></li>)}</ul>
  <dl className="sale-checkout-totals"><div><dt>{t('Subtotal sin IGV')}</dt><dd>{pen(sale.subtotal)}</dd></div><div><dt>{t('IGV')}</dt><dd>{pen(sale.vat)}</dd></div><div><dt>{t('Total')}</dt><dd><strong>{pen(sale.total)}</strong></dd></div></dl>
  <p>{t('Cliente')}: {sale.customer?<>{sale.customer.name} · {sale.customer.type} {sale.customer.number}</>:t('Sin identificar')}</p>
  </aside>
  <div className="sale-payment-form" onChange={()=>onDirty?.(true)}>
  <FormField id="sale-receipt-type" label="Tipo de comprobante" required>{props=><select {...props} value={receipt} disabled={busy||needsReview} onChange={e=>{setMessage('');setReceipt(e.target.value as typeof receipt)}}><option value="BOLETA">{t('Boleta')}</option><option value="FACTURA">{t('Factura')}</option></select>}</FormField>
  <p className="sale-checkout-note">{t('Se registrará un comprobante interno pendiente, no una emisión electrónica.')}</p>
  <h3>{t('Pagos')}</h3>
  <p>{t('Registra pagos que ya verificaste fuera del sistema. El sistema no procesa cobros electrónicos.')}</p>
  {payments.map((p,i)=><fieldset key={p.id} className="sale-payment" disabled={busy||needsReview}>
   <legend>{t('Pago')} {i+1}</legend>
   <div className="sale-payment-fields">
    <FormField id={'sale-method-'+p.id} label="Medio de pago" required>{props=><select {...props} value={p.method} onChange={e=>patch(p.id,{method:e.target.value as Method,verified:false,cashReceived:''})}>{methods.map(v=><option key={v} value={v}>{t(methodLabels[v]!)}</option>)}</select>}</FormField>
    <FormField id={'sale-applied-'+p.id} label="Importe aplicado (PEN)" required error={attempted?amountError(p):undefined}>{props=><input {...props} type="text" inputMode="decimal" value={p.amount} onChange={e=>patch(p.id,{amount:e.target.value,verified:false})}/>}</FormField>
    {p.method==='EFECTIVO'?<FormField id={'sale-cash-'+p.id} label="Efectivo recibido (PEN)" required error={attempted?cashError(p):undefined}>{props=><input {...props} type="text" inputMode="decimal" value={p.cashReceived} onChange={e=>patch(p.id,{cashReceived:e.target.value})}/>}</FormField>:
      <label className="sale-verified"><input type="checkbox" checked={p.verified} onChange={e=>patch(p.id,{verified:e.target.checked})}/>{t('Verifiqué el cobro y su importe en el medio de pago.')}</label>}
   </div>
   {p.method==='EFECTIVO'&&<p>{t('Vuelto')}: {pen(Math.max(0,(moneyCents(p.cashReceived)??0)-(moneyCents(p.amount)??0))/100)}</p>}
   {payments.length>1&&<ArticoButton compact icon="delete" onClick={()=>{onDirty?.(true);setPayments(rows=>rows.filter(row=>row.id!==p.id))}}>{t('Quitar pago')} {i+1}</ArticoButton>}
  </fieldset>)}
  <div className="sale-checkout-actions">
   <ArticoButton compact icon="add" disabled={busy||needsReview||payments.length>=12} onClick={addPayment}>{t('Agregar pago')}</ArticoButton>
   <span role="status">{applied>total?t('Exceso aplicado'):t('Pendiente por cubrir')}: {pen(Math.abs(total-applied)/100)}</span>
  </div>
  {message&&<Feedback tone="error" title="Revisa los datos del cobro" detail={message}/>}
  {error&&<Feedback tone="error" title="Revisa el resultado de la venta" detail={error}/>}
  <div className="sale-checkout-actions">
   {needsReview&&<ArticoButton id="sale-reload-draft" disabled={busy} icon="refresh" onClick={onReload}>{t('Volver a cargar el borrador')}</ArticoButton>}
   <ArticoButton disabled={busy||needsReview} icon="edit" onClick={onEdit}>{t('Editar borrador')}</ArticoButton>
   <ArticoButton disabled={busy||needsReview} icon="delete" variant="danger" onClick={onCancel}>{t('Cancelar venta')}</ArticoButton>
   <ArticoButton disabled={busy||needsReview} icon="check" variant="primary" onClick={()=>{
    setAttempted(true);
    const issue=validate();setMessage(issue);
    if(!issue){setConfirm(true);return}
    const amount=payments.find(amountError),cash=payments.find(cashError);
    const id=amount?'sale-applied-'+amount.id:cash?'sale-cash-'+cash.id:null;
    if(id)requestAnimationFrame(()=>document.getElementById(id)?.focus());
   }}>{t('Confirmar venta')}</ArticoButton>
  </div>
  </div></div>
  <ConfirmDialog open={confirm} title="Confirmar venta" message={t('Se registrarán los pagos, se descontará el inventario y se guardará el comprobante interno. Esta acción no se puede deshacer.')}
    loading={busy} onCancel={()=>setConfirm(false)} onConfirm={()=>{setConfirm(false);void onConfirm({receiptType:receipt,itemIds:sale.items.map(item=>item.id),payments:payments.map(row=>row.method==='EFECTIVO'?
      {method:row.method,amount:normalize(row.amount),cashReceived:normalize(row.cashReceived)}:{method:row.method,amount:normalize(row.amount),verified:row.verified})})}}/>
 </section>;
}

export function SaleOutcome({sale,onBack,onHistory,onReceipt}:{sale:SaleDetail;onBack:()=>void;onHistory?:()=>void;onReceipt?:()=>void}){
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>heading.current?.focus(),[]);
 return <section className="artico-panel sale-checkout-panel">
  <h2 ref={heading} tabIndex={-1} className="sale-cart-heading">{t('Venta')} #{sale.number}</h2>
  <StatusBadge value={sale.status}/>
  <p>{formatBusinessTimestamp(sale.occurredAt)} · {t('Total')}: {pen(sale.total)}</p>
  <details className="sale-outcome-lines">
   <summary>{t('Resumen de la venta')}</summary>
   <p>{t('Cliente')}: {sale.customer?.name??t('Sin identificar')}</p>
   <ul className="sale-checkout-items">{sale.items.map(item=><li key={item.id}><span>{item.name} × {formatNumber(item.quantity,{maximumFractionDigits:3})}</span><strong>{pen(item.total)}</strong></li>)}</ul>
   <dl className="sale-checkout-totals"><div><dt>{t('Subtotal sin IGV')}</dt><dd>{pen(sale.subtotal)}</dd></div><div><dt>{t('IGV')}</dt><dd>{pen(sale.vat)}</dd></div><div><dt>{t('Total')}</dt><dd><strong>{pen(sale.total)}</strong></dd></div></dl>
  </details>
  {sale.receipt&&<div>
   <h3>{t('Comprobante interno')}</h3>
   <p>{t(sale.receipt.type==='FACTURA'?'Factura':'Boleta')} {sale.receipt.series}-{sale.receipt.number.padStart(8,'0')} · <StatusBadge value={sale.receipt.status}/></p>
   <p>{t('Documento interno. No acredita emisión electrónica.')}</p>
  </div>}
  {sale.payments.length>0&&<><h3>{t('Pagos')}</h3><ul>{sale.payments.map((p,i)=><li key={i}>{t(methodLabels[p.method]??p.method)}: {pen(p.amount)}{p.change!==null?' · '+t('Vuelto')+': '+pen(p.change):''}</li>)}</ul></>}
  <div className="sale-checkout-actions">
   {onReceipt&&<ArticoButton icon="receipt_long" variant="primary" onClick={onReceipt}>{t('Ver comprobante interno')}</ArticoButton>}
   <ArticoButton icon="add" variant={onReceipt?'secondary':'primary'} onClick={onBack}>{t('Nueva venta')}</ArticoButton>
   {onHistory&&<ArticoButton icon="list" onClick={onHistory}>{t('Volver a ventas')}</ArticoButton>}
  </div>
 </section>;
}
