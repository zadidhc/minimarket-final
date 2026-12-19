import {useEffect,useId,useState,type FormEvent,type ReactNode} from 'react';
import {authHeader,notifySessionExpired,type SessionUser} from '../../auth/session';
import {formatBusinessTimestamp,formatNumber,t,useLocale} from '../../i18n';
import {apiResult} from '../../network/apiResult';
import {apiFetch} from '../../network/browserConnection';
import {Feedback} from '../ui/Feedback';
import {FormField} from '../ui/FormComponents';
import {ArticoButton,SearchField,StatusBadge} from './Controls';
import {navFor,Symbol} from './ArticoShell';
import './cashier-workspace.css';

type Navigate=(path:string)=>void;
type Method='EFECTIVO'|'YAPE'|'PLIN'|'TARJETA';
type SaleStatus='PENDIENTE'|'COMPLETADA'|'CANCELADA';
type SaleRow={id:string;number:string;status:SaleStatus;occurredAt:string;total:string;methods:Method[]};
type HistoryPage={items:SaleRow[];next:string|null};
type Dashboard={today:{completedSales:number;total:string};shift:null|{
 id:string;registerName:string;openingCash:string;expectedCash:string;pendingSales:number;completedSales:number;
 total:string;methods:{method:Method;total:string}[];
};recentSales:SaleRow[]};
type Filters={q:string;status:''|SaleStatus;method:''|Method;from:string;to:string};
const blank:Filters={q:'',status:'',method:'',from:'',to:''};
const statuses=['PENDIENTE','COMPLETADA','CANCELADA'] as const;
const methods=['EFECTIVO','YAPE','PLIN','TARJETA'] as const;
const labels={
 es:{
  home:'Inicio del cajero',homeIntro:'Consulta tu turno y accede a las operaciones de caja.',newSale:'Nueva venta',
  shiftOpen:'Turno activo',shiftClosed:'Sin turno abierto',openShift:'Abrir turno',viewShift:'Ver turno de caja',
  noShift:'Abre un turno de caja para registrar una nueva venta.',noShiftAccess:'Consulta a administración si necesitas abrir un turno.',today:'Ventas de hoy',turn:'Indicadores del turno',
  total:'Total',completed:'Ventas completadas',pending:'Ventas pendientes',openingCash:'Efectivo inicial',
  expectedCash:'Efectivo esperado en caja',turnTotal:'Total de ventas del turno',methods:'Ingresos por método de pago',
  noPayments:'Todavía no hay pagos registrados en este turno.',quick:'Accesos rápidos',history:'Ventas',
  historyIntro:'Consulta tus ventas, recupera borradores y revisa operaciones completadas.',
  receipts:'Comprobantes',prices:'Consulta de precios y stock',recent:'Ventas recientes',
  allSales:'Ver todas las ventas',number:'N.° de venta',date:'Fecha y hora',state:'Estado',
  method:'Medio de pago',actions:'Acciones',recover:'Recuperar borrador',detail:'Ver detalle',
  noSales:'Aún no hay ventas registradas.',noMatches:'No se encontraron ventas con los filtros aplicados.',
  search:'Buscar venta',searchHint:'N.° de venta o serie y número',filters:'Filtros de ventas',
  start:'Desde',end:'Hasta',apply:'Aplicar filtros',clear:'Limpiar filtros',
  allStates:'Todos los estados',allMethods:'Todos los medios',invalidDates:'La fecha inicial no puede ser posterior a la fecha final.',
  results:'Resultados de ventas',loaded:'Ventas cargadas',more:'Cargar más ventas',loading:'Consultando ventas…',loadingHome:'Consultando el inicio de caja…',
  loadingMore:'Cargando más ventas…',retry:'Reintentar',error:'No se pudo completar la consulta',
  fallback:'Revisa la conexión y vuelve a intentarlo.',noMethods:'Sin pagos registrados',
 },
 en:{
  home:'Cashier home',homeIntro:'Check your shift and access register operations.',newSale:'New sale',
  shiftOpen:'Active shift',shiftClosed:'No open shift',openShift:'Open shift',viewShift:'View cash shift',
  noShift:'Open a cash shift to record a new sale.',noShiftAccess:'Contact administration if you need to open a shift.',today:'Today’s sales',turn:'Shift indicators',
  total:'Total',completed:'Completed sales',pending:'Pending sales',openingCash:'Opening cash',
  expectedCash:'Expected cash in register',turnTotal:'Shift sales total',methods:'Revenue by payment method',
  noPayments:'No payments have been recorded for this shift.',quick:'Quick links',history:'Sales',
  historyIntro:'Find your sales, recover drafts, and review completed transactions.',
  receipts:'Receipts',prices:'Price and stock lookup',recent:'Recent sales',
  allSales:'View all sales',number:'Sale no.',date:'Date and time',state:'Status',
  method:'Payment method',actions:'Actions',recover:'Recover draft',detail:'View details',
  noSales:'No sales have been recorded yet.',noMatches:'No sales match the applied filters.',
  search:'Find a sale',searchHint:'Sale no. or receipt series and number',filters:'Sales filters',
  start:'From',end:'To',apply:'Apply filters',clear:'Clear filters',
  allStates:'All statuses',allMethods:'All methods',invalidDates:'The start date cannot be later than the end date.',
  results:'Sales results',loaded:'Sales loaded',more:'Load more sales',loading:'Loading sales…',loadingHome:'Loading cashier home…',
  loadingMore:'Loading more sales…',retry:'Retry',error:'Could not complete the query',
  fallback:'Check the connection and try again.',noMethods:'No payments recorded',
 },
} as const;
type Copy=(typeof labels)[keyof typeof labels];
type Lang=keyof typeof labels;
const methodNames:Record<Method,[string,string]>={EFECTIVO:['Efectivo','Cash'],YAPE:['Yape','Yape'],PLIN:['Plin','Plin'],TARJETA:['Tarjeta','Card']};
const statusNames:Record<SaleStatus,[string,string]>={PENDIENTE:['Pendiente','Pending'],COMPLETADA:['Completada','Completed'],CANCELADA:['Cancelada','Cancelled']};
const local=(pair:[string,string],lang:Lang)=>pair[lang==='en'?1:0];
const money=(amount:string,lang:Lang)=>new Intl.NumberFormat(lang==='en'?'en-PE':'es-PE',{style:'currency',currency:'PEN'}).format(Number(amount));
const salePath=(row:SaleRow)=>'/ventas/nueva/'+encodeURIComponent(row.id);

