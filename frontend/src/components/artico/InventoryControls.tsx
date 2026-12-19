import {Feedback} from '../ui/Feedback';
import {apiFetch, useWriteSuspended, useConnection} from '../../network/browserConnection';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {authHeader,loadSession,notifySessionExpired} from '../../auth/session';
import {formatBusinessTimestamp,formatCalendarDate,formatCurrency,formatNumber,t,useLocale} from '../../i18n';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {FormActions,FormField,FormPage} from '../ui/FormComponents';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {ArticoButton,SearchField} from './Controls';
import {EntryScrollTable} from './EntryScrollTable';
import './inventory-controls.css';

export const INVENTORY_MOVE_PATH='/inventario/movimiento';
const endpoint='/api/workspace/inventory';
type Operation='initial'|'count'|'expired'|'damaged';
type Lot={id:string;code:string;expirationDate:string;quantity:string};
type Product={id:string;code:string;name:string};
export type InventorySnapshot={id:string|null;code:string;name:string;category?:string;unitOfMeasure:string;tracked:boolean;active:boolean;stock:string;minimum:string;averageCost:string;today:string;lots:Lot[];version:{move:string;stock:string}};
type Snapshot=InventorySnapshot;
type Movement={id:string;occurredAt:string;actor:string;type:string;reason:string;quantity:string;unitCost:string;batchCode:string|null;expirationDate:string|null};
type History={snapshot:Snapshot;history:Movement[];next:string|null};
type Preview={operation:Operation;before:string;after:string;costBefore:string;costAfter:string;expected:Snapshot['version'];lines:{before:string;after:string;movementQuantity:string;batchId:string|null;newBatch?:{code:string;expirationDate:string}}[]};
type Input={productId:string;operation:Operation;unitCost?:string;quantity?:string;lots?:{code:string;expirationDate:string;quantity:string}[];lines?:{batchId:string|null;quantity:string}[]};
type DraftLine={key:number;code:string;expirationDate:string;qty:string;batchId:string};

