import {Feedback} from '../ui/Feedback';
import {apiFetch, connection, useConnection, useWriteSuspended} from '../../network/browserConnection';
import {FormField as Field,FormActions,FormPage} from '../ui/FormComponents';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {useFieldValidation} from './useFieldValidation';
import {t,useLocale,formatCurrency,formatNumber,formatCalendarDate} from '../../i18n';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {ArticoButton,StatusBadge, SearchField, ResponsiveFilters } from './Controls';
import {Symbol} from './ArticoShell';
import {OperationDialog} from '../ui/OperationDialog';
import {Title,readApi} from './Management';
import {ProductIdentifiers} from './ProductPresentation';
import {EntryScrollTable} from './EntryScrollTable';
import './receiving.css';

/* Entradas de mercadería (CU-04 · almacenero), según los prototipos de las Figuras 43 a 46:
   listado, Paso 1 (registro), Paso 2 (revisión y confirmación) y detalle de solo lectura.
   La interfaz presenta y valida formatos; las reglas, el stock y el costo promedio se aplican en el backend. */

type Impact={stockBefore:string;stockAfter:string;costBefore:string;costAfter:string};
type Summary={id:string;receivedAt:string;confirmedAt:string|null;supplierName:string;supplierRuc:string;documentType:string|null;documentNumber:string|null;userName:string;branchName:string;status:string;itemCount:number;total:string};
type Line={id:string;productId:string;productCode:string;productName:string;unitOfMeasure:string;quantity:string;unitCost:string;subtotal:string;batchCode:string|null;expirationDate:string|null;impact?:Impact};
type Movement={productCode:string;productName:string;reason:string;quantity:string}&Impact;
type Detail=Summary&{supplierId:string;notes:string|null;items:Line[];movements?:Movement[]};
type Supplier={id:string;ruc:string;legalName:string};
type Product={id:string;code:string;name:string;categoryName:string;unitOfMeasure:string;tracksExpiration:boolean;status:string;stock:string;averageCost:string};
type Draft={productId:string;quantity:string;unitCost:string;batchCode:string;expirationDate:string};

export const ENTRIES_PATH='/entradas';
export const isReceiptPath=(path:string)=>path===ENTRIES_PATH||path===ENTRIES_PATH+'/nueva'||/^\/entradas\/\d+(\/editar)?$/.test(path);

const DOCUMENT_TYPES:[string,string][]=[['GUIA_REMISION','Guía'],['FACTURA','Factura'],['BOLETA','Boleta'],['OTRO','Otro']];

/** Código visible de la entrada: ENT-AAAA-NNNN (año de registro en Lima + número interno). */
export function entryCode(id:string,receivedAt?:string){
  const year=receivedAt?new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'America/Lima'}).format(new Date(receivedAt)):String(new Date().getFullYear());
  return `ENT-${year}-${id.padStart(4,'0')}`;
}
const stamp=(value:string)=>new Intl.DateTimeFormat('es-PE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Lima'}).format(new Date(value)).replace(',','');
const unit=(u:string)=>u==='NIU'?t('un.'):u;
const qty=(value:unknown,u:string)=>formatNumber(value)+' '+unit(u);
const money=(value:unknown,digits=2)=>formatCurrency(value,digits);
/** Costo unitario: 2 decimales salvo que tenga más precisión (hasta 4, como numeric(7,4)). */
const cost=(value:string)=>money(value,/\.\d{2}[1-9]|\.\d{3}[1-9]/.test(value)?4:2);
const decimals=(value:string)=>(value.split('.')[1]??'').length;
const message=(e:unknown)=>e instanceof Error?e.message:'No se pudo completar la operación.';