async function salesRead<T>(path:string,signal:AbortSignal):Promise<T>{
 const r=await apiFetch('/api/sales/'+path,{headers:authHeader(),cache:'no-store',signal});
 if(r.status===401)notifySessionExpired();
 return apiResult<T>(r,'No se pudo consultar la información. Actualiza la vista para intentarlo otra vez.');
}
function reportError(reason:unknown,fallback:string){return reason instanceof Error?t(reason.message):fallback;}
function Heading({title,intro,action}:{title:string;intro:string;action?:ReactNode}){
 return <div className="artico-page-title cashier-heading"><div><h1>{title}</h1><p>{intro}</p></div>{action}</div>;
}
function Retry({copy,detail,onRetry}:{copy:Copy;detail:string;onRetry:()=>void}){
 return <Feedback tone="error" title={copy.error} detail={detail} actions={<ArticoButton icon="refresh" onClick={onRetry}>{copy.retry}</ArticoButton>}/>;
}
function SalesTable({copy,lang,rows,navigate,labelId}:{copy:Copy;lang:Lang;rows:SaleRow[];navigate:Navigate;labelId:string}){
 const cols=[['number',copy.number],['date',copy.date],['status',copy.state],['method',copy.method],['total',copy.total],['actions',copy.actions]];
 return <div className="artico-table artico-responsive-table cashier-sales-table"><table role="table" aria-labelledby={labelId}>
  <thead role="rowgroup"><tr role="row">{cols.map(([key,label])=><th key={key} role="columnheader" scope="col" data-column={key}>{label}</th>)}</tr></thead>
  <tbody role="rowgroup">{rows.map(row=>{
   const action=row.status==='PENDIENTE'?copy.recover:copy.detail;
   const cell=(key:string,content:ReactNode)=><td role="cell" data-label={cols.find(([k])=>k===key)?.[1]} data-column={key}>{content}</td>;
   return <tr key={row.id} role="row">
    {cell('number',<span className="code-text">{row.number}</span>)}
    {cell('date',formatBusinessTimestamp(row.occurredAt))}
    {cell('status',<StatusBadge value={row.status}/>)}
    {cell('method',row.methods.length?row.methods.map(method=>local(methodNames[method],lang)).join(' · '):copy.noMethods)}
    {cell('total',money(row.total,lang))}
    {cell('actions',<ArticoButton compact icon={row.status==='PENDIENTE'?'edit_document':'visibility'} aria-label={action+' '+row.number} onClick={()=>navigate(salePath(row))}>{action}</ArticoButton>)}
   </tr>;
  })}</tbody>
 </table></div>;
}

