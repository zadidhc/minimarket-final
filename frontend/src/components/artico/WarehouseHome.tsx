import {useEffect,useState} from 'react';
import {t,formatNumber,formatCurrency,formatBusinessTimestamp} from '../../i18n';
import {Title,GridTable,readApi} from './Management';
import {ArticoButton,StatusBadge} from './Controls';
import {Symbol} from './ArticoShell';
import {entryCode} from './Receiving';
import './operational-workspace.css';

type Row = Record<string,unknown>;
type Result = {items:Row[];total:number};
type DashboardData = {inventory:Row[];receipts:Result;pending:Result};
export function WarehouseHome({navigate}:{navigate:(path:string)=>void}){
  const [data,setData]=useState<DashboardData|null>(null);
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true;setError('');setData(null);
    Promise.all([
      readApi<Row[]>('/api/workspace/inventory'),
      readApi<Result>('/api/stock-receipts?page=1&pageSize=5'),
      readApi<Result>('/api/stock-receipts?status=PENDIENTE&page=1&pageSize=1')
    ]).then(([inventory,receipts,pending])=>{if(active)setData({inventory,receipts,pending})})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo consultar la información.')});
    return()=>{active=false};
  },[refresh]);
  return <section className="warehouse-home">
    <Title title="Inicio de almacén" text="Consulta tus existencias y gestiona las entradas de mercadería de tu sucursal."
      action={<ArticoButton variant="primary" icon="add" onClick={()=>navigate('/entradas/nueva')}>{t('Nueva entrada')}</ArticoButton>}/>
    <div className="artico-kpis operational-kpis">
      <article className="artico-kpi"><div><p>{t('Productos registrados en existencias')}</p><strong>{data?formatNumber(data.inventory.length):'—'}</strong></div><div className="artico-kpi-icon info"><Symbol name="inventory"/></div><small>{t('Consulta de hasta 500 registros')}</small></article>
      <article className="artico-kpi"><div><p>{t('Productos con stock bajo')}</p><strong>{data?formatNumber(data.inventory.filter(r=>Number(r.quantity)<=Number(r.minimum)).length):'—'}</strong></div><div className="artico-kpi-icon warn"><Symbol name="warning"/></div><small>{t('Según las existencias consultadas')}</small></article>
      <article className="artico-kpi"><div><p>{t('Entradas pendientes')}</p><strong>{data?formatNumber(data.pending.total):'—'}</strong></div><div className="artico-kpi-icon info"><Symbol name="pending_actions"/></div><small>{t('Por revisar o confirmar')}</small></article>
    </div>
    <section className="artico-panel operational-actions">
      <div className="artico-panel-heading"><h2>{t('Acciones frecuentes')}</h2></div>
      <div className="operational-action-grid">
        <ArticoButton icon="inventory" onClick={()=>navigate('/inventario')}>{t('Consultar existencias')}</ArticoButton>
        <ArticoButton icon="move_to_inbox" onClick={()=>navigate('/entradas')}>{t('Consultar entradas')}</ArticoButton>
        <ArticoButton icon="inventory_2" onClick={()=>navigate('/precios')}>{t('Catálogo de productos')}</ArticoButton>
      </div>
    </section>
    {error?<div className="alert" role="alert">{t(error)} <ArticoButton compact onClick={()=>setRefresh(v=>v+1)}>{t('Reintentar')}</ArticoButton></div>:!data?<div className="loading-state" role="status">{t('Consultando existencias…')}</div>
      :<section className="artico-panel">
        <div className="artico-panel-heading"><div><h2>{t('Entradas recientes')}</h2><p>{t('Últimas cinco entradas de tu sucursal')}</p></div><ArticoButton compact onClick={()=>navigate('/entradas')}>{t('Ver todas las entradas')}</ArticoButton></div>
        <GridTable rows={data.receipts.items} cols={[
          {key:'id',label:'N.° entrada',render:r=>entryCode(String(r.id),String(r.receivedAt))},
          {key:'supplierName',label:'Proveedor'},{key:'receivedAt',label:'Fecha',render:r=>formatBusinessTimestamp(r.receivedAt)},
          {key:'total',label:'Total',render:r=>formatCurrency(r.total)},
          {key:'status',label:'Estado',render:r=><StatusBadge value={String(r.status)}/>},
          {key:'detail',label:'Detalle',render:r=><ArticoButton compact icon="visibility" onClick={()=>navigate('/entradas/'+String(r.id))}>{t('Ver detalle')}</ArticoButton>}
        ]} empty="Aún no hay entradas registradas en tu sucursal."/>
      </section>}
  </section>;
}
