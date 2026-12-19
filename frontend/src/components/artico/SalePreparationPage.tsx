import {useEffect,useReducer,useState} from 'react';
import {t,formatCurrency,formatNumber} from '../../i18n';
import {Title,readApi} from './Management';
import {ArticoButton,SearchField} from './Controls';
import {Symbol} from './ArticoShell';
import {ProductIdentity,ProductPrice,unitLabel} from './ProductPresentation';
import {FormField} from '../ui/FormComponents';
import {useFieldValidation} from './useFieldValidation';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {OperationDialog} from '../ui/OperationDialog';
import {effectivePriceCents,quantityMilli,lineCents,cartReducer,cartSummary,initialCart,type SaleCatalogProduct} from './saleSelectionPolicy';
import './operational-workspace.css';

type Catalog={items:SaleCatalogProduct[];total:number};
const cents=(v:number)=>formatCurrency(v/100);

/** Selection step only. No checkout endpoint, payment, receipt or inventory movement is simulated. */
export function SalePreparationPage(){
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[page,setPage]=useState(1);
 const [categories,setCategories]=useState<{id:string;name:string}[]>([]);
 const [catalog,setCatalog]=useState<Catalog>({items:[],total:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const [cart,dispatch]=useReducer(cartReducer,initialCart),[clear,setClear]=useState(false);
 useBeforeUnload(cart.items.length>0,()=>dispatch({type:'clear'}));
 useEffect(()=>{let alive=true;readApi<{id:string;name:string}[]>('/api/categories').then(r=>{if(alive)setCategories(r)}).catch(()=>{});return()=>{alive=false}},[]);
 useEffect(()=>{
  let active=true;setLoading(true);setError('');
  const timer=setTimeout(()=>{
   const url='/api/products?status=ACTIVO&pageSize=12&page='+page+'&q='+encodeURIComponent(query.trim())+'&categoryId='+encodeURIComponent(category);
   readApi<Catalog>(url).then(d=>{if(active)setCatalog(d)}).catch(e=>{if(active){setError(e instanceof Error?e.message:'No se pudo consultar la información.');setCatalog({items:[],total:0})}}).finally(()=>{if(active)setLoading(false)});
  },300);
  return()=>{active=false;clearTimeout(timer)};
 },[query,category,page,reload]);
 const parsed=cart.items.map(item=>({...item,milli:quantityMilli(item.quantity,item.product.unitOfMeasure)}));
 const summary=cartSummary(cart.items);
 const errors=Object.fromEntries(parsed.filter(i=>i.milli===null).map(i=>[i.product.id,i.product.unitOfMeasure==='NIU'?'Ingresa un número entero entre 1 y 99999.':'Ingresa una cantidad positiva de hasta tres decimales.']));
 const validation=useFieldValidation(errors,id=>'sale-qty-'+id);
 return <section className="sale-page">
  <Title title="Nueva venta" text="Selecciona los productos y verifica las cantidades."/>
  <ol className="sale-stepper" aria-label={t('Pasos de la venta')}>
   <li aria-current="step"><span>1</span>{t('Selección de productos')}</li>
   <li><span>2</span>{t('Cobro y comprobante')}</li>
   <li><span>3</span>{t('Confirmación')}</li>
  </ol>
  <div className="sale-layout">
   <section className="artico-panel sale-catalog">
    <div className="artico-panel-heading"><h2>{t('Buscar productos')}</h2></div>
    <SearchField label="Buscar producto" value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Código, nombre o código de barras"/>
    <FormField id="sale-category" label="Categoría"><select value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}}><option value="">{t('Todas')}</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></FormField>
    {loading?<div className="loading-state" role="status">{t('Consultando catálogo…')}</div>:error?<div className="alert" role="alert">{t(error)} <ArticoButton compact onClick={()=>setReload(v=>v+1)}>{t('Reintentar')}</ArticoButton></div>:catalog.items.length?<div className="sale-products">
     {catalog.items.map(p=><article className="sale-product" key={p.id}>
      <ProductIdentity product={p} showCode/>
      <div className="sale-product-bottom"><div><ProductPrice product={p}/><small className="muted">/ {unitLabel(p.unitOfMeasure)}</small></div>
       <ArticoButton compact variant="primary" icon="add" disabled={effectivePriceCents(p)===null} onClick={()=>dispatch({type:'add',product:p})} aria-label={t('Agregar')+': '+p.name}>{t('Agregar')}</ArticoButton></div>
     </article>)}
    </div>:<div className="artico-empty">{t('No se encontraron productos.')}</div>}
    <div className="artico-pagination"><ArticoButton compact disabled={loading||page<=1} onClick={()=>setPage(v=>v-1)}>{t('Anterior')}</ArticoButton><span>{t('Página')} {formatNumber(page)}</span><ArticoButton compact disabled={loading||page*12>=catalog.total} onClick={()=>setPage(v=>v+1)}>{t('Siguiente')}</ArticoButton></div>
   </section>
   <section className="artico-panel sale-cart">
    <div className="artico-panel-heading"><div><h2>{t('Carrito de compra')}</h2><p aria-live="polite">{formatNumber(cart.items.length)} {t(cart.items.length===1?'producto':'productos')}</p></div><ArticoButton compact icon="delete" disabled={!cart.items.length} onClick={()=>setClear(true)}>{t('Vaciar carrito')}</ArticoButton></div>
    {cart.removed&&<div className="notice sale-undo" role="status"><span><Symbol name="info"/>{t('Producto retirado')}: {cart.removed.item.product.name}</span><ArticoButton compact icon="undo" onClick={()=>dispatch({type:'undo'})}>{t('Deshacer')}</ArticoButton><ArticoButton compact icon="close" aria-label={t('Cerrar mensaje')} onClick={()=>dispatch({type:'dismiss'})}/></div>}
    {!cart.items.length?<div className="artico-empty">{t('Agrega productos del catálogo para calcular el total.')}</div>:<ul className="sale-items">{parsed.map(i=><li key={i.product.id} className="sale-item">
     <div className="sale-item-title"><ProductIdentity product={i.product} showCode/><ArticoButton compact variant="danger" icon="close" aria-label={t('Quitar producto')+': '+i.product.name} onClick={()=>dispatch({type:'remove',id:i.product.id})}/></div>
     <div className="sale-item-values">
      <FormField id={'sale-qty-'+i.product.id} label="Cantidad" required error={validation.visible(i.product.id)}>{attrs=><div className="sale-quantity"><ArticoButton compact icon="remove" aria-label={t('Disminuir cantidad')+': '+i.product.name} disabled={i.milli===null||i.milli<=1000} onClick={()=>dispatch({type:'step',id:i.product.id,delta:-1})}/><input {...validation.bind(i.product.id)} {...attrs} aria-label={t('Cantidad')+': '+i.product.name} type="text" inputMode={i.product.unitOfMeasure==='NIU'?'numeric':'decimal'} value={i.quantity} onChange={e=>dispatch({type:'quantity',id:i.product.id,value:e.target.value})}/><ArticoButton compact icon="add" aria-label={t('Aumentar cantidad')+': '+i.product.name} disabled={i.milli===null||i.milli+1000>99999000} onClick={()=>dispatch({type:'step',id:i.product.id,delta:1})}/><small>{unitLabel(i.product.unitOfMeasure)}</small></div>}</FormField>
      <div className="sale-line-price"><small>{t('Precio unitario')}</small><strong>{cents(i.cents)}</strong></div>
      <div className="sale-line-price"><small>{t('Subtotal')}</small><strong>{i.milli===null?'—':cents(lineCents(i.cents,i.milli))}</strong></div>
     </div>
    </li>)}</ul>}
    <div className="sale-breakdown">
     <div><span>{t('Subtotal bruto')}</span><strong>{summary.valid?cents(summary.gross):'—'}</strong></div>
     <div><span>{t('Descuentos por producto')}</span><strong>{summary.valid?'− '+cents(summary.discount):'—'}</strong></div>
     <div className="sale-total"><span>{t('Total a pagar')}</span><strong aria-live="polite">{summary.valid?cents(summary.total):'—'}</strong></div>
    </div>
    <div className="sale-checkout-note" role="note"><Symbol name="info"/><span>{t('La selección funciona. El cobro, la disponibilidad de stock y el comprobante aún no están integrados.')}</span></div>
    <ArticoButton variant="primary" icon="arrow_forward" disabled>{t('Continuar al cobro')}</ArticoButton>
   </section>
  </div>
  <OperationDialog operation="discard" open={clear} onCancel={()=>setClear(false)} onConfirm={()=>{dispatch({type:'clear'});validation.reset();setClear(false)}}/>
 </section>;
}
