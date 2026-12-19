import {apiResult} from '../../network/apiResult';
import {apiFetch} from '../../network/browserConnection';
import { InventoryAlerts,InventoryHistory,InventoryMovementLink,type InventorySnapshot } from './InventoryControls';
import { ReportsPage } from './ReportsPage';
import {t,formatCurrency,formatNumber,formatDate,formatCalendarDate,formatBusinessTimestamp,getDisplayCurrency} from '../../i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { authHeader, notifySessionExpired } from '../../auth/session';
import { Symbol } from './ArticoShell';
import { ArticoButton, StatusBadge, SearchField, ResponsiveFilters } from './Controls';

import {FormPage} from '../ui/FormComponents';
import {Feedback} from '../ui/Feedback';
import './prices-directory.css';
import {detailRouteId,detailPath} from '../ui/formPolicy';
import {ProductIdentity,ProductPrice,ProductStock,branchStockUrl,unitLabel,type CatalogPresentation,type BranchStock} from './ProductPresentation';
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
  const r=await apiFetch(url,{headers:authHeader()});
  if(r.status===401)notifySessionExpired();
  return apiResult<T>(r,'No se pudo consultar la información. Actualiza la vista para intentarlo otra vez.');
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
export function AdminPage({path,data,branch,navigate}:{path:string;data:Overview;branch:string;navigate:(s:string)=>void}){
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('');
  const [role,setRole]=useState('');
  useEffect(()=>{setQuery('');setStatus('');setRole('')},[path]);
  const search=(rows:Row[])=>rows.filter(r=>(!query||Object.values(r).some(v=>s(v).toLowerCase().includes(query.toLowerCase())))&&(!status||r.status===status)&&(!role||r.role===role));
  if(path==='/dashboard')return <Dashboard data={data} navigate={navigate}/>;
  if(path==='/usuarios')return <>
    <Title title={t("Usuarios")} text={t("Consulta las cuentas y su asignación por sucursal y rol.")}/>
    <div className="artico-filters"><label>{t("Buscar")}<input placeholder={t("Usuario o nombre")} value={query} onChange={e=>setQuery(e.target.value)}/></label><label>{t("Rol")}<select value={role} onChange={e=>setRole(e.target.value)}><option value="">{t("Todos")}</option>{data.roles.map(r=><option key={s(r.id)} value={s(r.name)}>{t(s(r.name))}</option>)}</select></label><label>{t("Estado")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("Todos")}</option><option value="ACTIVO">{t('ACTIVO')}</option><option value="INACTIVO">{t('INACTIVO')}</option></select></label></div>
    <GridTable rows={search(data.users)} cols={[...cols(['username','Usuario'],['name','Nombre'],['branch','Sucursal'],['role','Rol']),statusCol,...cols(['created_by','Registrado por'])]}/>
  </>;
  if(path==='/sucursales')return <><Title title={t("Sucursales")} text={t("Locales, establecimientos, ubigeo y configuración tributaria.")}/><div className="artico-filters"><label>{t("Buscar")}<input value={query} placeholder={t("Código o nombre")} onChange={e=>setQuery(e.target.value)}/></label><label>{t("Estado")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("Todos")}</option><option value="ACTIVA">{t('ACTIVA')}</option><option value="INACTIVA">{t('INACTIVA')}</option></select></label></div><GridTable rows={search(data.branches.filter(r=>!branch||r.id===branch))} cols={[...cols(['code','Código'],['name','Nombre'],['address','Dirección'],['district','Distrito'],['establishment_code','Estab. SUNAT'],['tax_configuration','Configuración']),statusCol]}/></>;
  if(path==='/negocio')return <><Title title={t("Negocio")} text={t("Información registrada del negocio y sus datos tributarios.")}/><Panel title={t("Información general")}><dl className="artico-detail-grid">{cols(['trade_name','Nombre comercial'],['legal_name','Razón social'],['ruc','RUC'],['tax_address','Domicilio fiscal'],['tax_regime','Régimen tributario'],['phone','Teléfono'],['email','Correo']).map(f=><div key={f.key}><dt>{t(f.label)}</dt><dd>{s(data.business?.[f.key])}</dd></div>)}</dl></Panel></>;
  if(path==='/cajas')return <><Title title={t("Cajas")} text={t("Consulta las cajas registradoras, sus turnos y series de comprobantes.")}/><div className="artico-register-grid">{data.registers.map(r=><article className="artico-panel artico-register-card" key={s(r.id)}><div className="artico-register-head"><div><h2>{s(r.name)}</h2><p><span className="code-text">{s(r.code)}</span> · {s(r.branch)}</p></div><Status value={r.status}/></div><div className="artico-register-shift"><span>{t("Turno")}</span><Status value={r.open?'ABIERTO':'CERRADO'}/></div></article>)}</div>{!data.registers.length&&<div className="artico-panel artico-empty"><Symbol name="inbox"/><p>{t("Sin registros para esta consulta.")}</p></div>}<Panel title={t("Series por sucursal")}><GridTable rows={data.series} cols={[...cols(['branch','Sucursal'],['receipt_type','Tipo'],['series','Serie'],['last_number','Último número']),{key:'is_active',label:'Estado',render:r=><Status value={r.is_active?'ACTIVA':'INACTIVA'}/>} ]}/></Panel></>;
  return <ReportsPage branch={branch}/>;
}

