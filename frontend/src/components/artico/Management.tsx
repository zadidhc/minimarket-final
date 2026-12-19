import { InventoryAlerts,InventoryHistory,InventoryMovementLink } from './InventoryControls';
import { quoteReportCell } from './reportCsv';
import {t,formatCurrency,formatCount,formatNumber,formatDate,formatCalendarDate,formatBusinessTimestamp,getDisplayCurrency} from '../../i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { authHeader, notifySessionExpired } from '../../auth/session';
import { Symbol } from './ArticoShell';
import { ArticoButton, StatusBadge, SearchField, ResponsiveFilters } from './Controls';

import {FormPage} from '../ui/FormComponents';
import {detailRouteId,detailPath} from '../ui/formPolicy';
import {ProductIdentity,ProductPrice,unitLabel,type CatalogPresentation} from './ProductPresentation';
type Row=Record<string,unknown>;
type ReadViewProps={path:string;navigate:(path:string)=>void};
const asProduct=(r:Row)=>r as CatalogPresentation;
function DetailButton({onClick}:{onClick:()=>void}){return <ArticoButton compact icon="visibility" onClick={onClick}>{t("Ver detalle")}</ArticoButton>}
function Details({fields}:{fields:{label:string;value:ReactNode}[]}){
 return <dl className="artico-detail-grid">{fields.map(f=><div key={f.label}><dt>{t(f.label)}</dt><dd>{f.value}</dd></div>)}</dl>;
}