async function sendApi<T>(url:string,method:'POST'|'PUT',body?:unknown):Promise<T>{
  const response=await apiFetch(url,{method,headers:{...authHeader(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(response.status===401)notifySessionExpired();
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'No se pudo completar la operación (HTTP '+response.status+').');
  return result as T;
}

/** Enrutador del módulo: /entradas, /entradas/nueva, /entradas/:id y /entradas/:id/editar. */
export function ReceivingPage({path,navigate,branchName}:{path:string;navigate:(path:string)=>void;branchName:string}){
  useLocale();
  const [flash,setFlash]=useState('');
  const [query,setQuery]=useState(''),[status,setStatus]=useState(''),[page,setPage]=useState(1);
  const go=(target:string,notice='')=>{setFlash(notice);navigate(target)};
  const edit=/^\/entradas\/(\d+)\/editar$/.exec(path)?.[1];
  if(path===ENTRIES_PATH+'/nueva'||edit)return <EntryForm key={edit??'new'} id={edit} navigate={go} branchName={branchName}/>;
  const id=/^\/entradas\/(\d+)$/.exec(path)?.[1];
  if(id)return <EntryDetail id={id} navigate={go} flash={flash} clearFlash={()=>setFlash('')}/>;
  return <EntryList navigate={go} flash={flash} clearFlash={()=>setFlash('')}
    filters={{query,status,page,setQuery,setStatus,setPage}}/>;
}

function ChangeArrow(){
  return <>{' '}<span aria-hidden="true">→</span><span className="sr-only">{t("pasa a")}</span>{' '}</>;
}

function Notice({text,onClose,title="Borrador guardado"}:{text:string;onClose:()=>void;title?:string}){
  if(!text)return null;
  return <Feedback tone="success" title={title} detail={text}
    actions={<button type="button" className="artico-text-button" onClick={onClose} aria-label={t("Cerrar mensaje")}><Symbol name="close"/></button>}/>;
}
function Stepper({step}:{step:1|2}){
  return <ol className="entry-stepper" aria-label={t("Pasos de la entrada")}>
    <li className={step===1?'current':'done'} aria-current={step===1?'step':undefined}><span className="entry-step-marker" aria-hidden="true">{step===1?'1':<Symbol name="check"/>}</span><span className="entry-step-label">{t("Proveedor y productos")}</span></li>
    <li className="entry-step-line" aria-hidden="true"/>
    <li className={step===2?'current':''} aria-current={step===2?'step':undefined}><span className="entry-step-marker" aria-hidden="true">2</span><span className="entry-step-label">{t("Revisión y confirmación")}</span></li>
  </ol>;
}
function StepHeader({step,title}:{step:1|2;title:string}){
  return <section className="artico-panel entry-step-header"><h2>{t(title)}</h2><Stepper step={step}/></section>;
}
function SummaryCard({items}:{items:{label:string;value:ReactNode;big?:boolean}[]}){
  return <section className="artico-panel entry-summary">{items.map(i=><div key={i.label}><span>{t(i.label)}</span><strong className={i.big?'entry-big':''}>{i.value}</strong></div>)}</section>;
}
const docText=(r:{documentType:string|null;documentNumber:string|null})=>r.documentNumber?<span className="entry-mono">{r.documentNumber}</span>:<span>{t("Sin documento")}</span>;
const BatchCell=({code,expirationDate}:{code:string|null;expirationDate:string|null})=>code?<div className="entry-batch-summary"><strong>{code}</strong><small className="entry-muted">{formatCalendarDate(expirationDate)}</small></div>:<span className="entry-muted">{t("No aplica")}</span>;
const ProductCell=({name,code}:{name:string;code:string})=><><strong>{name}</strong><ProductIdentifiers code={code}/></>;

/* ---------------------------- Listado (Figura 43) ---------------------------- */
type EntryFilters={query:string;status:string;page:number;setQuery:(value:string)=>void;setStatus:(value:string)=>void;setPage:(value:number)=>void};
function EntryList({navigate,flash,clearFlash,filters}:{navigate:(p:string,n?:string)=>void;flash:string;clearFlash:()=>void;filters:EntryFilters}){
  const {query,status,page,setQuery,setStatus,setPage}=filters;
  const filtered=Boolean(query.trim()||status);
  const clearFilters=()=>{setQuery('');setStatus('');setPage(1)};
  const reviewPath=(id:string)=>ENTRIES_PATH+'/'+id;
  const [data,setData]=useState<{items:Summary[];total:number}>({items:[],total:0});
  const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError('');
    const timer=setTimeout(()=>{
      readApi<{items:Summary[];total:number}>(`/api/stock-receipts?page=${page}&pageSize=10&status=${encodeURIComponent(status)}&q=${encodeURIComponent(query.trim())}`)
        .then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(message(e))}).finally(()=>{if(active)setLoading(false)});
    },query?250:0);
    return()=>{active=false;clearTimeout(timer)};
  },[query,status,page,retry]);
  const pages=Math.max(1,Math.ceil(data.total/10));
  return <>
    <Title title="Entradas de mercadería" text="Historial de ingresos por compra, entradas pendientes y recepción confirmada." action={<ArticoButton variant="primary" icon="add" onClick={()=>navigate(ENTRIES_PATH+'/nueva')}>{t("Nueva entrada")}</ArticoButton>}/>
    <Notice text={flash} onClose={clearFlash}/>
    <ResponsiveFilters className="artico-filters entry-filters" active={filtered}>
      <SearchField label="Buscar entrada" value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Buscar por N.° entrada, proveedor o documento…"/>
      <label><span className="sr-only">{t("Estado")}</span><select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}} aria-label={t("Filtrar por estado")}><option value="">{t("Estado: Todos")}</option><option value="PENDIENTE">{t("PENDIENTE")}</option><option value="RECIBIDA">{t("RECIBIDA")}</option><option value="ANULADA">{t("ANULADA")}</option></select></label>
      {filtered&&<ArticoButton compact onClick={clearFilters}>{t('Limpiar filtros')}</ArticoButton>}
    </ResponsiveFilters>
    {error?<Feedback tone="error" title="Consulta de entradas interrumpida" detail={error} actions={<ArticoButton onClick={()=>setRetry(v=>v+1)}>{t("Reintentar")}</ArticoButton>}/>
    :loading?<div className="loading-state" role="status">{t("Consultando entradas…")}</div>
    :!data.items.length?<Feedback tone="info"
      title={filtered?'Sin resultados para estos filtros.':'Aún no hay entradas registradas en tu sucursal.'}
      detail={filtered?'Prueba con otros términos o limpia los filtros.':'Usa Nueva entrada para empezar a registrar mercadería.'}
      actions={filtered
        ?<ArticoButton onClick={clearFilters}>{t('Limpiar filtros')}</ArticoButton>
        :undefined}/>
    :<div className="artico-table entry-table entry-cards"><table>
      <thead><tr><th scope="col">{t("N.° entrada")}</th><th scope="col">{t("Proveedor")}</th><th scope="col">{t("Sucursal")}</th><th scope="col">{t("Fecha")}</th><th scope="col">{t("Documento")}</th><th scope="col" className="entry-num">{t("Total")}</th><th scope="col">{t("Estado")}</th><th scope="col" className="entry-actions-heading">{t("Acciones")}</th></tr></thead>
      <tbody>{data.items.map(r=>{const code=entryCode(r.id,r.receivedAt);const pending=r.status==='PENDIENTE';return <tr key={r.id}>
        <td><strong className="entry-mono">{code}</strong></td><td data-label={t("Proveedor")}><strong>{r.supplierName}</strong></td><td data-label={t("Sucursal")}>{r.branchName}</td>
        <td data-label={t("Fecha")} className="entry-mono">{stamp(r.receivedAt)}</td><td data-label={t("Documento")}>{docText(r)}</td><td data-label={t("Total")} className="entry-num entry-mono"><strong>{money(r.total)}</strong></td>
        <td><StatusBadge value={r.status}/></td>
        <td className="entry-actions"><div>
          {pending&&<ArticoButton compact icon="edit" aria-label={t("Editar entrada")+' '+code} onClick={()=>navigate(reviewPath(r.id)+'/editar')}>{t('Editar')}</ArticoButton>}
          <ArticoButton compact icon={pending?'fact_check':'visibility'}
            aria-label={t(pending?'Revisar y confirmar':'Ver detalle')+' '+code}
            onClick={()=>navigate(reviewPath(r.id))}>{t(pending?'Revisar':'Ver detalle')}</ArticoButton>
        </div>
        </td></tr>})}</tbody>
    </table></div>}
    {!loading&&!error&&data.total>10&&<nav className="artico-pagination" aria-label={t('Páginas de entradas')}><ArticoButton compact disabled={page<=1} onClick={()=>setPage(page-1)}>{t("Anterior")}</ArticoButton><span>{t("Página")} {formatNumber(page)} / {formatNumber(pages)}</span><ArticoButton compact disabled={page>=pages} onClick={()=>setPage(page+1)}>{t("Siguiente")}</ArticoButton></nav>}
    {!loading&&!error&&data.total>0&&<p className="report-result-count" role="status">{formatNumber(data.total)} {t("registros")}</p>}
  </>;
}