const translations={
  es:{title:'Registrar movimiento de inventario',desc:'Confirma una apertura, un conteo físico o una merma en tu sucursal.',search:'Buscar producto',placeholder:'Código interno o nombre',product:'Producto',choose:'Selecciona una opción',operation:'Operación',initial:'Inventario inicial',count:'Ajuste por conteo físico',expired:'Merma por vencimiento',damaged:'Merma por rotura',quantity:'Cantidad',counted:'Cantidad física contada',withdraw:'Cantidad a retirar',unitCost:'Costo unitario de apertura',lot:'Lote',expiry:'Vencimiento',current:'Existencias actuales:',available:'Disponible:',add:'Agregar lote',remove:'Quitar lote',preview:'Revisar y confirmar',confirm:'Confirmar movimiento',saveBusy:'Registrando…',before:'Antes',after:'Después',cost:'Costo promedio',movementCost:'Costo del movimiento',saved:'Movimiento registrado. Las existencias ya se actualizaron.',noProducts:'No se encontraron productos activos.',noLots:'No hay lotes disponibles para esta operación.',pending:'Consultando…',invalid:'Ingresa una cantidad válida con hasta tres decimales. Las unidades requieren enteros.',invalidCost:'Ingresa un costo no negativo con hasta cuatro decimales.',formulaCount:'El ajuste será la diferencia entre la cantidad contada y la registrada.',formulaRemoval:'La cantidad indicada se restará de las existencias.',formulaInitial:'Solo se registra la apertura una vez. Las nuevas compras se registran en Recepción.',changed:'Los datos de inventario cambiaron. Consulta de nuevo y vuelve a revisar los datos.',failure:'No se pudo completar la operación de inventario.',leave:'Si sales, se perderán los cambios sin confirmar.',history:'Historial de movimientos',empty:'Todavía no hay movimientos para este producto.',more:'Cargar movimientos anteriores',date:'Fecha',type:'Tipo',reason:'Motivo',actor:'Responsable',noStock:'Agotado',low:'Stock bajo',soon:'Próximo a vencer',past:'Lote vencido',retry:'Reintentar',change:'Variación'},
  en:{title:'Record inventory movement',desc:'Confirm opening stock, a physical count or a write-off at your branch.',search:'Search products',placeholder:'Internal code or name',product:'Product',choose:'Select an option',operation:'Operation',initial:'Opening stock',count:'Physical count adjustment',expired:'Expiry write-off',damaged:'Damage write-off',quantity:'Quantity',counted:'Physical count',withdraw:'Quantity to remove',unitCost:'Opening unit cost',lot:'Batch',expiry:'Expiry date',current:'Current stock:',available:'Available:',add:'Add batch',remove:'Remove batch',preview:'Review and confirm',confirm:'Confirm movement',saveBusy:'Recording…',before:'Before',after:'After',cost:'Average cost',movementCost:'Movement cost',saved:'Movement recorded. Stock has been updated.',noProducts:'No active products found.',noLots:'No batches are available for this operation.',pending:'Loading…',invalid:'Enter a valid quantity with up to three decimals. Items sold by unit need whole numbers.',invalidCost:'Enter a nonnegative cost with up to four decimals.',formulaCount:'The adjustment equals the physical count minus the recorded stock.',formulaRemoval:'The quantity entered will be deducted from stock.',formulaInitial:'Opening stock can only be recorded once. Use Receiving for new purchases.',changed:'Inventory has changed. Reload and review the updated values.',failure:'The inventory operation could not be completed.',leave:'If you leave, unconfirmed changes will be lost.',history:'Movement history',empty:'There are no movements for this product yet.',more:'Load earlier movements',date:'Date',type:'Type',reason:'Reason',actor:'Recorded by',noStock:'Out of stock',low:'Low stock',soon:'Expiring soon',past:'Expired batch',retry:'Retry',change:'Change'},
} as const;
type Locale=keyof typeof translations;
const reasonNames:Record<string,readonly [string,string]>={
  INVENTARIO_INICIAL:['Inventario inicial','Opening stock'],DIFERENCIA_CONTEO:['Diferencia de conteo','Count difference'],
  MERMA_VENCIMIENTO:['Merma por vencimiento','Expiry write-off'],MERMA_ROTURA:['Merma por rotura','Damage write-off'],
  RECEPCION_MERCADERIA:['Recepción de mercadería','Stock receipt'],VENTA:['Venta','Sale'],TRANSFERENCIA:['Transferencia','Transfer'],
  ENTRADA:['Entrada','Inbound'],SALIDA:['Salida','Outbound'],AJUSTE:['Ajuste','Adjustment'],
};
const issues:Record<string,readonly [string,string]>={
  INVENTORY_INVALID_INPUT:['Completa los datos solicitados.','Complete the required fields.'],
  INVENTORY_INVALID_LOT:['Selecciona o registra un lote válido de este producto.','Select or register a valid batch for this product.'],
  INVENTORY_DUPLICATE_LOT:['No repitas el mismo lote.','Do not repeat a batch.'],
  INVENTORY_PRODUCT_UNAVAILABLE:['El producto dejó de estar disponible.','The product is no longer available.'],
  INVENTORY_PRODUCT_NOT_FOUND:['No se encontró el producto.','The product was not found.'],
  INVENTORY_LOT_BALANCE_MISMATCH:['El stock no coincide con la suma de lotes. Solicita una revisión antes de operar.','Stock does not match the total batch balance. Request a review before continuing.'],
  INVENTORY_ALREADY_INITIALIZED:['El producto ya tuvo movimientos. Usa conteo físico o Recepción según corresponda.','The product already has movements. Use a physical count or Receiving instead.'],
  INVENTORY_NOT_INITIALIZED:['Primero registra las existencias iniciales.','Record opening stock first.'],
  INVENTORY_INSUFFICIENT_STOCK:['No hay suficiente stock para la merma.','There is not enough stock for this write-off.'],
  INVENTORY_STOCK_LIMIT:['El saldo superaría el máximo permitido.','The resulting quantity exceeds the stock limit.'],
  INVENTORY_LOT_NOT_EXPIRED:['Selecciona un lote cuya fecha de vencimiento ya pasó.','Select a batch whose expiry date has passed.'],
  INVENTORY_NO_DIFFERENCE:['El conteo coincide con el registro. No se requiere ajuste.','The count matches recorded stock. No adjustment is needed.'],
};
const local=(dict:Record<string,readonly [string,string]>,value:string,locale:Locale)=>dict[value]?.[locale==='es'?0:1];
const errorMessage=(error:string,locale:Locale)=>error==='INVENTORY_STALE_PREVIEW'?translations[locale].changed:error==='INVENTORY_INVALID_QUANTITY'?translations[locale].invalid:local(issues,error,locale)??translations[locale].failure;
const fault=(e:unknown)=>e instanceof Error?e.message:'';
const emptyLine={code:'',expirationDate:'',qty:'',batchId:''};
const normalize=(text:string)=>text.trim().replace(',','.');
const qtyFormat=(text:string)=>formatNumber(text,{maximumFractionDigits:3});
const datePlus=(day:string,days:number)=>{
  const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
};
const actions=['initial','count','expired','damaged'] as const;