export function CashierHome({navigate,user}:{navigate:Navigate;user:SessionUser}){
 const lang=useLocale(),copy=labels[lang];
 const [data,setData]=useState<Dashboard|null>(null),[error,setError]=useState<unknown>(null),[attempt,setAttempt]=useState(0);
 const recentId=useId();
 const allowed=new Set(navFor(user.role,user.permissions).map(item=>item.path));
 const canOpenShift=allowed.has('/turnos-caja');
 useEffect(()=>{
  const ac=new AbortController();setError(null);setData(null);
  salesRead<Dashboard>('dashboard',ac.signal).then(value=>{if(!ac.signal.aborted)setData(value)})
    .catch((reason:unknown)=>{if(!ac.signal.aborted)setError(reason)});
  return()=>ac.abort();
 },[attempt]);
 return <section className="cashier-space">
  <Heading title={copy.home} intro={copy.homeIntro} action={<ArticoButton variant="primary" icon="add" disabled={!data?.shift} onClick={()=>navigate('/ventas/nueva')}>{copy.newSale}</ArticoButton>}/>
  {error?<Retry copy={copy} detail={reportError(error,copy.fallback)} onRetry={()=>setAttempt(v=>v+1)}/>:!data?<p className="loading-state" role="status">{copy.loadingHome}</p>:<>
    {data.shift?<section className="artico-panel cashier-shift-banner">
     <div className="cashier-shift-heading"><Symbol name="point_of_sale"/><div><h2>{copy.shiftOpen}</h2><p>{data.shift.registerName}</p></div></div>
     {canOpenShift&&<ArticoButton icon="schedule" onClick={()=>navigate('/turnos-caja')}>{copy.viewShift}</ArticoButton>}
    </section>:<Feedback tone="warning" title={copy.shiftClosed} detail={canOpenShift?copy.noShift:copy.noShiftAccess} actions={canOpenShift&&<ArticoButton variant="primary" icon="lock_open" onClick={()=>navigate('/turnos-caja')}>{copy.openShift}</ArticoButton>}/>}
    {data.shift&&<>
     <section className="cashier-section" aria-labelledby="cashier-turn-title"><h2 id="cashier-turn-title">{copy.turn}</h2>
      <dl className="cashier-metrics">
       {([
        [copy.turnTotal,money(data.shift.total,lang),'payments'],
        [copy.completed,formatNumber(data.shift.completedSales),'check_circle'],
        [copy.pending,formatNumber(data.shift.pendingSales),'pending_actions'],
        [copy.openingCash,money(data.shift.openingCash,lang),'account_balance_wallet'],
        [copy.expectedCash,money(data.shift.expectedCash,lang),'price_check'],
       ] as const).map(([label,value,icon])=><div className="artico-panel cashier-metric" key={label}><dt><Symbol name={icon}/>{label}</dt><dd>{value}</dd></div>)}
      </dl>
     </section>
     <section className="artico-panel cashier-payment" aria-labelledby="cashier-payment-title"><h2 id="cashier-payment-title">{copy.methods}</h2>
      {data.shift.methods.length?<dl>{data.shift.methods.map(row=><div key={row.method}><dt>{local(methodNames[row.method],lang)}</dt><dd>{money(row.total,lang)}</dd></div>)}</dl>:<p>{copy.noPayments}</p>}
     </section>
    </>}
    <section className="artico-panel cashier-today" aria-labelledby="cashier-today-title">
     <h2 id="cashier-today-title">{copy.today}</h2><dl>
      <div><dt>{copy.completed}</dt><dd>{formatNumber(data.today.completedSales)}</dd></div>
      <div><dt>{copy.total}</dt><dd>{money(data.today.total,lang)}</dd></div>
     </dl>
    </section>
    <section className="cashier-section" aria-labelledby="cashier-quick-title"><h2 id="cashier-quick-title">{copy.quick}</h2>
     <div className="cashier-quick-grid">
      {([['/ventas',copy.history,'receipt_long'],['/precios',copy.prices,'search'],['/comprobantes',copy.receipts,'description'],['/turnos-caja',copy.viewShift,'schedule']] as const).filter(([href])=>allowed.has(href)).map(([href,label,icon])=>
       <ArticoButton key={href} icon={icon} onClick={()=>navigate(href)}>{label}</ArticoButton>)}
     </div>
    </section>
    <section className="cashier-section" aria-labelledby={recentId}><div className="cashier-section-head"><h2 id={recentId}>{copy.recent}</h2>
     <ArticoButton icon="list_alt" onClick={()=>navigate('/ventas')}>{copy.allSales}</ArticoButton></div>
     {data.recentSales.length?<SalesTable copy={copy} lang={lang} rows={data.recentSales} labelId={recentId} navigate={navigate}/>:<p className="artico-panel artico-empty">{copy.noSales}</p>}
    </section>
  </>}
 </section>;
}

