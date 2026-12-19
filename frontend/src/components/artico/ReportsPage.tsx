import {Feedback} from '../ui/Feedback';
import {apiFetch} from '../../network/browserConnection';
import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {t,useLocale,formatNumber,formatCount} from '../../i18n';
import {FormField} from '../ui/FormComponents';
import {ArticoButton,StatusBadge} from './Controls';
import {EntryScrollTable} from './EntryScrollTable';
import './reports.css';

const reports=[
 {id:'sales',label:'Ventas',description:'Líneas de ventas completadas. El filtro de producto no suma otras líneas.'},
 {id:'inventory',label:'Inventario',description:'Existencias actuales por producto y sucursal; no es un informe histórico.'},
 {id:'cash',label:'Caja',description:'Turnos por fecha de apertura. El efectivo aplicado no incluye el vuelto ni los pagos electrónicos.'},
 {id:'receipts',label:'Abastecimiento',description:'Líneas de entradas por fecha de registro y estado. Un borrador no incrementa el stock.'},
 {id:'transfers',label:'Transferencias',description:'Líneas de transferencias por fecha de registro. La sucursal puede ser origen o destino.'},
] as const;
const segments=[['NATURAL','Persona natural'],['JURIDICA','Persona jurídica'],['NO_IDENTIFICADO','No identificado'],['POR_VERIFICAR','Por verificar']] as const;
type Tab=(typeof reports)[number];
type Filters={from:string;to:string;product:string;segment:string};
type Column={key:string;label:string;kind:'date'|'number'|'money'|'cost'|'status'|'segment'|'text'};
type Row=Record<string,string|null>;
type Result={title:string;columns:Column[];rows:Row[];page:number;hasMore:boolean};
const blank:Filters={from:'',to:'',product:'',segment:''};
const layoutCopy={
 es:{
  description:'Consulta y exporta los registros de cada módulo operativo.',
  filters:'Filtros del reporte',
  export:'Exportar resultados',
  exportScope:'Incluye las filas de la consulta, no solo las de esta página. Máximo 2 000 registros.',
  needsFilters:'Aplica los filtros antes de descargar.',
  pending:'Espera a que se carguen los resultados para descargar.',
  failed:'Vuelve a consultar el reporte antes de descargar.',
  empty:'No hay registros para descargar con los filtros actuales.',
 },
 en:{
  description:'View and export records from each operational module.',
  filters:'Report filters',
  export:'Export results',
  exportScope:'Includes all matching rows, not just this page. Maximum: 2,000 records.',
  needsFilters:'Apply the filters before downloading.',
  pending:'Wait for the results to load before downloading.',
  failed:'Reload the report before downloading.',
  empty:'There are no records to download with the current filters.',
 },
} as const;


function toMessage(e:unknown){return e instanceof Error?e.message:'No se pudo consultar el reporte.'}
async function getReport(url:string,signal?:AbortSignal,binary=false){
 const resp=await (binary?fetch:apiFetch)(url,{headers:authHeader(),signal});
 if(resp.status===401)notifySessionExpired();
 if(!resp.ok){
  const error=await resp.json().catch(()=>null) as {error?:string}|null;
  throw new Error(error?.error||'No se pudo consultar el reporte.');
 }
 return resp;
}
function display(c:Column,row:Row,locale:string){
 const value=row[c.key];
 if(value==null)return '—';
 if(c.kind==='date')return new Intl.DateTimeFormat(locale==='en'?'en-PE':'es-PE',{
  dateStyle:'short',timeStyle:'short',timeZone:'America/Lima',
 }).format(new Date(value));
 if(c.kind==='money'||c.kind==='cost'||c.kind==='number'){
  const scale=c.kind==='money'?2:c.kind==='number'?3:4;
  return formatNumber(value,{minimumFractionDigits:c.kind==='number'?0:scale,maximumFractionDigits:scale});
 }
 if(c.kind==='status')return <StatusBadge value={value}/>;
 if(c.kind==='segment')return t(segments.find(s=>s[0]===value)?.[1]??value);
 return value;
}