/* ------------------- Paso 1: registro de mercadería (Figura 44) ------------------- */
function lineErrors(line:Draft,tracksExpiration:boolean){
  const e:Partial<Record<keyof Draft,string>>={};
  const q=Number(line.quantity);
  if(!line.quantity.trim())e.quantity='Ingresa la cantidad.';
  else if(!/^\d+(?:\.\d+)?$/.test(line.quantity.trim())||!Number.isFinite(q)||q<=0||q>9999.999||decimals(line.quantity)>3)e.quantity='Mayor que 0 y hasta 3 decimales.';
  const c=Number(line.unitCost);
  if(!line.unitCost.trim())e.unitCost='Ingresa el costo.';
  else if(!/^\d+(?:\.\d+)?$/.test(line.unitCost.trim())||!Number.isFinite(c)||c<0||c>999.9999||decimals(line.unitCost)>4)e.unitCost='De 0 a 999.9999 (4 decimales).';
  if(tracksExpiration){
    if(!line.batchCode.trim())e.batchCode='Ingresa el código de lote.';
    else if(line.batchCode.trim().length>100)e.batchCode='El código de lote admite hasta 100 caracteres.';
    if(!line.expirationDate)e.expirationDate='Ingresa la fecha de vencimiento.';
    else {
      const date=new Date(line.expirationDate+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(line.expirationDate)||line.expirationDate.startsWith('0000-')||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==line.expirationDate)e.expirationDate='Fecha de vencimiento inválida.';
    }
  }
  return e;
}