export type Overview={
  branches:Row[];metrics:Row;byBranch:Row[];byPayment:Row[];alerts:Row[];users:Row[];roles:Row[];business:Row;registers:Row[];series:Row[];report:Row[];
};
export async function readApi<T>(url:string):Promise<T>{
  const r=await fetch(url,{headers:authHeader()});
  if(r.status===401)notifySessionExpired();
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||'No se pudo consultar la información.');
  return data as T;
}
const s=(v:unknown)=>v==null||v===''?'—':String(v);
const n=(v:unknown)=>Number(v)||0;
const fmt=formatCurrency;
const day=()=>formatDate(new Date(),{dateStyle:'full'});
export function Status({value}:{value:unknown}) { return <StatusBadge value={s(value)}/>; }
export function Title({title,text,action}:{title:string;text:string;action?:ReactNode}){
  return <div className="artico-page-title"><div><h1>{t(title)}</h1><p>{t(text)}</p></div>{action}</div>
}
function Card({label,value,icon,kind='plain',detail}:{label:string;value:string;icon:string;kind?:string;detail:string}){
  return <article className="artico-kpi"><div><p>{t(label)}</p><strong>{value}</strong></div><div className={'artico-kpi-icon '+kind}><Symbol name={icon}/></div><small>{t(detail)}</small></article>
}
export function GridTable({cols,rows,empty='Sin registros para esta consulta.'}:{cols:{key:string;label:string;render?:(row:Row)=>ReactNode}[];rows:Row[];empty?:string}){
  return <div className="artico-table artico-responsive-table">
    {rows.length ? <table role="table"><thead role="rowgroup"><tr role="row">{cols.map(c=><th key={c.key} role="columnheader" data-column={c.key} scope="col">{t(c.label)}</th>)}</tr></thead><tbody role="rowgroup">{rows.map((row,i)=><tr key={String(row.id??i)} role="row">{cols.map(c=><td key={c.key} role="cell" data-label={t(c.label)} data-column={c.key}>{c.render?c.render(row):['quantity','minimum','last_number'].includes(c.key)?formatNumber(row[c.key]):c.key==='average_cost'?formatCurrency(row[c.key],4):c.key==='expires'?formatCalendarDate(row[c.key]):c.key==='date'?formatBusinessTimestamp(row[c.key]):['role','receipt_type','status','state','method','tax_regime','tax_configuration'].includes(c.key)?t(s(row[c.key])):s(row[c.key])}</td>)}</tr>)}</tbody></table> :
      <div className="artico-empty"><Symbol name="inbox"/><p>{t(empty)}</p></div>}
  </div>
}
const alertCols=[{key:'branch',label:'Sucursal'},{key:'type',label:'Tipo'},{key:'detail',label:'Detalle'},{key:'state',label:'Estado',render:(r:Row)=><Status value={r.state}/>}];
function Panel({title,children,sub,action,id}:{title:string;children:ReactNode;sub?:string;action?:ReactNode;id?:string}){
  return <section id={id} className="artico-panel"><div className="artico-panel-heading"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>{action}</div>{children}</section>;
}
export function Dashboard({data,navigate}:{data:Overview;navigate:(s:string)=>void}){
  const m=data.metrics;const max=Math.max(1,...data.byBranch.map(r=>n(r.total)));
  const paymentTotal=data.byPayment.reduce((acc,r)=>acc+n(r.total),0);
  const colors=['#38bdf8','#0f172a','#15803d','#b45309'];let start=0;
  const stops=data.byPayment.map((r,i)=>{const end=start+(paymentTotal?n(r.total)/paymentTotal*100:0);const value=colors[i%colors.length]+' '+start+'% '+end+'%';start=end;return value});
  return <>
    <Title title={t("Dashboard operativo")} text={t('Resumen consolidado de ventas, inventario crítico y comprobantes — ')+day()}/>
    <div className="artico-kpis">
      <Card label={t("Ventas del día")} value={fmt(m.sales)} icon="payments" kind="info" detail={formatNumber(m.sales_count)+' '+t('ventas completadas del día')}/>
      <Card label={t("Productos con stock bajo")} value={formatNumber(m.low_stock)} icon="warning" kind="warn" detail={t("Existencias por debajo del mínimo")}/>
      <Card label={t("Lotes por vencer")} value={formatNumber(m.expiring)} icon="schedule" kind="warn" detail={t("Vencimiento en los próximos 7 días")}/>
      <Card label={t("Lotes vencidos")} value={formatNumber(m.expired)} icon="error" kind="bad" detail={t("Lotes vencidos con saldo disponible")}/>
      <Card label={t("Turnos abiertos")} value={formatNumber(m.open_shifts)+' / '+formatNumber(m.registers)} icon="check_circle" kind="good" detail={t("Turnos abiertos / cajas activas")}/>
      <Card label={t("Comprobantes rechazados")} value={formatNumber(m.rejected)} icon="error" kind="bad" detail={t("Documentos vigentes rechazados")}/>
    </div>
    <div className="artico-charts">
      <Panel title={t("Ventas por sucursal (Hoy)")} sub={t(getDisplayCurrency()==='USD'?"Montos de ventas en USD referenciales":"Montos de ventas completadas en soles (PEN)")} action={<strong>{fmt(m.sales)}</strong>}>
        <div className="artico-bars">{data.byBranch.map((r,i)=><div key={i} className="artico-bar-row"><div><span>{s(r.name)}</span><strong>{fmt(r.total)}</strong></div><div className="artico-track"><span style={{width:(n(r.total)/max*100)+'%'}}/></div></div>)}</div>
      </Panel>
      <Panel title={t("Ventas por medio de pago")} sub={t("Distribución de importes aplicados")}>
        {paymentTotal>0?<div className="artico-donut-layout"><div className="artico-donut" style={{background:'conic-gradient('+stops.join(',')+')'}}><div><strong>{formatNumber(data.byPayment.reduce((a,r)=>a+n(r.count),0))}</strong><small>{t("pagos")}</small></div></div><div className="artico-legend">{data.byPayment.map((r,i)=><div key={i}><span style={{background:colors[i%colors.length]}}/><strong>{t(s(r.method))}</strong><small>{fmt(r.total)}</small></div>)}</div></div>:<div className="artico-empty"><Symbol name="pie_chart"/><p>{t("Aún no hay pagos registrados hoy.")}</p></div>}
      </Panel>
    </div>
    <Panel title={t("Alertas operativas")} action={<button className="artico-text-button" onClick={()=>navigate('/reportes')}>{t("Ver todas en Reportes")} <Symbol name="arrow_forward"/></button>}>
      <GridTable rows={data.alerts.slice(0,8)} cols={alertCols} empty={t("No se encontraron alertas operativas.")}/>
    </Panel>
  </>
}
const statusCol={key:'status',label:'Estado',render:(r:Row)=><Status value={r.status}/>};
const cols=(...fields:[string,string][])=>fields.map(([key,label])=>({key,label}));
function downloadCSV(rows:Row[],fields:{key:string;label:string}[],filename='ventas-del-dia.csv'){
  const csv='\uFEFF'+[fields.map(f=>quoteReportCell(t(f.label))).join(';'),...rows.map(r=>fields.map(f=>quoteReportCell(r[f.key])).join(';'))].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function AdminPage({path,data,branch,navigate}:{path:string;data:Overview;branch:string;navigate:(s:string)=>void}){
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('');
  const [role,setRole]=useState('');
  const [selectedRole,setSelectedRole]=useState('');
  useEffect(()=>{setQuery('');setStatus('');setRole('');setSelectedRole('')},[path]);
  const search=(rows:Row[])=>rows.filter(r=>(!query||Object.values(r).some(v=>s(v).toLowerCase().includes(query.toLowerCase())))&&(!status||r.status===status)&&(!role||r.role===role));
  if(path==='/dashboard')return <Dashboard data={data} navigate={navigate}/>;
  if(path==='/usuarios')return <>
    <Title title={t("Usuarios")} text={t("Consulta las cuentas y su asignación por sucursal y rol.")}/>
    <div className="artico-filters"><label>{t("Buscar")}<input placeholder={t("Usuario o nombre")} value={query} onChange={e=>setQuery(e.target.value)}/></label><label>{t("Rol")}<select value={role} onChange={e=>setRole(e.target.value)}><option value="">{t("Todos")}</option>{data.roles.map(r=><option key={s(r.id)} value={s(r.name)}>{t(s(r.name))}</option>)}</select></label><label>{t("Estado")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("Todos")}</option><option value="ACTIVO">{t('ACTIVO')}</option><option value="INACTIVO">{t('INACTIVO')}</option></select></label></div>
    <GridTable rows={search(data.users)} cols={[...cols(['username','Usuario'],['name','Nombre'],['branch','Sucursal'],['role','Rol']),statusCol,...cols(['created_by','Registrado por'])]}/>
  </>;
  if(path==='/roles'){
    const item=data.roles.find(r=>r.id===selectedRole)||data.roles[0];
    const permissions=Array.isArray(item?.permissions)?item.permissions as Row[]:[];
    return <>
      <Title title="Roles y permisos" text="Consulta la matriz de acceso de cada rol del minimarket."/>
      <div className="artico-roles">
        <div role="group" aria-label={t('Roles disponibles')}>
          {data.roles.map(role=>{
            const selected=item?.id===role.id;
            const users=formatCount(n(role.user_count),'{count} usuario','{count} usuarios');
            const count=Array.isArray(role.permissions)?role.permissions.length:0;
            const grants=formatCount(count,'{count} permiso','{count} permisos');
            return <button key={s(role.id)} type="button" className={'artico-role-card'+(selected?' selected':'')}
              aria-pressed={selected} aria-controls="role-permissions" onClick={()=>setSelectedRole(s(role.id))}>
              <div><strong>{t(s(role.name))}</strong><small>{users} · {grants}</small></div><Status value={role.status}/>
            </button>;
          })}
        </div>
        <Panel id="role-permissions" title={t('Permisos:')+' '+t(s(item?.name))} sub={t('Operaciones asignadas al rol')}>
          <GridTable rows={permissions} cols={[...cols(['name','Permiso'],['description','Descripción']),{key:'granted',label:'Acceso',render:()=><Status value="ACTIVO"/>}]}/>
        </Panel>
      </div>
    </>;
  }
  if(path==='/sucursales')return <><Title title={t("Sucursales")} text={t("Locales, establecimientos, ubigeo y configuración tributaria.")}/><div className="artico-filters"><label>{t("Buscar")}<input value={query} placeholder={t("Código o nombre")} onChange={e=>setQuery(e.target.value)}/></label><label>{t("Estado")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("Todos")}</option><option value="ACTIVA">{t('ACTIVA')}</option><option value="INACTIVA">{t('INACTIVA')}</option></select></label></div><GridTable rows={search(data.branches.filter(r=>!branch||r.id===branch))} cols={[...cols(['code','Código'],['name','Nombre'],['address','Dirección'],['district','Distrito'],['establishment_code','Estab. SUNAT'],['tax_configuration','Configuración']),statusCol]}/></>;
  if(path==='/negocio')return <><Title title={t("Negocio")} text={t("Información registrada del negocio y sus datos tributarios.")}/><Panel title={t("Información general")}><dl className="artico-detail-grid">{cols(['trade_name','Nombre comercial'],['legal_name','Razón social'],['ruc','RUC'],['tax_address','Domicilio fiscal'],['tax_regime','Régimen tributario'],['phone','Teléfono'],['email','Correo']).map(f=><div key={f.key}><dt>{t(f.label)}</dt><dd>{s(data.business?.[f.key])}</dd></div>)}</dl></Panel></>;
  if(path==='/cajas')return <><Title title={t("Cajas")} text={t("Consulta las cajas registradoras, sus turnos y series de comprobantes.")}/><div className="artico-register-grid">{data.registers.map(r=><article className="artico-panel artico-register-card" key={s(r.id)}><div className="artico-register-head"><div><h2>{s(r.name)}</h2><p><span className="code-text">{s(r.code)}</span> · {s(r.branch)}</p></div><Status value={r.status}/></div><div className="artico-register-shift"><span>{t("Turno")}</span><Status value={r.open?'ABIERTO':'CERRADO'}/></div></article>)}</div>{!data.registers.length&&<div className="artico-panel artico-empty"><Symbol name="inbox"/><p>{t("Sin registros para esta consulta.")}</p></div>}<Panel title={t("Series por sucursal")}><GridTable rows={data.series} cols={[...cols(['branch','Sucursal'],['receipt_type','Tipo'],['series','Serie'],['last_number','Último número']),{key:'is_active',label:'Estado',render:r=><Status value={r.is_active?'ACTIVA':'INACTIVA'}/>} ]}/></Panel></>;
  return <ReportsPage data={data}/>;
}
function ReportsPage({data}:{data:Overview}){
  const [tab,setTab]=useState<'sales'|'inventory'|'cash'|'receipts'>('sales');
  const [filters,setFilters]=useState(false);const [query,setQuery]=useState('');
  const tabs=[{id:'sales',label:'Ventas'},{id:'inventory',label:'Inventario'},{id:'cash',label:'Caja'},{id:'receipts',label:'Comprobantes'}] as const;
  const fields=tab==='sales'?cols(['number','Venta'],['date','Fecha'],['branch','Sucursal'],['total','Total (PEN)'],['status','Estado']):(tab==='inventory'||tab==='receipts')?cols(['branch','Sucursal'],['type','Tipo'],['detail','Detalle'],['state','Estado']):cols(['code','Código'],['name','Caja'],['branch','Sucursal'],['status','Estado'],['shift','Turno']);
  const source:Row[]=tab==='sales'?data.report:tab==='inventory'?data.alerts.filter(r=>r.type!=='Comprobante'):tab==='receipts'?data.alerts.filter(r=>r.type==='Comprobante'):data.registers.map(r=>({...r,shift:r.open?'ABIERTO':'CERRADO'}));
  const rows=source.filter(r=>!query.trim()||Object.values(r).some(v=>s(v).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const tableCols=fields.map(f=>f.key==='total'?{...f,label:getDisplayCurrency()==='USD'?'Total (USD referencial)':f.label,render:(r:Row)=>fmt(r.total)}:['status','state','shift'].includes(f.key)?{...f,render:(r:Row)=><Status value={r[f.key]}/>} : f);
  return <section className="artico-reports" aria-labelledby="report-heading">
    <div className="report-heading"><h1 id="report-heading">{t("Reportes")}</h1><button type="button" className="artico-btn report-outline" aria-expanded={filters} aria-controls={filters?'report-filters':undefined} onClick={()=>setFilters(v=>!v)}><Symbol name="tune"/>{t("Filtros")}</button></div>
    <div className="report-tabs" role="group" aria-label={t("Tipo de reporte")}>{tabs.map(item=><button key={item.id} type="button" aria-pressed={tab===item.id} onClick={()=>{setTab(item.id);setQuery('')}}>{t(item.label)}</button>)}</div>
    {filters&&<div className="artico-filters" id="report-filters"><SearchField label="Buscar en el reporte" value={query} onChange={setQuery} placeholder="Número, sucursal o detalle"/><button type="button" className="artico-btn" onClick={()=>setQuery('')}>{t("Limpiar")}</button></div>}
    <div className="report-actions"><button type="button" className="artico-btn report-outline" disabled={!rows.length} onClick={()=>window.print()} title={t("Imprimir o guardar como PDF")}><Symbol name="picture_as_pdf"/>{t("Imprimir / PDF")}</button><button type="button" className="artico-primary" disabled={!rows.length} onClick={()=>downloadCSV(rows,fields,tab==='sales'?'ventas-del-dia.csv':tab==='inventory'?'alertas-inventario.csv':tab==='receipts'?'comprobantes-rechazados.csv':'cajas.csv')}><Symbol name="table_view"/>{t("CSV para Excel")}</button></div>
    <p className="report-description">{t(tab==='sales'?"Ventas completadas hoy · últimos 200 registros":tab==='inventory'?"Alertas de stock y vencimiento":tab==='receipts'?"Comprobantes rechazados":"Estado de cajas y turnos")}</p>
    <div className="report-desktop"><GridTable rows={rows} cols={tableCols}/></div>
    <ul className="report-mobile-list" aria-label={t("Resultados del reporte")}>
      {rows.map((r,i)=><li key={String(r.id??i)} className="report-record">
      <div className="report-record-top"><strong>{tab==='sales'?t('Venta')+' '+s(r.number):(tab==='inventory'||tab==='receipts')?t(s(r.type)):s(r.code)+' — '+s(r.name)}</strong><Status value={(tab==='inventory'||tab==='receipts')?r.state:tab==='cash'?r.shift:r.status}/></div>
      <p>{s(r.branch)}{tab==='sales'?' · '+formatBusinessTimestamp(r.date):''}</p>
      {tab==='sales'?<strong className="report-record-total">{fmt(r.total)}</strong>:(tab==='inventory'||tab==='receipts')?<p>{s(r.detail)}</p>:<Status value={r.status}/>}</li>)}
      {!rows.length&&<li className="artico-empty">{t("Sin registros para esta consulta.")}</li>}
    </ul>
    <p className="report-result-count" role="status">{formatNumber(rows.length)} {t("registros")}</p>
  </section>;
}

export function InventoryPage({path,navigate}:ReadViewProps){
  const [rows,setRows]=useState<Row[]>([]),[query,setQuery]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{let alive=true;readApi<Row[]>('/api/workspace/inventory').then(r=>{if(alive)setRows(r)}).catch(e=>{if(alive)setError(e.message)}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[]);
  const id=detailRouteId('/inventario',path);
  const selected=rows.find(r=>String(r.id)===id);
  const feedback=error?<div className="alert" role="alert">{t(error)}</div>:loading?<div className="loading-state" role="status">{t("Consultando existencias…")}</div>:null;
  if(id)return <FormPage title="Detalle de inventario" description="Consulta las existencias de tu sucursal asignada." back onBack={()=>navigate('/inventario')}>
    {feedback??(selected?<><section className="artico-panel standard-form-surface inventory-summary">
      <h2>{s(selected.name)}</h2>
      <Details fields={[{label:'Código interno',value:<span className="code-text">{s(selected.code)}</span>},{label:'Categoría',value:s(selected.category)},{label:'Stock',value:<strong>{formatNumber(selected.quantity)}</strong>},{label:'Mínimo',value:formatNumber(selected.minimum)},{label:'Costo promedio',value:formatCurrency(selected.average_cost,4)},{label:'Control de vencimiento',value:t(selected.tracks_expiration?'Sí':'No')}]}/>
    </section><Panel title={t('Lotes y fechas de vencimiento')}>{selected.tracks_expiration?<GridTable rows={Array.isArray(selected.lots)?selected.lots as Row[]:[]} cols={cols(['code','Lote'],['expires','Vencimiento'],['quantity','Disponible'])}/>:<p>{t("Este producto no controla vencimiento.")}</p>}</Panel><InventoryHistory key={id} productId={id}/></>:<div className="alert" role="alert">{t('No se encontró el producto en tu sucursal.')}</div>)}
  </FormPage>;
  return <><Title title="Existencias por sucursal" text="Consulta stock, mínimos, costos promedio y lotes de tu sucursal." action={<InventoryMovementLink navigate={navigate}/>}/><ResponsiveFilters active={!!query}><SearchField label="Buscar producto" value={query} onChange={setQuery} placeholder="Código interno, nombre o categoría"/></ResponsiveFilters>
    {feedback??<GridTable rows={rows.filter(r=>[r.code,r.name,r.category].some(v=>s(v).toLowerCase().includes(query.toLowerCase())))} cols={[...cols(['code','Código interno']),{key:'name',label:'Producto',render:r=><strong>{s(r.name)}</strong>},...cols(['category','Categoría'],['quantity','Stock'],['minimum','Mínimo'],['average_cost','Costo promedio']),{key:'alerts',label:'Alertas',render:r=><InventoryAlerts stock={r.quantity} minimum={r.minimum} expired={r.expired} expiring={r.expiring}/>},{key:'detail',label:'Acciones',render:r=><DetailButton onClick={()=>navigate(detailPath('/inventario',String(r.id)))}/>}]} empty="No hay existencias registradas para esta sucursal."/>}</>
}
function ProductDetail({id,navigate}:{id:string;navigate:ReadViewProps['navigate']}){
 const [product,setProduct]=useState<Row|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;
  readApi<Row>('/api/products/'+encodeURIComponent(id)).then(r=>{if(active){if(r.status==='ACTIVO')setProduct(r);else setError('Producto no disponible.')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[id]);
 return <FormPage title="Detalle de producto" description="Ficha de producto (solo consulta)" back onBack={()=>navigate('/precios')}>
  {loading?<div className="loading-state" role="status">{t('Consultando catálogo…')}</div>:error?<div className="alert" role="alert">{t(error)}</div>:product&&<section className="artico-panel standard-form-surface">
   <ProductIdentity product={asProduct(product)} showCode/>
   <Details fields={[{label:'Categoría',value:s(product.categoryName)},{label:'Unidad',value:unitLabel(s(product.unitOfMeasure))},{label:'Estado',value:<Status value={product.status}/>},{label:'Precio',value:<ProductPrice product={asProduct(product)}/>},{label:'Control de vencimiento',value:t(product.tracksExpiration?'Sí':'No')},{label:'Descripción',value:s(product.description)}]}/>
  </section>}
 </FormPage>
}
export function PricesPage({warehouse=false,path,navigate}:ReadViewProps&{warehouse?:boolean}){
  const [query,setQuery]=useState(''),[page,setPage]=useState(1),[data,setData]=useState<{items:Row[];total:number}>({items:[],total:0}),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const id=detailRouteId('/precios',path);
  useEffect(()=>{if(id)return;let active=true;setLoading(true);setError('');
   const timer=setTimeout(()=>readApi<{items:Row[];total:number}>('/api/products?status=ACTIVO&pageSize=10&page='+page+'&q='+encodeURIComponent(query.trim())).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)}),300);
   return()=>{active=false;clearTimeout(timer)};
  },[query,page,id]);
  if(id)return <ProductDetail key={id} id={id} navigate={navigate}/>;
  return <><Title title={warehouse?"Catálogo de productos":"Consulta de precios"} text={warehouse?"Consulta las características de los productos activos del catálogo.":"Productos activos del catálogo. Consulta el precio de venta y promociones."}/>
    <ResponsiveFilters active={!!query}><SearchField label="Buscar producto" value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Código interno, nombre o código de barras"/></ResponsiveFilters>
    {loading?<div className="loading-state" role="status">{t("Consultando catálogo…")}</div>:error?<div className="alert" role="alert">{t(error)}</div>:<GridTable rows={data.items} cols={[...cols(['code','Código interno']),{key:'name',label:'Producto',render:r=><ProductIdentity product={asProduct(r)}/>},...cols(['categoryName','Categoría']),{key:'unitOfMeasure',label:'Unidad',render:r=>unitLabel(s(r.unitOfMeasure))},{key:'salePrice',label:'Precio',render:r=><ProductPrice product={asProduct(r)}/>},{key:'details',label:'Acciones',render:r=><DetailButton onClick={()=>navigate(detailPath('/precios',String(r.id)))}/>}]}/>}
    <div className="artico-pagination"><ArticoButton compact disabled={loading||page<=1} onClick={()=>setPage(v=>v-1)}>{t("Anterior")}</ArticoButton><span>{t("Página")} {formatNumber(page)}</span><ArticoButton compact disabled={loading||page*10>=data.total} onClick={()=>setPage(v=>v+1)}>{t("Siguiente")}</ArticoButton></div>
  </>
}