export function CashierSalesHistory({navigate}:{navigate:Navigate}){
 const lang=useLocale(),copy=labels[lang];
 const id=useId();
 const [draft,setDraft]=useState<Filters>(blank),[applied,setApplied]=useState<Filters>(blank);
 const [rows,setRows]=useState<SaleRow[]>([]),[next,setNext]=useState<string|null>(null),[before,setBefore]=useState<string|null>(null);
 const [error,setError]=useState<unknown>(null),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
 const invalid=Boolean(draft.from&&draft.to&&draft.from>draft.to);
 useEffect(()=>{
  const ac=new AbortController();
  setLoading(true);setError(null);
  const query=new URLSearchParams();
  Object.entries(applied).forEach(([key,value])=>{if(value)query.set(key,value)});
  if(before)query.set('before',before);
  salesRead<HistoryPage>('history?'+query.toString(),ac.signal).then(value=>{
   if(ac.signal.aborted)return;
   setRows(old=>before?[...old,...value.items.filter(row=>!old.some(existing=>existing.id===row.id))]:value.items);
   setNext(value.next);
  }).catch((reason:unknown)=>{if(!ac.signal.aborted)setError(reason)})
    .finally(()=>{if(!ac.signal.aborted)setLoading(false)});
  return()=>ac.abort();
 },[applied,before,attempt]);
 const edit=<K extends keyof Filters>(key:K,value:Filters[K])=>setDraft(old=>({...old,[key]:value}));
 const resetResults=(filters:Filters)=>{setLoading(true);setRows([]);setNext(null);setBefore(null);setApplied({...filters});};
 const apply=(e:FormEvent)=>{e.preventDefault();if(!invalid)resetResults({...draft,q:draft.q.trim()});};
 return <section className="cashier-space">
  <Heading title={copy.history} intro={copy.historyIntro} action={<ArticoButton variant="primary" icon="add" onClick={()=>navigate('/ventas/nueva')}>{copy.newSale}</ArticoButton>}/>
  <form className="artico-panel cashier-filter-form" aria-label={copy.filters} onSubmit={apply}>
   <SearchField id={id+'-q'} label={copy.search} placeholder={copy.searchHint} value={draft.q} onChange={v=>edit('q',v)}/>
   <FormField id={id+'-status'} label={copy.state}><select value={draft.status} onChange={e=>edit('status',e.target.value as Filters['status'])}>
    <option value="">{copy.allStates}</option>{statuses.map(x=><option value={x} key={x}>{local(statusNames[x],lang)}</option>)}
   </select></FormField>
   <FormField id={id+'-method'} label={copy.method}><select value={draft.method} onChange={e=>edit('method',e.target.value as Filters['method'])}>
    <option value="">{copy.allMethods}</option>{methods.map(x=><option value={x} key={x}>{local(methodNames[x],lang)}</option>)}
   </select></FormField>
   <FormField id={id+'-from'} label={copy.start}><input type="date" value={draft.from} onChange={e=>edit('from',e.target.value)}/></FormField>
   <FormField id={id+'-to'} label={copy.end} error={invalid?copy.invalidDates:undefined}><input type="date" value={draft.to} onChange={e=>edit('to',e.target.value)}/></FormField>
   <div className="cashier-filter-actions"><ArticoButton type="submit" variant="primary" icon="filter_alt" disabled={invalid}>{copy.apply}</ArticoButton>
    <ArticoButton icon="restart_alt" onClick={()=>{setDraft(blank);resetResults(blank)}}>{copy.clear}</ArticoButton></div>
  </form>
  <section aria-busy={loading} className="cashier-section cashier-history-results" aria-labelledby={id+'-results'}>
   <h2 id={id+'-results'} className="sr-only">{copy.results}</h2>
   {!!rows.length&&<><p className="result" role="status">{copy.loaded}: {formatNumber(rows.length)}</p>
    <SalesTable copy={copy} lang={lang} rows={rows} labelId={id+'-results'} navigate={navigate}/></>}
   {loading?<p className="loading-state" role="status">{rows.length?copy.loadingMore:copy.loading}</p>
    :error?<Retry copy={copy} detail={reportError(error,copy.fallback)} onRetry={()=>setAttempt(v=>v+1)}/>
    :!rows.length?<p className="artico-panel artico-empty">{Object.values(applied).some(Boolean)?copy.noMatches:copy.noSales}</p>
    :next&&next!==before?<ArticoButton className="cashier-load-more" icon="expand_more" onClick={()=>{setLoading(true);setBefore(next)}}>{copy.more}</ArticoButton>:null}
  </section>
 </section>;
}