function EntryForm({id,navigate,branchName}:{id?:string;navigate:(p:string,n?:string)=>void;branchName:string}){
  const suspended=useWriteSuspended('/api/stock-receipts');
  const [options,setOptions]=useState<{suppliers:Supplier[];products:Product[]}|null>(null);
  const [loadError,setLoadError]=useState('');const [retry,setRetry]=useState(0);
  const [supplierId,setSupplierId]=useState('');const [documentType,setDocumentType]=useState('GUIA_REMISION');const [documentNumber,setDocumentNumber]=useState('');
  const [picker,setPicker]=useState('');const [lines,setLines]=useState<Draft[]>([]);
  const [busy,setBusy]=useState<''|'draft'|'review'>('');const [error,setError]=useState('');
  const [leave,setLeave]=useState<string|null>(null);const [initial,setInitial]=useState('');const [code,setCode]=useState(id?entryCode(id):'');const [branch,setBranch]=useState(branchName);
  useEffect(()=>{
    let active=true;setLoadError('');
    Promise.all([readApi<{suppliers:Supplier[];products:Product[]}>('/api/stock-receipts/options'),id?readApi<Detail>('/api/stock-receipts/'+id):Promise.resolve(null)]).then(([o,d])=>{
      if(!active)return;
      if(d&&d.status!=='PENDIENTE'){navigate(ENTRIES_PATH+'/'+d.id);return}
      setOptions(o);
      if(d){
        const next={supplierId:d.supplierId,documentType:d.documentType??'',documentNumber:d.documentNumber??'',lines:d.items.map(i=>({productId:i.productId,quantity:String(Number(i.quantity)),unitCost:String(Number(i.unitCost)),batchCode:i.batchCode??'',expirationDate:i.expirationDate??''}))};
        setSupplierId(next.supplierId);setDocumentType(next.documentType);setDocumentNumber(next.documentNumber);setLines(next.lines);setInitial(JSON.stringify(next));setCode(entryCode(d.id,d.receivedAt));setBranch(d.branchName);
      }else setInitial(JSON.stringify({supplierId:'',documentType:'GUIA_REMISION',documentNumber:'',lines:[]}));
    }).catch(e=>{if(active)setLoadError(message(e))});
    return()=>{active=false};
  },[id,retry]);
  const products=useMemo(()=>new Map((options?.products??[]).map(p=>[p.id,p])),[options]);
  const errors=lines.map(line=>lineErrors(line,Boolean(products.get(line.productId)?.tracksExpiration)));
  const head={supplierId:supplierId?'':'Selecciona el proveedor.',documentNumber:documentType&&!documentNumber.trim()?'Ingresa el número del documento.':'',lines:lines.length?'':'Agrega al menos un producto del catálogo.'};
  const valid=!head.supplierId&&!head.documentNumber&&!head.lines&&errors.every(e=>!Object.keys(e).length);
  const total=lines.reduce((sum,l)=>{const v=Number(l.quantity)*Number(l.unitCost);return Number.isFinite(v)?sum+v:sum},0);
  const dirty=initial!==''&&JSON.stringify({supplierId,documentType,documentNumber,lines})!==initial;
  useBeforeUnload(dirty&&!busy);
  const fieldErrors:Record<string,string>={...head};
  for(const [index,line] of lines.entries()){
    fieldErrors[line.productId+':quantity']=errors[index]!.quantity||'';
    fieldErrors[line.productId+':unitCost']=errors[index]!.unitCost||'';
    fieldErrors[line.productId+':batchCode']=errors[index]!.batchCode||'';
    fieldErrors[line.productId+':expirationDate']=errors[index]!.expirationDate||'';
  }
  const validation=useFieldValidation(fieldErrors,key=>{
    if(key==='supplierId')return 'entry-supplier';
    if(key==='documentNumber')return 'entry-doc';
    if(key==='lines')return 'entry-picker';
    const [productId,field]=key.split(':');const index=lines.findIndex(l=>l.productId===productId);
    return (field==='quantity'?'line-qty-':field==='unitCost'?'line-cost-':field==='batchCode'?'line-batch-':'line-expiration-')+index;
  });
  const show=(key:string)=>validation.visible(key);
  const picked=products.get(picker);
  const patch=(index:number,field:keyof Draft,value:string)=>setLines(ls=>ls.map((l,i)=>i===index?{...l,[field]:value}:l));
  function addProduct(){
    if(!picked)return;
    const existing=lines.findIndex(l=>l.productId===picked.id);
    if(existing>=0){document.getElementById('line-qty-'+existing)?.focus();return}
    setLines(ls=>[...ls,{productId:picked.id,quantity:'',unitCost:Number(picked.averageCost)>0?String(Number(picked.averageCost)):'',batchCode:'',expirationDate:''}]);
    setPicker('');const next=lines.length;requestAnimationFrame(()=>document.getElementById('line-qty-'+next)?.focus());
  }
  async function save(mode:'draft'|'review'){
    if(suspended)return;
    if(busy)return;
    setError('');
    if(!validation.check()||!valid)return;
    setBusy(mode);
    const body={supplierId,documentType:documentType||null,documentNumber:documentNumber.trim()||null,notes:null,items:lines.map(l=>({productId:l.productId,quantity:Number(l.quantity),unitCost:Number(l.unitCost),...(products.get(l.productId)?.tracksExpiration?{batchCode:l.batchCode.trim(),expirationDate:l.expirationDate}:{})}))};
    try{
      const saved=id?await sendApi<Detail>('/api/stock-receipts/'+id,'PUT',body):await sendApi<Detail>('/api/stock-receipts','POST',body);
      const label=entryCode(saved.id,saved.receivedAt);
      if(mode==='draft')navigate(ENTRIES_PATH,'Entrada '+label+' guardada como PENDIENTE. El stock no cambia hasta confirmarla.');
      else navigate(ENTRIES_PATH+'/'+saved.id);
    }catch(err){setError(message(err));setBusy('')}
  }
  const exit=(target:string)=>dirty?setLeave(target):navigate(target);
  const hasSuppliers=Boolean(options?.suppliers.length),hasProducts=Boolean(options?.products.length);
  if(!options)return <FormPage title={id?"Editar entrada":"Nueva entrada"} back onBack={()=>navigate(ENTRIES_PATH)} className="standard-form-wide">{loadError?<Feedback tone="error" title="Consulta de entradas interrumpida" detail={loadError} actions={<ArticoButton onClick={()=>setRetry(v=>v+1)}>{t("Reintentar")}</ArticoButton>}/>:<div className="loading-state" role="status">{t("Cargando proveedores y productos…")}</div>}</FormPage>;
  return <FormPage title={(id?t("Editar entrada"):t("Nueva entrada"))+(code?" · "+code:"")} back onBack={()=>exit(ENTRIES_PATH)} busy={Boolean(busy)} className="standard-form-wide"><form className="entry-form" onSubmit={e=>{e.preventDefault();void save('review')}} noValidate>
    <StepHeader step={1} title="Paso 1: Registro de mercadería"/>
    {error&&<Feedback tone="error" title="Revisa los datos de la entrada" detail={error}/>}
    {!hasSuppliers&&<Feedback tone="warning" title="No hay proveedores disponibles" detail="Registra un proveedor antes de crear la entrada."
      actions={<ArticoButton icon="local_shipping" onClick={()=>exit('/proveedores')}>{t('Ir a Proveedores')}</ArticoButton>}/>}
    {!hasProducts&&<Feedback tone="warning" title="No hay productos disponibles para la entrada" detail="Se requiere un producto activo en el catálogo. Pide a administración que lo registre o lo reactive."/>}
    <section className="artico-panel entry-head-grid" aria-label={t("Proveedor y documento")}>
      <Field id="entry-supplier" label="Proveedor" required error={show("supplierId")} help="Empresa que entrega la mercadería. Si no aparece, revisa el directorio de Proveedores.">
        <div className="entry-supplier-select"><select id="entry-supplier" required disabled={!hasSuppliers} onBlur={()=>validation.mark("supplierId")} value={supplierId} onChange={e=>setSupplierId(e.target.value)} aria-invalid={Boolean(show("supplierId"))} aria-describedby={show("supplierId")?"entry-supplier-error":undefined} autoFocus={!id}>
          <option value="">{t("Selecciona un proveedor")}</option>
          {options.suppliers.map(s=><option key={s.id} value={s.id}>{s.legalName} ({s.ruc})</option>)}
        </select><Symbol name="expand_more"/></div>
      </Field>
      <Field id="entry-branch" label="Sucursal destino" help="La mercadería ingresa al inventario de tu sucursal asignada.">
        <input id="entry-branch" value={branch||t('Tu sucursal')} readOnly/>
      </Field>
      <Field id="entry-doc" label="Documento (Guía / Factura)" required={Boolean(documentType)} error={show("documentNumber")} help="Serie y número tal como figuran en la guía de remisión o factura del proveedor. Ejemplo: GR01-004812.">
        <div className="entry-doc">
          <select aria-label={t("Tipo de documento")} value={documentType} onChange={e=>{setDocumentType(e.target.value);if(!e.target.value)setDocumentNumber('')}}>
            {DOCUMENT_TYPES.map(([v,l])=><option key={v} value={v}>{t(l)}</option>)}<option value="">{t("Sin documento")}</option>
          </select>
          <input id="entry-doc" required={Boolean(documentType)} onBlur={()=>validation.mark("documentNumber")} className="entry-mono" value={documentNumber} maxLength={50} disabled={!documentType} placeholder={t("Ej. GR01-004812")} onChange={e=>setDocumentNumber(e.target.value.toUpperCase())} aria-invalid={Boolean(show("documentNumber"))} aria-describedby={show("documentNumber")?"entry-doc-error":undefined}/>
        </div>
      </Field>
    </section>
    <section className="artico-panel" aria-labelledby="entry-lines-title">
      <h2 id="entry-lines-title" className="sr-only">{t("Productos de la entrada")}</h2>
      <div className="entry-picker">
        <div className="artico-field-label"><label htmlFor="entry-picker">{t("Agregar producto del catálogo")}</label>{picked&&<span className="entry-chip">{t("Categoría")}: {picked.categoryName}</span>}</div>
        <div className="entry-picker-row">
          <select id="entry-picker" disabled={!hasProducts} aria-invalid={Boolean(show("lines"))} value={picker} onChange={e=>setPicker(e.target.value)} aria-describedby="entry-picker-help" onBlur={()=>validation.mark('lines')}>
            <option value="">{t("Selecciona un producto")}</option>
            {options.products.map(o=><option key={o.id} value={o.id}>{o.code} · {o.name}{o.tracksExpiration?' ('+t('Controla vencimiento — requiere lote')+')':''}</option>)}
          </select>
          <ArticoButton icon="add" variant="primary" onClick={addProduct} disabled={!picked}>{t("Agregar producto")}</ArticoButton>
        </div>
        <small id="entry-picker-help" className={show("lines")?'field-feedback':'entry-hint'}>{show("lines")?t(head.lines):picked?t("Stock actual")+': '+qty(picked.stock,picked.unitOfMeasure)+' · '+t("Costo promedio")+': '+money(picked.averageCost):t("Los productos con control de vencimiento requieren código de lote y fecha de vencimiento.")}</small>
      </div>
      {lines.length>0&&<div className="artico-table receipt-lines entry-table"><table>
        <thead><tr><th scope="col" className="receipt-col-product">{t("Producto")}</th><th scope="col">{t("Cant.")}<span className="required" aria-hidden="true"> *</span></th><th scope="col">{t("Costo unit. (S/)")}<span className="required" aria-hidden="true"> *</span></th><th scope="col">{t("Lote y vencimiento (si aplica)")}</th><th scope="col" className="entry-num">{t("Subtotal")}</th><th scope="col">{t("Quitar")}</th></tr></thead>
        <tbody>{lines.map((line,index)=>{
          const p=products.get(line.productId);const sub=Number(line.quantity)*Number(line.unitCost);
          return <tr key={line.productId}>
            <td><ProductCell name={p?.name??'—'} code={p?.code??''}/></td>
            <td data-label={t("Cant.")}><div className={show(line.productId+":quantity")?'field-error':''}>
              <label className="sr-only" htmlFor={'line-qty-'+index}>{t("Cantidad de")} {p?.name}</label>
              <input id={'line-qty-'+index} required onBlur={()=>validation.mark(line.productId+':quantity')} className="entry-mono entry-num" inputMode="decimal" value={line.quantity} placeholder="0" onChange={ev=>patch(index,'quantity',ev.target.value.replace(',','.'))} aria-invalid={Boolean(show(line.productId+":quantity"))} aria-describedby={show(line.productId+':quantity')?'line-qty-help-'+index:undefined}/>
              {show(line.productId+":quantity")&&<small id={'line-qty-help-'+index} className="field-feedback" role="alert">{t(show(line.productId+":quantity")!)}</small>}
            </div></td>
            <td data-label={t("Costo unit. (S/)")}><div className={show(line.productId+":unitCost")?'field-error':''}>
              <label className="sr-only" htmlFor={'line-cost-'+index}>{t("Costo unitario de")} {p?.name}</label>
              <input id={'line-cost-'+index} required onBlur={()=>validation.mark(line.productId+':unitCost')} className="entry-mono entry-num" inputMode="decimal" value={line.unitCost} placeholder="0.00" onChange={ev=>patch(index,'unitCost',ev.target.value.replace(',','.'))} aria-invalid={Boolean(show(line.productId+":unitCost"))} aria-describedby={show(line.productId+':unitCost')?'line-cost-help-'+index:undefined}/>
              {show(line.productId+":unitCost")&&<small id={'line-cost-help-'+index} className="field-feedback" role="alert">{t(show(line.productId+":unitCost")!)}</small>}
            </div></td>
            <td data-label={t("Lote")}>{p?.tracksExpiration?<div className="entry-batch-fields">
              <label htmlFor={'line-batch-'+index}>{t("Código de lote")}</label>
              <input id={'line-batch-'+index} required maxLength={100} value={line.batchCode} onChange={ev=>patch(index,'batchCode',ev.target.value)} onBlur={()=>validation.mark(line.productId+':batchCode')} aria-invalid={Boolean(show(line.productId+':batchCode'))} aria-describedby={show(line.productId+':batchCode')?'line-batch-help-'+index:undefined}/>
              {show(line.productId+':batchCode')&&<small id={'line-batch-help-'+index} className="field-feedback" role="alert">{t(show(line.productId+':batchCode')!)}</small>}
              <label htmlFor={'line-expiration-'+index}>{t("Fecha de vencimiento")}</label>
              <input id={'line-expiration-'+index} required type="date" value={line.expirationDate} onChange={ev=>patch(index,'expirationDate',ev.target.value)} onBlur={()=>validation.mark(line.productId+':expirationDate')} aria-invalid={Boolean(show(line.productId+':expirationDate'))} aria-describedby={show(line.productId+':expirationDate')?'line-expiration-help-'+index:undefined}/>
              {show(line.productId+':expirationDate')&&<small id={'line-expiration-help-'+index} className="field-feedback" role="alert">{t(show(line.productId+':expirationDate')!)}</small>}
            </div>:<span className="entry-muted">{t("No aplica")}</span>}</td>
            <td data-label={t("Subtotal")} className="entry-num entry-mono"><strong>{Number.isFinite(sub)?money(sub):'—'}</strong></td>
            <td><button type="button" className="entry-icon-btn ghost" onClick={()=>setLines(ls=>ls.filter((_,i)=>i!==index))} aria-label={t("Quitar")+' '+(p?.name??'')} title={t("Quitar")}><Symbol name="delete"/></button></td>
          </tr>})}</tbody>
      </table></div>}
      <footer className="entry-footer">
        <p className="entry-total"><span>{t("Total de la entrada")}:</span><strong className="entry-big">{money(total)}</strong></p>
        <FormActions className="entry-buttons">
          <ArticoButton icon="save" onClick={()=>void save('draft')} disabled={Boolean(busy)||suspended||!hasSuppliers||!hasProducts}>{t(busy==='draft'?'Guardando…':'Guardar borrador')}</ArticoButton>
          <ArticoButton variant="primary" type="submit" disabled={Boolean(busy)||suspended||!hasSuppliers||!hasProducts}>{t(busy==='review'?'Guardando…':'Revisar y confirmar')}<Symbol name="arrow_forward"/></ArticoButton>
        </FormActions>
      </footer>
    </section>
    <OperationDialog operation="discard" open={leave!==null} onCancel={()=>setLeave(null)} onConfirm={()=>{if(leave){setLeave(null);navigate(leave)}}}/>
  </form></FormPage>;
}

