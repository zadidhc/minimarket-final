import {t,useLocale,localDateLocale} from '../../i18n';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { authHeader, notifySessionExpired } from '../../auth/session';
import { Symbol } from './ArticoShell';
import { StatusBadge } from './Controls';

type Row=Record<string,unknown>;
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
const fmt=(v:unknown)=>'S/ '+new Intl.NumberFormat(localDateLocale(),{minimumFractionDigits:2,maximumFractionDigits:2}).format(n(v));
const day=()=>new Intl.DateTimeFormat(localDateLocale(),{dateStyle:'full',timeZone:'America/Lima'}).format(new Date());
export function Status({value}:{value:unknown}) { return <StatusBadge value={s(value)}/>; }
export function Title({title,text,action}:{title:string;text:string;action?:ReactNode}){
  return <div className="artico-page-title"><div><h1>{t(title)}</h1><p>{t(text)}</p></div>{action}</div>
}
function Card({label,value,icon,kind='plain',detail}:{label:string;value:string;icon:string;kind?:string;detail:string}){
  return <article className="artico-kpi"><div><p>{t(label)}</p><strong>{value}</strong></div><div className={'artico-kpi-icon '+kind}><Symbol name={icon}/></div><small>{t(detail)}</small></article>
}
export function GridTable({cols,rows,empty='Sin registros para esta consulta.'}:{cols:{key:string;label:string;render?:(row:Row)=>ReactNode}[];rows:Row[];empty?:string}){
  return <div className="artico-table"><table><thead><tr>{cols.map(c=><th key={c.key} scope="col">{t(c.label)}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={String(row.id??i)}>{cols.map(c=><td key={c.key}>{c.render?c.render(row):['role','receipt_type','status','state','method','tax_regime','tax_configuration'].includes(c.key)?t(s(row[c.key])):s(row[c.key])}</td>)}</tr>)}</tbody></table>{!rows.length&&<div className="artico-empty"><Symbol name="inbox"/><p>{t(empty)}</p></div>}</div>
}
const alertCols=[{key:'branch',label:'Sucursal'},{key:'type',label:'Tipo'},{key:'detail',label:'Detalle'},{key:'state',label:'Estado',render:(r:Row)=><Status value={r.state}/>}];
function Panel({title,children,sub,action}:{title:string;children:ReactNode;sub?:string;action?:ReactNode}){
  return <section className="artico-panel"><div className="artico-panel-heading"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>{action}</div>{children}</section>;
}
export function Dashboard({data,navigate}:{data:Overview;navigate:(s:string)=>void}){
  const m=data.metrics;const max=Math.max(1,...data.byBranch.map(r=>n(r.total)));
  const paymentTotal=data.byPayment.reduce((acc,r)=>acc+n(r.total),0);
  const colors=['#38bdf8','#0f172a','#15803d','#b45309'];let start=0;
  const stops=data.byPayment.map((r,i)=>{const end=start+(paymentTotal?n(r.total)/paymentTotal*100:0);const value=colors[i%colors.length]+' '+start+'% '+end+'%';start=end;return value});
  return <>
    <Title title={t("Dashboard operativo")} text={t('Resumen consolidado de ventas, inventario crítico y comprobantes — ')+day()}/>
    <div className="artico-kpis">
      <Card label={t("Ventas del día")} value={fmt(m.sales)} icon="payments" kind="info" detail={n(m.sales_count)+' '+t('ventas completadas del día')}/>
      <Card label={t("Productos con stock bajo")} value={s(m.low_stock)} icon="warning" kind="warn" detail={t("Existencias por debajo del mínimo")}/>
      <Card label={t("Lotes por vencer")} value={s(m.expiring)} icon="schedule" kind="warn" detail={t("Vencimiento en los próximos 7 días")}/>
      <Card label={t("Lotes vencidos")} value={s(m.expired)} icon="error" kind="bad" detail={t("Lotes vencidos con saldo disponible")}/>
      <Card label={t("Turnos abiertos")} value={s(m.open_shifts)+' / '+s(m.registers)} icon="check_circle" kind="good" detail={t("Turnos abiertos / cajas activas")}/>
      <Card label={t("Comprobantes rechazados")} value={s(m.rejected)} icon="error" kind="bad" detail={t("Documentos vigentes rechazados")}/>
    </div>
    <div className="artico-charts">
      <Panel title={t("Ventas por sucursal (Hoy)")} sub={t("Montos de ventas completadas en soles (PEN)")} action={<strong>{fmt(m.sales)}</strong>}>
        <div className="artico-bars">{data.byBranch.map((r,i)=><div key={i} className="artico-bar-row"><div><span>{s(r.name)}</span><strong>{fmt(r.total)}</strong></div><div className="artico-track"><span style={{width:(n(r.total)/max*100)+'%'}}/></div></div>)}</div>
      </Panel>
      <Panel title={t("Ventas por medio de pago")} sub={t("Distribución de importes aplicados")}>
        {paymentTotal>0?<div className="artico-donut-layout"><div className="artico-donut" style={{background:'conic-gradient('+stops.join(',')+')'}}><div><strong>{data.byPayment.reduce((a,r)=>a+n(r.count),0)}</strong><small>{t("pagos")}</small></div></div><div className="artico-legend">{data.byPayment.map((r,i)=><div key={i}><span style={{background:colors[i%colors.length]}}/><strong>{t(s(r.method))}</strong><small>{fmt(r.total)}</small></div>)}</div></div>:<div className="artico-empty"><Symbol name="pie_chart"/><p>{t("Aún no hay pagos registrados hoy.")}</p></div>}
      </Panel>
    </div>
    <Panel title={t("Alertas operativas")} action={<button className="artico-text-button" onClick={()=>navigate('/reportes')}>{t("Ver todas en Reportes")} <Symbol name="arrow_forward"/></button>}>
      <GridTable rows={data.alerts.slice(0,8)} cols={alertCols} empty={t("No se encontraron alertas operativas.")}/>
    </Panel>
  </>
}
const statusCol={key:'status',label:'Estado',render:(r:Row)=><Status value={r.status}/>};
const cols=(...fields:[string,string][])=>fields.map(([key,label])=>({key,label}));
function downloadCSV(rows:Row[],fields:{key:string;label:string}[]){
  // Escape formulas and quote all fields for spreadsheet import.
  const quote=(value:unknown)=>{let text=value==null?'':String(value);if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"'};
  const csv='\uFEFF'+[fields.map(f=>quote(t(f.label))).join(';'),...rows.map(r=>fields.map(f=>quote(r[f.key])).join(';'))].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='ventas-del-dia.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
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
    const item=data.roles.find(r=>r.id===selectedRole)||data.roles[0];const permissions=Array.isArray(item?.permissions)?item.permissions as Row[]:[];
    return <><Title title={t("Roles y permisos")} text={t("Consulta la matriz de acceso de cada rol del minimarket.")}/><div className="artico-roles"><div>{data.roles.map(r=><button key={s(r.id)} className={'artico-role-card '+(item?.id===r.id?'selected':'')} onClick={()=>setSelectedRole(s(r.id))}><div><strong>{t(s(r.name))}</strong><small>{n(r.user_count)} {t('usuarios')} · {Array.isArray(r.permissions)?r.permissions.length:0} {t('permisos')}</small></div><Status value={r.status}/></button>)}</div><Panel title={t('Permisos:')+' '+t(s(item?.name))} sub={t("Operaciones asignadas al rol")}><GridTable rows={permissions} cols={[...cols(['name','Permiso'],['description','Descripción']),{key:'granted',label:'Acceso',render:()=><Status value="ACTIVO"/>}]}/></Panel></div></>
  }
  if(path==='/sucursales')return <><Title title={t("Sucursales")} text={t("Locales, establecimientos, ubigeo y configuración tributaria.")}/><div className="artico-filters"><label>{t("Buscar")}<input value={query} placeholder={t("Código o nombre")} onChange={e=>setQuery(e.target.value)}/></label><label>{t("Estado")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("Todos")}</option><option value="ACTIVA">{t('ACTIVA')}</option><option value="INACTIVA">{t('INACTIVA')}</option></select></label></div><GridTable rows={search(data.branches.filter(r=>!branch||r.id===branch))} cols={[...cols(['code','Código'],['name','Nombre'],['address','Dirección'],['district','Distrito'],['establishment_code','Estab. SUNAT'],['tax_configuration','Configuración']),statusCol]}/></>;
  if(path==='/negocio')return <><Title title={t("Negocio")} text={t("Información registrada del negocio y sus datos tributarios.")}/><Panel title={t("Información general")}><dl className="artico-detail-grid">{cols(['trade_name','Nombre comercial'],['legal_name','Razón social'],['ruc','RUC'],['tax_address','Domicilio fiscal'],['tax_regime','Régimen tributario'],['phone','Teléfono'],['email','Correo']).map(f=><div key={f.key}><dt>{t(f.label)}</dt><dd>{s(data.business?.[f.key])}</dd></div>)}</dl></Panel></>;
  if(path==='/cajas')return <><Title title={t("Cajas")} text={t("Consulta las cajas registradoras, sus turnos y series de comprobantes.")}/><Panel title={t("Cajas registradoras")}><GridTable rows={data.registers} cols={[...cols(['code','Código'],['name','Caja'],['branch','Sucursal']),statusCol,{key:'open',label:'Turno',render:r=><Status value={r.open?'ABIERTO':'CERRADO'}/>} ]}/></Panel><Panel title={t("Series por sucursal")}><GridTable rows={data.series} cols={[...cols(['branch','Sucursal'],['receipt_type','Tipo'],['series','Serie'],['last_number','Último número']),{key:'is_active',label:'Estado',render:r=><Status value={r.is_active?'ACTIVA':'INACTIVA'}/>} ]}/></Panel></>;
  const fields=cols(['number','Venta'],['date','Fecha'],['branch','Sucursal'],['total','Total (S/)']);
  return <><Title title={t("Reportes")} text={t("Ventas completadas y alertas operativas del ámbito seleccionado.")} action={<button className="artico-primary" disabled={!data.report.length} onClick={()=>downloadCSV(data.report,fields)}><Symbol name="download"/> {t("Exportar CSV")}</button>}/><div className="artico-kpis report-kpis"><Card label={t("Ventas del día")} value={fmt(data.metrics.sales)} icon="payments" kind="info" detail={t("Total de venta, con impuestos")}/><Card label={t("Operaciones")} value={s(data.metrics.sales_count)} icon="receipt_long" detail={t("Ventas completadas")}/></div><Panel title={t("Ventas del día")} sub={t("Últimos 200 registros")}><GridTable rows={data.report} cols={[...fields.slice(0,-1),{key:'total',label:'Total',render:r=>fmt(r.total)}]} empty={t("Todavía no hay ventas completadas hoy.")}/></Panel><Panel title={t("Alertas operativas")}><GridTable rows={data.alerts} cols={alertCols}/></Panel></>;
}
export function InventoryPage(){
  const [rows,setRows]=useState<Row[]>([]);const [query,setQuery]=useState('');const [error,setError]=useState('');const [loading,setLoading]=useState(true);const [selected,setSelected]=useState<Row|null>(null);
  useEffect(()=>{let alive=true;readApi<Row[]>('/api/workspace/inventory').then(r=>{if(alive)setRows(r)}).catch(e=>{if(alive)setError(e.message)}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[]);
  return <><Title title={t("Existencias por sucursal")} text={t("Consulta stock, mínimos, costos promedio y lotes de tu sucursal.")}/><div className="artico-filters"><label>{t("Buscar producto")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Código, nombre o categoría")}/></label></div>
    {error?<div className="alert" role="alert">{t(error)}</div>:loading?<div className="loading-state">{t("Consultando existencias…")}</div>:<GridTable rows={rows.filter(r=>[r.code,r.name,r.category].some(v=>s(v).toLowerCase().includes(query.toLowerCase())))} cols={[...cols(['code','Código'],['name','Producto'],['category','Categoría'],['quantity','Stock'],['minimum','Mínimo'],['average_cost','Costo promedio']),{key:'detail',label:'Detalle',render:r=><button className="artico-text-button" onClick={()=>setSelected(r)}>{t("Ver detalle")}</button>}]} empty={t("No hay existencias registradas para esta sucursal.")}/>}
    {selected&&<Panel title={s(selected.name)} action={<button className="artico-text-button" onClick={()=>setSelected(null)}>{t("Cerrar detalle")}</button>}><p>Stock: {s(selected.quantity)} · {t('Costo promedio')}: S/ {s(selected.average_cost)}</p>{selected.tracks_expiration?<GridTable rows={Array.isArray(selected.lots)?selected.lots as Row[]:[]} cols={cols(['code','Lote'],['expires','Vencimiento'],['quantity','Disponible'])}/>:<p>{t("Este producto no controla vencimiento.")}</p>}</Panel>}</>
}
export function PricesPage(){
  const [query,setQuery]=useState('');const [page,setPage]=useState(1);const [data,setData]=useState<{items:Row[];total:number}>({items:[],total:0});const [error,setError]=useState('');const [loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;setLoading(true);setError('');readApi<{items:Row[];total:number}>('/api/products?status=ACTIVO&pageSize=10&page='+page+'&q='+encodeURIComponent(query)).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[query,page]);
  const rows=useMemo(()=>Array.isArray(data.items)?data.items:[],[data]);
  return <><Title title={t("Consulta de precios")} text={t("Productos activos del catálogo. Consulta el precio de venta y promociones.")}/><div className="artico-filters"><label>{t("Buscar producto")}<input value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder={t("Código, nombre o código de barras")}/></label></div>{loading?<div className="loading-state">{t("Consultando catálogo…")}</div>:error?<div className="alert">{t(error)}</div>:<GridTable rows={rows} cols={[...cols(['code','Código'],['name','Producto'],['categoryName','Categoría']),{key:'salePrice',label:'Precio normal',render:r=>fmt(r.salePrice)},{key:'promotionalPrice',label:'Precio promocional',render:r=>r.promotionalPrice!=null&&new Date(String(r.promotionStartAt)).getTime()<=Date.now()&&Date.now()<=new Date(String(r.promotionEndAt)).getTime()?fmt(r.promotionalPrice):'—'}]}/>}<div className="artico-pagination"><button disabled={page<=1} onClick={()=>setPage(v=>v-1)}>{t("Anterior")}</button><span>{t("Página")} {page}</span><button disabled={page*10>=data.total} onClick={()=>setPage(v=>v+1)}>{t("Siguiente")}</button></div></>
}