function InventorySummary({snapshot}:{snapshot:InventorySnapshot}){
  return <>
    <section className="artico-panel standard-form-surface inventory-summary">
      <h2>{snapshot.name}</h2>
      <Details fields={[
        {label:'Código interno',value:<span className="code-text">{snapshot.code}</span>},
        {label:'Categoría',value:snapshot.category??'—'},
        {label:'Stock',value:<strong>{formatNumber(snapshot.stock)}</strong>},
        {label:'Mínimo',value:formatNumber(snapshot.minimum)},
        {label:'Costo promedio',value:formatCurrency(snapshot.averageCost,4)},
        {label:'Control de vencimiento',value:t(snapshot.tracked?'Sí':'No')},
      ]}/>
    </section>
    <Panel title={t('Lotes y fechas de vencimiento')}>
      {snapshot.tracked?<GridTable rows={snapshot.lots} cols={cols(['code','Lote'],['expirationDate','Vencimiento'],['quantity','Disponible']).map(c=>
        c.key==='expirationDate'?{...c,render:(lot:Row)=>formatCalendarDate(lot.expirationDate)}:c)}/>
        :<p>{t('Este producto no controla vencimiento.')}</p>}
    </Panel>
  </>;
}

const INVENTORY_PAGE_SIZE=25;
type InventoryResult={items:Row[];total:number};
export function InventoryPage({path,navigate}:ReadViewProps){
  const id=detailRouteId('/inventario',path);
  const [query,setQuery]=useState(''),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
  const [data,setData]=useState<InventoryResult|null>(null),[error,setError]=useState('');
  useEffect(()=>{
    if(id)return;
    let active=true;
    const timer=setTimeout(()=>{
      const params=new URLSearchParams({q:query,page:String(page),pageSize:String(INVENTORY_PAGE_SIZE)});
      readApi<InventoryResult>('/api/workspace/inventory/list?'+params).then(result=>{if(active)setData(result)})
        .catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo consultar la información.')});
    },query?180:0);
    return()=>{active=false;clearTimeout(timer)};
  },[id,query,page,retry]);
  if(id)return <FormPage title="Detalle de inventario" description="Consulta las existencias de tu sucursal asignada." back onBack={()=>navigate('/inventario')}>
    <InventoryHistory key={id} productId={id} renderSummary={snapshot=><InventorySummary snapshot={snapshot}/>}/>
  </FormPage>;
  const goPage=(next:number)=>{setData(null);setError('');setPage(next)};
  return <>
    <Title title="Existencias por sucursal" text="Consulta stock, mínimos, costos promedio y lotes de tu sucursal." action={<InventoryMovementLink navigate={navigate}/>}/>
    <ResponsiveFilters active={Boolean(query.trim())}>
      <SearchField label="Buscar producto" value={query} onChange={value=>{
        const next=value.slice(0,160);
        if(next===query)return;
        setError('');setData(null);setQuery(next);setPage(1);
      }} placeholder="Código interno, nombre o categoría"/>
    </ResponsiveFilters>
    {error?<div className="alert" role="alert">{t(error)} <ArticoButton compact onClick={()=>{setError('');setData(null);setRetry(n=>n+1)}}>{t('Reintentar')}</ArticoButton></div>
      :!data?<div className="loading-state" role="status">{t('Consultando existencias…')}</div>
      :<>
        <p className="result" role="status">{formatNumber(data.total)} {t(data.total===1?'producto encontrado':'productos encontrados')}</p>
        <GridTable rows={data.items} cols={[
          ...cols(['code','Código interno']),{key:'name',label:'Producto',render:r=><strong>{s(r.name)}</strong>},
          ...cols(['category','Categoría'],['quantity','Stock'],['minimum','Mínimo'],['average_cost','Costo promedio']),
          {key:'alerts',label:'Alertas',render:r=><InventoryAlerts stock={r.quantity} minimum={r.minimum} expired={r.expired} expiring={r.expiring}/>},
          {key:'detail',label:'Acciones',render:r=><DetailButton onClick={()=>navigate(detailPath('/inventario',String(r.id)))}/>},
        ]} empty="No se encontraron productos para esta consulta."/>
      </>}
    <nav className="artico-pagination" aria-label={t('Páginas de existencias')}>
      <ArticoButton compact disabled={!data||page<=1} onClick={()=>goPage(page-1)}>{t('Anterior')}</ArticoButton>
      <span>{t('Página')} {formatNumber(page)}</span>
      <ArticoButton compact disabled={!data||page*INVENTORY_PAGE_SIZE>=data.total} onClick={()=>goPage(page+1)}>{t('Siguiente')}</ArticoButton>
    </nav>
  </>;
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
export function PricesPage({warehouse=false,stockMode,path,navigate}:ReadViewProps&{warehouse?:boolean;stockMode?:'sellable'|'physical'}){
  const [query,setQuery]=useState(''),[page,setPage]=useState(1),[data,setData]=useState<{items:Row[];total:number}>({items:[],total:0}),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const [categoryId,setCategoryId]=useState('');
  const [categories,setCategories]=useState<{id:string;name:string}[]|null>(null);
  const [categoryError,setCategoryError]=useState(false),[categoryRetry,setCategoryRetry]=useState(0);
  const [retry,setRetry]=useState(0);
  const [availability,setAvailability]=useState<Record<string,BranchStock>>({}),[stockError,setStockError]=useState(false),[stockRetry,setStockRetry]=useState(0);
  const id=detailRouteId('/precios',path);
  useEffect(()=>{
   setAvailability({});setStockError(false);
   if(id||!stockMode||!data.items.length)return;
   let active=true;
   readApi<BranchStock[]>(branchStockUrl(stockMode,data.items.map(p=>String(p.id))))
    .then(rows=>{if(active)setAvailability(Object.fromEntries(rows.map(row=>[row.id,row])))})
    .catch(()=>{if(active)setStockError(true)});
   return()=>{active=false};
  },[data,id,stockMode,stockRetry]);
  useEffect(()=>{
    if(id)return;
    let active=true;setCategoryError(false);
    readApi<{id:string;name:string}[]>('/api/categories')
      .then(rows=>{if(active)setCategories(rows)})
      .catch(()=>{if(active)setCategoryError(true)});
    return()=>{active=false};
  },[id,categoryRetry]);
  useEffect(()=>{if(id)return;let active=true;setLoading(true);setError('');
   const params=new URLSearchParams({status:'ACTIVO',pageSize:'10',page:String(page),q:query.trim()});
   if(categoryId)params.set('categoryId',categoryId);
   const timer=setTimeout(()=>readApi<{items:Row[];total:number}>('/api/products?'+params)
     .then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)}),query.trim()?250:0);
   return()=>{active=false;clearTimeout(timer)};
  },[query,page,id,categoryId,retry]);
  if(id)return <ProductDetail key={id} id={id} navigate={navigate}/>;
  return <section className="product-directory"><Title title={warehouse?"Catálogo de productos":"Consulta de precios"} text={warehouse?"Consulta las características de los productos activos del catálogo.":stockMode?"Consulta precios, promociones y stock vendible de tu sucursal.":"Productos activos del catálogo. Consulta el precio de venta y promociones."}/>
    <ResponsiveFilters className="artico-filters prices-filters" active={Boolean(query.trim()||categoryId)}>
      <SearchField label="Buscar producto" value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Código interno, nombre o código de barras"/>
      <div className="filter-group prices-category">
        <label htmlFor="prices-category">{t('Categoría')}</label>
        <select id="prices-category" value={categoryId} disabled={!categories} onChange={event=>{setCategoryId(event.target.value);setPage(1)}}>
          <option value="">{t('Todas las categorías')}</option>
          {categories?.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </div>
      {(query.trim()||categoryId)&&<ArticoButton onClick={()=>{setQuery('');setCategoryId('');setPage(1)}}>{t('Limpiar filtros')}</ArticoButton>}
    </ResponsiveFilters>
    {categoryError&&<Feedback tone="warning" title="No se pudieron consultar las categorías"
      detail="La búsqueda de productos sigue disponible."
      actions={<ArticoButton compact onClick={()=>setCategoryRetry(n=>n+1)}>{t('Reintentar')}</ArticoButton>}/>}
    {!loading&&!error&&<p className="result" role="status">{formatNumber(data.total)} {t(data.total===1?'producto encontrado':'productos encontrados')}</p>}
    {stockError&&!loading&&!error&&<p className="notice" role="status">{t('No se pudieron verificar las existencias de la sucursal.')} <ArticoButton compact onClick={()=>setStockRetry(v=>v+1)}>{t('Reintentar')}</ArticoButton></p>}
    {loading?<div className="loading-state" role="status">{t("Consultando catálogo…")}</div>:error?<Feedback tone="error" title="Consulta del catálogo interrumpida" detail={error}
      actions={<ArticoButton compact onClick={()=>setRetry(n=>n+1)}>{t('Reintentar')}</ArticoButton>}/>:<GridTable rows={data.items} empty={query.trim()||categoryId?'Sin resultados para estos filtros.':'Sin registros para esta consulta.'} cols={[...cols(['code','Código interno']),{key:'name',label:'Producto',render:r=><ProductIdentity product={asProduct(r)}/>},...cols(['categoryName','Categoría']),{key:'unitOfMeasure',label:'Unidad',render:r=>unitLabel(s(r.unitOfMeasure))},{key:'salePrice',label:'Precio',render:r=><ProductPrice product={asProduct(r)}/>},...(stockMode?[{key:'stock',label:stockMode==='sellable'?'Stock vendible':'Stock en sucursal',render:(r:Row)=><ProductStock availability={availability[String(r.id)]} unit={String(r.unitOfMeasure)}/>}]:[]),{key:'details',label:'Acciones',render:r=><DetailButton onClick={()=>navigate(detailPath('/precios',String(r.id)))}/>}]}/>}
    <div className="artico-pagination"><ArticoButton compact disabled={loading||page<=1} onClick={()=>setPage(v=>v-1)}>{t("Anterior")}</ArticoButton><span>{t("Página")} {formatNumber(page)}</span><ArticoButton compact disabled={loading||page*10>=data.total} onClick={()=>setPage(v=>v+1)}>{t("Siguiente")}</ArticoButton></div>
  </section>
}