/* ---- Paso 2: revisión y confirmación (Figura 45) · Detalle de solo lectura (Figura 46) ---- */
function EntryDetail({id,navigate,flash,clearFlash}:{id:string;navigate:(p:string,n?:string)=>void;flash:string;clearFlash:()=>void}){
  const {revision}=useConnection();
  const suspended=connection.isSuspended('/api/stock-receipts');
  const [data,setData]=useState<Detail|null>(null);const [error,setError]=useState('');const [retry,setRetry]=useState(0);
  const [action,setAction]=useState<'confirm'|'cancel'|null>(null);const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState(flash);const [actionError,setActionError]=useState('');
  useEffect(()=>{setNotice(flash)},[flash]);
  useEffect(()=>{if(suspended&&!busy)setAction(null)},[suspended,busy]);
  useEffect(()=>{let active=true;setError('');readApi<Detail>('/api/stock-receipts/'+id).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(message(e))});return()=>{active=false}},[id,retry,revision]);
  async function run(){
    if(!action||suspended)return;setBusy(true);setActionError('');
    try{
      const result=await sendApi<Detail>(`/api/stock-receipts/${id}/${action}`,'POST');
      setData(result);setNotice(action==='confirm'?'Entrada confirmada. El stock y el costo promedio se actualizaron.':'Entrada anulada. El stock no se modificó.');
      window.scrollTo(0,0);
    }catch(e){setActionError(message(e));setRetry(v=>v+1)}finally{setBusy(false);setAction(null)}
  }
  const fallbackCode=entryCode(id);
  if(!data)return <FormPage title={t("Detalle de entrada")+" · "+fallbackCode} back onBack={()=>navigate(ENTRIES_PATH)} className="standard-form-wide">{error?<Feedback tone="error" title="Consulta de entradas interrumpida" detail={error} actions={<ArticoButton onClick={()=>setRetry(v=>v+1)}>{t("Reintentar")}</ArticoButton>}/>:<div className="loading-state" role="status">{t("Consultando entrada…")}</div>}</FormPage>;
  const code=entryCode(data.id,data.receivedAt);
  if(data.status==='PENDIENTE')return <FormPage title={t('Revisión')+' · '+code} back onBack={()=>navigate(ENTRIES_PATH)} busy={busy} className="standard-form-wide">
    <StepHeader step={2} title="Paso 2: Revisión y confirmación"/>
    <Feedback tone="info" title="Entrada pendiente" detail="El borrador ya está guardado. El stock no cambia hasta confirmar la entrada." announce={false}/>
    <Notice text={notice} onClose={()=>{setNotice('');clearFlash()}}/>
    {actionError&&<Feedback tone="error" title="Revisa el resultado de la entrada" detail={actionError}/>}
    <SummaryCard items={[{label:'Proveedor',value:data.supplierName},{label:'Sucursal destino',value:data.branchName},{label:'Documento',value:docText(data)},{label:'Total de entrada',value:money(data.total),big:true}]}/>
    <section className="artico-panel entry-section" aria-labelledby="entry-impact">
      <div className="entry-section-head"><h2 id="entry-impact">{t("Resumen de productos e impacto en costo promedio")}</h2><p>{t("Al confirmar, el stock aumentará y el costo unitario promedio se recalculará de forma ponderada.")}</p></div>
      <EntryScrollTable labelledBy="entry-impact"><table>
        <thead><tr><th scope="col">{t("Producto")}</th><th scope="col">{t("Lote / vencimiento")}</th><th scope="col" className="entry-num">{t("Cant. ingreso")}</th><th scope="col" className="entry-num">{t("Costo ingreso")}</th><th scope="col" className="entry-num">{t("Stock resultante")}</th><th scope="col" className="entry-num">{t("Nuevo costo prom.")}</th></tr></thead>
        <tbody>{data.items.map(i=><tr key={i.id}>
          <td><ProductCell name={i.productName} code={i.productCode}/></td><td><BatchCell code={i.batchCode} expirationDate={i.expirationDate}/></td>
          <td className="entry-num entry-mono"><strong>+{qty(i.quantity,i.unitOfMeasure)}</strong></td><td className="entry-num entry-mono">{cost(i.unitCost)}</td>
          <td className="entry-num entry-mono entry-up">{i.impact?<>{formatNumber(i.impact.stockBefore)}<ChangeArrow/><strong>{qty(i.impact.stockAfter,i.unitOfMeasure)}</strong></>:'—'}</td>
          <td className="entry-num entry-mono">{i.impact?<>{cost(i.impact.costBefore)}<ChangeArrow/><strong>{cost(i.impact.costAfter)}</strong></>:'—'}</td>
        </tr>)}</tbody>
      </table></EntryScrollTable>
      <footer className="entry-footer">
        <FormActions className="entry-buttons"><ArticoButton icon="arrow_back" onClick={()=>navigate(ENTRIES_PATH+'/'+data.id+'/editar')} disabled={busy}>{t("Volver a editar")}</ArticoButton><button type="button" className="artico-text-button entry-danger-link" onClick={()=>setAction('cancel')} disabled={busy||suspended}><Symbol name="block"/>{t("Anular entrada")}</button></FormActions>
        <FormActions className="entry-buttons">
          <ArticoButton icon="save" onClick={()=>navigate(ENTRIES_PATH,'Entrada '+code+' guardada como PENDIENTE. El stock no cambia hasta confirmarla.')} disabled={busy}>{t("Guardar como borrador")}</ArticoButton>
          <ArticoButton variant="primary" icon="check_circle" onClick={()=>setAction('confirm')} disabled={busy||suspended}>{t(busy?'Procesando…':'Confirmar entrada')}</ArticoButton>
        </FormActions>
      </footer>
    </section>
    <OperationDialog operation="receive" open={action==='confirm'} loading={busy} message={<>{t("Se sumarán al stock de")} {data.branchName} {formatNumber(data.itemCount)} {t(data.itemCount===1?'producto':'productos')} {t("por un total de")} {money(data.total)}. {t("Se registrará el movimiento de entrada y se recalculará el costo promedio. La entrada quedará de solo lectura.")}</>} onCancel={()=>setAction(null)} onConfirm={()=>void run()}/>
    <OperationDialog operation="voidReceipt" open={action==='cancel'} loading={busy} message={t("La entrada quedará ANULADA y no modificará el stock. No podrá confirmarse después.")} onCancel={()=>setAction(null)} onConfirm={()=>void run()}/>
  </FormPage>;
  const received=data.status==='RECIBIDA';
  return <div className="entry-readonly">
    <ArticoButton icon="arrow_back" className="standard-form-back" onClick={()=>navigate(ENTRIES_PATH)}>{t("Volver al listado")}</ArticoButton>
    <div className="artico-page-title"><div className="entry-title-row"><h1>{t("Detalle de entrada")} <span className="entry-mono">{code}</span></h1><span className="entry-lock"><Symbol name="lock"/><StatusBadge value={data.status}/><small>{t("(solo lectura)")}</small></span></div><ArticoButton icon="print" onClick={()=>window.print()}>{t("Imprimir constancia")}</ArticoButton></div>
    <Notice text={notice} title={received?"Recepción confirmada":"Entrada anulada"} onClose={()=>{setNotice('');clearFlash()}}/>
    <div className="entry-banner" role="note"><Symbol name="lock"/><p>{t(received?'Esta entrada está confirmada y su información es histórica de solo lectura. No puede editarse libremente ni volver a confirmarse.':'Esta entrada fue anulada: no modificó el stock y su información es de solo lectura.')}</p></div>
    <SummaryCard items={[{label:'Proveedor',value:data.supplierName},{label:'Sucursal destino',value:data.branchName},{label:'Documento / Fecha',value:<>{docText(data)}<small className="entry-mono">{stamp(data.confirmedAt??data.receivedAt)}</small></>},{label:received?'Total ingresado':'Total anulado',value:money(data.total),big:true}]}/>
    <section className="artico-panel entry-section" aria-labelledby="entry-items">
      <div className="entry-section-head"><h2 id="entry-items">{t("Productos recibidos y lotes")}</h2></div>
      <EntryScrollTable labelledBy="entry-items"><table>
        <thead><tr><th scope="col">{t("Producto")}</th><th scope="col">{t("Lote / vencimiento")}</th><th scope="col" className="entry-num">{t("Cantidad")}</th><th scope="col" className="entry-num">{t("Costo unit.")}</th><th scope="col" className="entry-num">{t("Subtotal")}</th></tr></thead>
        <tbody>{data.items.map(i=><tr key={i.id}><td><ProductCell name={i.productName} code={i.productCode}/></td><td><BatchCell code={i.batchCode} expirationDate={i.expirationDate}/></td><td className="entry-num entry-mono">{qty(i.quantity,i.unitOfMeasure)}</td><td className="entry-num entry-mono">{cost(i.unitCost)}</td><td className="entry-num entry-mono"><strong>{money(i.subtotal)}</strong></td></tr>)}</tbody>
      </table></EntryScrollTable>
    </section>
    {received&&<section className="artico-panel entry-section" aria-labelledby="entry-moves">
      <div className="entry-section-head"><h2 id="entry-moves">{t("Movimientos de inventario generados")}</h2><p>{t("Registrado por")} {data.userName} · {stamp(data.confirmedAt??data.receivedAt)}</p></div>
      <EntryScrollTable labelledBy="entry-moves"><table>
        <thead><tr><th scope="col">{t("Movimiento")}</th><th scope="col">{t("Producto")}</th><th scope="col" className="entry-num">{t("Stock anterior → nuevo")}</th><th scope="col" className="entry-num">{t("Costo prom. resultante")}</th></tr></thead>
        <tbody>{(data.movements??[]).map(m=><tr key={m.productCode}><td><span className="entry-move-chip">{t("Entrada por compra")}</span></td><td>{m.productName}</td><td className="entry-num entry-mono">{formatNumber(m.stockBefore)}<ChangeArrow/>{formatNumber(m.stockAfter)} {t("un.")}</td><td className="entry-num entry-mono">{cost(m.costAfter)}</td></tr>)}</tbody>
      </table></EntryScrollTable>
    </section>}
  </div>;
}