async function api<T>(path:string,json?:unknown):Promise<T>{
  const r=await apiFetch(endpoint+path,{headers:{...authHeader(),...(json?{'Content-Type':'application/json'}:{})},
    ...(json?{method:'POST',body:JSON.stringify(json)}:{})});
  if(r.status===401)notifySessionExpired();
  const result=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(result?.error??'');
  return result as T;
}

export function InventoryMovementLink({navigate}:{navigate:(path:string)=>void}){
  const l=translations[useLocale()];
  const user=loadSession()?.user;
  if(!user?.permissions?.includes('inventory:write')||!['ADMINISTRADOR','ALMACENERO'].includes(user.role))return null;
  return <ArticoButton variant="primary" icon="add" onClick={()=>navigate(INVENTORY_MOVE_PATH)}>{l.title}</ArticoButton>;
}

export function InventoryAlerts({stock,minimum,expired,expiring}:{stock:unknown;minimum:unknown;expired?:unknown;expiring?:unknown}){
  const l=translations[useLocale()];
  return <span className="inventory-alert-tags">
    {Number(stock)===0?<span className="artico-status warn">{l.noStock}</span>:Number(stock)<=Number(minimum)?<span className="artico-status warn">{l.low}</span>:null}
    {expired===true&&<span className="artico-status bad">{l.past}</span>}
    {expiring===true&&<span className="artico-status warn">{l.soon}</span>}
  </span>;
}

export function InventoryHistory({productId,renderSummary}:{productId:string;renderSummary?:(snapshot:Snapshot)=>ReactNode}){
  const locale=useLocale(),l=translations[locale];
  const [data,setData]=useState<History|null>(null),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;setData(null);setError(null);
    api<History>('/'+productId+'/control').then(v=>active&&setData(v)).catch(e=>active&&setError(fault(e)));
    return()=>{active=false};
  },[productId,reload]);
  const more=async()=>{
    if(!data?.next||busy)return;setBusy(true);setError(null);
    try{const next=await api<History>('/'+productId+'/control?before='+data.next);setData(old=>old?{...next,history:[...old.history,...next.history]}:next);}
    catch(e){setError(fault(e));}finally{setBusy(false);}
  };
  if(data&&!data.snapshot.active&&!data.snapshot.id) {
    return <p className="alert" role="alert">{t('No se encontró el producto en tu sucursal.')}</p>;
  }
  return <>
   {data&&renderSummary?.(data.snapshot)}
   <section className="artico-panel standard-form-surface inventory-control" aria-labelledby="inventory-history-title">
    <h2 id="inventory-history-title">{l.history}</h2>
    {error!==null&&<><p className="alert" role="alert">{errorMessage(error,locale)}</p><ArticoButton onClick={()=>setReload(v=>v+1)}>{l.retry}</ArticoButton></>}
    {data===null&&error===null&&<p role="status">{l.pending}</p>}
    {data&&<>
      <InventoryAlerts stock={data.snapshot.stock} minimum={data.snapshot.minimum}
        expired={data.snapshot.lots.some(b=>Number(b.quantity)>0&&b.expirationDate<data.snapshot.today)}
        expiring={data.snapshot.lots.some(b=>Number(b.quantity)>0&&b.expirationDate>=data.snapshot.today&&b.expirationDate<=datePlus(data.snapshot.today,7))}/>
      {data.history.length===0?<p>{l.empty}</p>:<EntryScrollTable labelledBy="inventory-history-title">
        <table><thead><tr><th scope="col">{l.date}</th><th scope="col">{l.type}</th><th scope="col">{l.reason}</th><th scope="col">{l.lot}</th><th scope="col">{l.quantity}</th><th scope="col">{l.movementCost}</th><th scope="col">{l.actor}</th></tr></thead>
        <tbody>{data.history.map(row=><tr key={row.id}><td>{formatBusinessTimestamp(row.occurredAt)}</td>
          <td>{local(reasonNames,row.type,locale)??row.type}</td><th scope="row">{local(reasonNames,row.reason,locale)??row.reason}</th>
          <td>{row.batchCode??'—'}{row.expirationDate&&<small className="inventory-block">{formatCalendarDate(row.expirationDate)}</small>}</td>
          <td>{qtyFormat(row.quantity)}</td><td>{formatCurrency(row.unitCost,4)}</td><td>{row.actor}</td></tr>)}</tbody></table>
      </EntryScrollTable>}
      {data.next&&<ArticoButton className="inventory-more" onClick={()=>void more()} disabled={busy}>{busy?l.pending:l.more}</ArticoButton>}
    </>}
   </section>
  </>;
}