export function ReportsPage({branch}:{branch:string}){
 const [tab,setTab]=useState<Tab>(reports[0]);
 const [filters,setFilters]=useState<Filters>(blank),[applied,setApplied]=useState<Filters>(blank);
 const [page,setPage]=useState(1),[retry,setRetry]=useState(0);
 const [view,setView]=useState<{key:string;data?:Result;error?:string}>({key:''});
 const [exporting,setExporting]=useState<false|'pdf'|'xlsx'>(false);
 const [exportFeedback,setExportFeedback]=useState<{error?:string;notice?:string}>({});
 const locale=useLocale(), l=layoutCopy[locale];
 const query=useMemo(()=>{
  const query=new URLSearchParams({type:tab.id,lang:locale});
  if(branch)query.set('branchId',branch);
  for(const [k,v] of Object.entries(applied))if(v.trim())query.set(k,v.trim());
  return query.toString();
 },[tab.id,locale,applied,branch]);
 // If the scope changes, don't page through or expose results from the previous one.
 const [pageQuery,setPageQuery]=useState(query);
 const activePage=pageQuery===query?page:1;
 const key=query+'&page='+activePage+'&retry='+retry;
 const current=view.key===key?view:null;
 const rows=current?.data?.rows??[];
 const columns=current?.data?.columns??[];
 useEffect(()=>{
  const abort=new AbortController();
  setExportFeedback({});
  getReport('/api/admin/reports?'+key.replace(/&retry=\d+$/,''),abort.signal)
    .then(response=>response.json() as Promise<Result>)
    .then(data=>{if(!abort.signal.aborted)setView({key,data})})
    .catch(e=>{if(!abort.signal.aborted)setView({key,error:toMessage(e)})});
  return ()=>abort.abort();
 },[key]);
 const change=(id:keyof Filters,value:string)=>setFilters(old=>({...old,[id]:value}));
 const apply=(e:FormEvent)=>{e.preventDefault();setApplied(filters);setPage(1);setRetry(n=>n+1)};
 const clear=()=>{setFilters(blank);setApplied(blank);setPage(1);setRetry(n=>n+1)};
 const updatePage=(n:number)=>{setPageQuery(query);setPage(n)};
 const switchTo=(next:Tab)=>{if(tab.id!==next.id){setTab(next);setPage(1);setFilters(blank);setApplied(blank)}};
 async function download(format:'pdf'|'xlsx'){
  setExporting(format);setExportFeedback({});
  try{
   const result=await getReport('/api/admin/reports/export?'+query+'&format='+format,undefined,true);
   const blob=await result.blob();
   const url=URL.createObjectURL(blob);
   const anchor=document.createElement('a');
   anchor.href=url;anchor.download='report-'+tab.id+'.'+format;
   document.body.append(anchor);anchor.click();anchor.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
   setExportFeedback({notice:'Archivo listo para descargar.'});
  }catch(e){setExportFeedback({error:toMessage(e)})}
  finally{setExporting(false)}
 }
 const fromIssue=filters.from&&filters.to&&filters.from>filters.to?'La fecha inicial no puede superar la final.':undefined;
 const dirty=Object.entries(filters).some(([k,v])=>v!==applied[k as keyof Filters]);
 const exportHint=dirty?l.needsFilters:!current?l.pending:current.error?l.failed:!rows.length?l.empty:l.exportScope;
 return <section className="artico-reports operational-reports" aria-labelledby="report-heading">
  <header className="report-heading"><div><h1 id="report-heading">{t('Reportes')}</h1><p>{l.description}</p></div></header>
  <div className="report-tabs" role="group" aria-label={t('Tipo de reporte')}>
   {reports.map(item=><button key={item.id} type="button" aria-pressed={tab.id===item.id} onClick={()=>switchTo(item)}>{t(item.label)}</button>)}
  </div>
  <p className="report-description">{t(tab.description)}</p>
  <form className="report-query artico-panel" aria-label={t('Filtros')} aria-describedby="report-filter-scope" onSubmit={apply}>
   <div className="report-filter-heading">
    <h2>{l.filters}</h2>
    <p id="report-filter-scope" className="report-scope-hint">{t('Cambia la sucursal en el encabezado del espacio de trabajo.')}</p>
   </div>
   <div className="report-filter-grid">
    {tab.id!=='inventory'&&<>
     <FormField id="report-from" label="Fecha inicial"><input type="date" value={filters.from} onChange={e=>change('from',e.target.value)}/></FormField>
     <FormField id="report-to" label="Fecha final" error={fromIssue}><input type="date" value={filters.to} onChange={e=>change('to',e.target.value)}/></FormField>
    </>}
    {tab.id!=='cash'&&<FormField id="report-product" label="Producto"><input type="search" maxLength={100} placeholder={t('Código interno o nombre del producto')} value={filters.product} onChange={e=>change('product',e.target.value)}/></FormField>}
    {tab.id==='sales'&&<FormField id="report-segment" label="Tipo de cliente"><select value={filters.segment} onChange={e=>change('segment',e.target.value)}>
     <option value="">{t('Todos')}</option>{segments.map(([id,label])=><option value={id} key={id}>{t(label)}</option>)}</select></FormField>}
   </div>
   <div className="report-actions report-filter-actions"><ArticoButton type="submit" variant="primary" icon="tune" disabled={Boolean(fromIssue)}>{t('Aplicar filtros')}</ArticoButton>
    <ArticoButton onClick={clear}>{t('Limpiar filtros')}</ArticoButton></div>
   {dirty&&<p className="report-scope-hint" role="status">{t('Aplica los filtros para actualizar los resultados y la exportación.')}</p>}
  </form>
  <section className="report-export-panel artico-panel" aria-labelledby="report-export-heading" aria-describedby="report-export-scope">
   <div className="report-export-heading"><h2 id="report-export-heading">{l.export}</h2><p id="report-export-scope" className="report-scope-hint">{exportHint}</p></div>
   <div className="report-actions report-export-actions">
    <ArticoButton icon="picture_as_pdf" disabled={exporting!==false||!rows.length||dirty} onClick={()=>void download('pdf')}>{t('Descargar PDF')}</ArticoButton>
    <ArticoButton icon="table_view" variant="primary" disabled={exporting!==false||!rows.length||dirty} onClick={()=>void download('xlsx')}>{t('Descargar Excel (.xlsx)')}</ArticoButton>
   </div>
   {exporting&&<p role="status">{t('Generando archivo…')}</p>}
   {exportFeedback.error&&<Feedback tone="error" title="No se pudo generar el archivo" detail={exportFeedback.error}/>}
   {exportFeedback.notice&&<Feedback tone="success" title="Reporte disponible" detail={exportFeedback.notice}/>}
  </section>
  {tab.id==='sales'&&<p className="report-result-note">{t('Por verificar: no se puede inferir con seguridad la clasificación del RUC. El reporte no consulta SUNAT.')}</p>}
  {!current?<p className="loading-state" role="status">{t('Consultando reporte…')}</p>:current.error?<Feedback tone="error" title="Consulta del reporte interrumpida" detail={current.error}
    actions={<ArticoButton onClick={()=>setRetry(n=>n+1)}>{t('Reintentar')}</ArticoButton>}/>:rows.length?<>
   <h2 id="operational-report-results">{t('Resultados del reporte')}</h2>
   <div className="report-desktop"><EntryScrollTable labelledBy="operational-report-results"><table aria-labelledby="operational-report-results">
    <thead><tr>{columns.map(c=><th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}>{columns.map(c=><td key={c.key} className={c.key==='code'?'code-text':undefined}>{display(c,row,locale)}</td>)}</tr>)}</tbody>
   </table></EntryScrollTable></div>
   <ul className="report-mobile-list" aria-labelledby="operational-report-results">{rows.map(row=><li className="report-record" key={row.id}>
    <dl>{columns.map(c=><div key={c.key}><dt>{c.label}</dt><dd className={c.key==='code'?'code-text':undefined}>{display(c,row,locale)}</dd></div>)}</dl>
   </li>)}</ul>
   <div className="report-actions report-paging">
    <ArticoButton disabled={activePage<=1} onClick={()=>updatePage(activePage-1)}>{t('Anterior')}</ArticoButton>
    <span role="status">{t('Página')} {formatNumber(activePage)} · {formatCount(rows.length,'{count} registro en esta página','{count} registros en esta página')}</span>
    <ArticoButton disabled={!current.data?.hasMore} onClick={()=>updatePage(activePage+1)}>{t('Siguiente')}</ArticoButton>
   </div>
  </>:<p className="artico-panel artico-empty" role="status">{t('Sin registros para esta consulta.')}</p>}
 </section>;
}