export function InventoryMovementPage({navigate}:{navigate:(path:string)=>void}){
  const suspended=useWriteSuspended(endpoint);
  const {online}=useConnection();
  const locale=useLocale(),l=translations[locale];
  const [query,setQuery]=useState(''),[catalog,setCatalog]=useState<Product[]|null>(null),[product,setProduct]=useState<Product|null>(null);
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[operation,setOperation]=useState<Operation|''>('');
  const [cost,setCost]=useState(''),[lines,setLines]=useState<DraftLine[]>([{key:1,...emptyLine}]),[reload,setReload]=useState(0);
  const [error,setError]=useState<string|null>(null),[fieldErrors,setFieldErrors]=useState<Record<string,'qty'|'cost'>>({});
  const [busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[discard,setDiscard]=useState(false);
  const [pending,setPending]=useState<{plan:Preview;input:Input}|null>(null),[saved,setSaved]=useState<Preview|null>(null);
  const sequence=useRef(1),mutating=useRef(false);
  const fresh=()=>[{key:++sequence.current,...emptyLine}];
  useBeforeUnload(dirty,()=>setDirty(false));
  useEffect(()=>{
    let alive=true;
    const timer=setTimeout(()=>api<Product[]>('/movements/catalog?q='+encodeURIComponent(query)).then(v=>alive&&setCatalog(v)).catch(e=>{if(alive){setError(fault(e));setCatalog([]);}}),180);
    return()=>{alive=false;clearTimeout(timer);};
  },[query,reload]);
  const selected=product?.id;
  useEffect(()=>{
    if(!selected)return;
    let alive=true;
    api<History>('/'+selected+'/control').then(v=>alive&&setSnapshot(v.snapshot)).catch(e=>alive&&setError(fault(e)));
    return()=>{alive=false};
  },[selected,reload]);
  const pick=(id:string)=>{
    setProduct(catalog?.find(p=>p.id===id)??null);setSnapshot(null);setOperation('');setLines(fresh());setCost('');
    setError(null);setSaved(null);setFieldErrors({});setDirty(false);
  };
  const editLine=(key:number,patch:Partial<DraftLine>)=>{setLines(all=>all.map(line=>line.key===key?{...line,...patch}:line));setDirty(true);setFieldErrors({});};
  const leave=()=>{setDirty(false);navigate('/inventario');};
  const back=()=>dirty?setDiscard(true):leave();
  const openPreview=async(event:FormEvent)=>{
    event.preventDefault();
    if(!online||mutating.current||!snapshot||!operation||!product)return;
    const errors:typeof fieldErrors={};
    for(const line of lines){
      const q=normalize(line.qty), n=Number(q);
      if(!/^\d{1,4}(?:\.\d{1,3})?$/.test(q)||(operation!=='count'&&n<=0)||(snapshot.unitOfMeasure==='NIU'&&!Number.isInteger(n)))errors['inventory-qty-'+line.key]='qty';
    }
    if(operation==='initial'&&!/^\d{1,10}(?:\.\d{1,4})?$/.test(normalize(cost)))errors['inventory-cost']='cost';
    setFieldErrors(errors);setError(null);
    if(Object.keys(errors).length){requestAnimationFrame(()=>document.getElementById(Object.keys(errors)[0]!)?.focus());return;}
    const input:Input=operation==='initial'
      ?{productId:product.id,operation,unitCost:normalize(cost),...(snapshot.tracked?{lots:lines.map(x=>({code:x.code,expirationDate:x.expirationDate,quantity:normalize(x.qty)}))}:{quantity:normalize(lines[0]?.qty??'')})}
      :{productId:product.id,operation,lines:lines.map(x=>({batchId:x.batchId||null,quantity:normalize(x.qty)}))};
    mutating.current=true;setBusy(true);
    try{setPending({input,plan:await api<Preview>('/movements/preview',input)});}
    catch(e){setError(fault(e));}
    finally{mutating.current=false;setBusy(false);}
  };
  const apply=async()=>{
    if(!pending||suspended||mutating.current)return;
    mutating.current=true;setBusy(true);setError(null);
    try{
      const outcome=await api<{plan:Preview}>('/movements',{...pending.input,expected:pending.plan.expected});
      setSaved(outcome.plan);setDirty(false);setOperation('');setLines(fresh());setCost('');setReload(v=>v+1);
    }catch(e){setError(fault(e));if(fault(e)==='INVENTORY_STALE_PREVIEW')setReload(v=>v+1);}
    finally{setPending(null);mutating.current=false;setBusy(false);}
  };
  const eligible=snapshot?.lots.filter(lot=>operation==='expired'?(lot.expirationDate<snapshot.today&&Number(lot.quantity)>0):operation==='damaged'?Number(lot.quantity)>0:true)??[];
  const canInitial=snapshot?.version.move==='0'&&Number(snapshot?.stock)===0;
  const blocked=Boolean(snapshot?.tracked&&operation&&operation!=='initial'&&!eligible.length);
  const shownOptions=product&&!catalog?.some(x=>x.id===product.id)?[product,...(catalog??[])]:catalog??[];
  return <FormPage className="inventory-control" title={l.title} description={l.desc} back onBack={back} busy={busy}>
    {saved&&<Feedback tone="success" title="Movimiento registrado" detail={<>{l.saved} {l.before}: {qtyFormat(saved.before)}. {l.after}: {qtyFormat(saved.after)}.</>}/>}
    {error!==null&&<Feedback tone="error" title="Revisa el movimiento de inventario" detail={errorMessage(error,locale)}/>}
    <form onSubmit={event=>void openPreview(event)} aria-busy={busy}>
      <div className="inventory-form-grid">
        <SearchField label={l.search} placeholder={l.placeholder} value={query} onChange={v=>{setQuery(v);setCatalog(null);}}/>
        <FormField id="inventory-product" label={l.product} required><select value={selected??''} onChange={e=>pick(e.target.value)} disabled={busy}>
          <option value="">{l.choose}</option>{shownOptions.map(row=><option key={row.id} value={row.id}>{row.name} ({row.code})</option>)}
        </select></FormField>
      </div>
      {catalog===null&&<p role="status">{l.pending}</p>}
      {catalog?.length===0&&<p>{l.noProducts}</p>}
      {selected&&snapshot===null&&error===null&&<p role="status">{l.pending}</p>}
      {snapshot&&snapshot.active&&<>
        <p>{l.current} <strong>{qtyFormat(snapshot.stock)}</strong></p>
        <FormField id="inventory-operation" label={l.operation} required><select value={operation} onChange={e=>{
          setOperation(e.target.value as Operation|'');setLines(fresh());setCost('');setDirty(Boolean(e.target.value));setError(null);setSaved(null);setFieldErrors({});
        }} disabled={busy}>
          <option value="">{l.choose}</option>{actions.filter(a=>a==='initial'?canInitial:!!snapshot.id&&(a!=='expired'||snapshot.tracked)).map(op=><option key={op} value={op}>{l[op]}</option>)}
        </select></FormField>
      </>}
      {snapshot&&operation&&<>
        <p>{operation==='count'?l.formulaCount:operation==='initial'?l.formulaInitial:l.formulaRemoval}</p>
        {operation==='initial'&&<FormField id="inventory-cost" label={l.unitCost} required error={fieldErrors['inventory-cost']?l.invalidCost:undefined}>
          <input inputMode="decimal" value={cost} maxLength={15} disabled={busy} onChange={e=>{setCost(e.target.value);setDirty(true);setFieldErrors({});}}/>
        </FormField>}
        {blocked&&<Feedback tone="warning" title="No hay lotes disponibles" detail={l.noLots}/>}
        {!blocked&&lines.map((line,index)=>{
          const qtyId='inventory-qty-'+line.key, lot=eligible.find(b=>b.id===line.batchId);
          return <fieldset key={line.key} className="artico-panel inventory-movement-line" disabled={busy}>
            <legend>{snapshot.tracked?l.lot+' '+(index+1):l[operation]}</legend>
            <div className="inventory-form-grid">
              {snapshot.tracked&&(operation==='initial'?<>
                <FormField id={'inventory-lot-code-'+line.key} label={l.lot} required><input value={line.code} maxLength={100} onChange={e=>editLine(line.key,{code:e.target.value})}/></FormField>
                <FormField id={'inventory-date-'+line.key} label={l.expiry} required><input type="date" value={line.expirationDate} onChange={e=>editLine(line.key,{expirationDate:e.target.value})}/></FormField>
              </>:<FormField id={'inventory-lot-id-'+line.key} label={l.lot} required><select value={line.batchId} onChange={e=>editLine(line.key,{batchId:e.target.value})}>
                <option value="">{l.choose}</option>{eligible.map(b=><option key={b.id} value={b.id}>{b.code} · {formatCalendarDate(b.expirationDate)} · {qtyFormat(b.quantity)}</option>)}
              </select></FormField>)}
              <FormField id={qtyId} label={operation==='count'?l.counted:operation==='initial'?l.quantity:l.withdraw} required
                hint={lot?l.available+' '+qtyFormat(lot.quantity):undefined} error={fieldErrors[qtyId]?l.invalid:undefined}>
                <input value={line.qty} inputMode="decimal" maxLength={8} onChange={e=>editLine(line.key,{qty:e.target.value})}/>
              </FormField>
            </div>
            {lines.length>1&&<ArticoButton className="inventory-more" icon="remove" aria-label={l.remove+' '+(index+1)}
              onClick={()=>{setLines(rows=>rows.filter(x=>x.key!==line.key));setDirty(true);}}>{l.remove}</ArticoButton>}
          </fieldset>;
        })}
        {snapshot.tracked&&!blocked&&<ArticoButton icon="add" disabled={busy||lines.length>=50||(operation!=='initial'&&lines.length>=eligible.length)}
          onClick={()=>{const key=++sequence.current;setLines(rows=>[...rows,{key,...emptyLine}]);setDirty(true);
            requestAnimationFrame(()=>document.getElementById((operation==='initial'?'inventory-lot-code-':'inventory-lot-id-')+key)?.focus());}}>{l.add}</ArticoButton>}
      </>}
      <FormActions onCancel={back} submitLabel={l.preview} readOnlySubmit busy={busy} submitDisabled={!operation||!snapshot||blocked}/>
    </form>
    <ConfirmDialog open={discard} title={t('Descartar cambios')} message={l.leave} confirmLabel={t('Descartar')} variant="warning"
      onConfirm={leave} onCancel={()=>setDiscard(false)}/>
    <ConfirmDialog open={pending!==null} title={l.confirm} confirmLabel={l.confirm} loading={busy} confirmDisabled={suspended} variant="warning"
      message={pending&&<>{l[pending.plan.operation]}. {l.before}: {qtyFormat(pending.plan.before)}. {l.after}: {qtyFormat(pending.plan.after)}.
        {' '}{l.cost}: {formatCurrency(pending.plan.costAfter,4)}.
        <ul className="inventory-preview-list">{pending.plan.lines.map((row,index)=>{
          const lot=snapshot?.lots.find(x=>x.id===row.batchId);
          return <li key={index}>{lot?.code??row.newBatch?.code??l.quantity}. {l.before}: {qtyFormat(row.before)}. {l.after}: {qtyFormat(row.after)}.</li>;
        })}</ul></>}
      onConfirm={()=>void apply()} onCancel={()=>{if(!busy)setPending(null);}}/>
  </FormPage>;
}
