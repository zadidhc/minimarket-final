import {Feedback} from '../ui/Feedback';
import {connection,useConnection} from '../../network/browserConnection';
import {useEffect,useReducer,useRef,useState} from 'react';
import {t,formatNumber} from '../../i18n';
import {Title,readApi} from './Management';
import {ArticoButton,SearchField,StatusBadge} from './Controls';
import {Symbol} from './ArticoShell';
import {ProductIdentity,ProductPrice,ProductStock,branchStockUrl,unitLabel,type BranchStock} from './ProductPresentation';
import {FormField} from '../ui/FormComponents';
import {useFieldValidation} from './useFieldValidation';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {OperationDialog} from '../ui/OperationDialog';
import {effectivePriceCents,quantityMilli,lineCents,cartReducer,cartSummary,cartIncreaseBlockReason,catalogAddMilli,initialCart,type SaleCatalogProduct} from './saleSelectionPolicy';
import {CustomerSelector,type CustomerRecord} from './Customers';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {SaleCheckout,SaleOutcome,SaleRequestError,sendSale,pen,type SaleDetail,type SaleHead,type CashTurn} from './SaleCheckout';
import './operational-workspace.css';
import './sale-preparation.css';

type Catalog={items:SaleCatalogProduct[];total:number};
const cents=(v:number)=>pen(v/100);
const itemPrice=(v:string)=>Math.round(Number(v)*100);

function SaleSteps({step}:{step:1|2|3}){
 const labels=['Selección de productos','Cobro y comprobante','Confirmación'] as const;
 return <ol className="sale-stepper" aria-label={t('Pasos de la venta')}>
  {labels.map((label,index)=><li key={label} aria-current={index+1===step?'step':undefined} data-complete={index+1<step||undefined}>
   <span>{index+1<step?<Symbol name="check"/>:index+1}</span>{t(label)}
   {index+1<step&&<small className="sr-only"> {t('Completado')}</small>}
  </li>)}
 </ol>;
}

export function SalePreparationPage({navigate,saleId=null}:{navigate?:(path:string)=>void;saleId?:string|null}={}){
 const {revision}=useConnection();
 const suspended=connection.isSuspended('/api/sales');
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[page,setPage]=useState(1);
 const [categories,setCategories]=useState<{id:string;name:string}[]>([]);
 const [catalog,setCatalog]=useState<Catalog>({items:[],total:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const [cart,dispatch]=useReducer(cartReducer,initialCart),[clear,setClear]=useState(false);
 const [lastAdded,setLastAdded]=useState<string|null>(null);
 const [draftId,setDraftId]=useState<string|null>(null),[detail,setDetail]=useState<SaleDetail|null>(null);
 const [sales,setSales]=useState<SaleHead[]>([]),[turn,setTurn]=useState<CashTurn['shift']>(null);
 const [turnLoading,setTurnLoading]=useState(true),[turnError,setTurnError]=useState('');
 const [historyError,setHistoryError]=useState(''),[retry,setRetry]=useState(0);
 const [needsReview,setNeedsReview]=useState(false);
 const [busy,setBusy]=useState(false),[operationError,setOperationError]=useState(''),[notice,setNotice]=useState('');
 const [recover,setRecover]=useState<string|null>(null),[cancelOpen,setCancelOpen]=useState(false);
 useEffect(()=>{if(suspended&&!busy)setCancelOpen(false)},[suspended,busy]);
 const [customer,setCustomer]=useState<CustomerRecord|null>(null);
 const [availability,setAvailability]=useState<Record<string,BranchStock>>({});
 const [availabilityError,setAvailabilityError]=useState('');
 const [dirty,setDirty]=useState(false);
 const [paymentDirty,setPaymentDirty]=useState(false);
 const [entryLoading,setEntryLoading]=useState(Boolean(saleId)),[entryError,setEntryError]=useState('');
 const [entryRetry,setEntryRetry]=useState(0);
 const [hasMore,setHasMore]=useState(false);
 const newSaleHeading=useRef<HTMLHeadingElement>(null);
 const verifiedRevision=useRef(revision);
 useEffect(()=>{
  if(verifiedRevision.current===revision)return;
  verifiedRevision.current=revision;
  if(detail?.status==='PENDIENTE')void showSale(detail.id);
  setRetry(v=>v+1);
 },[revision]);
 useEffect(()=>{let live=true;
  setTurnLoading(true);setTurnError('');setHistoryError('');
  readApi<CashTurn>('/api/cash-shifts/current').then(result=>{if(live)setTurn(result.shift?.status==='ABIERTO'?result.shift:null)})
   .catch(e=>{if(live){setTurn(null);setTurnError(e.message)}}).finally(()=>{if(live)setTurnLoading(false)});
  readApi<SaleHead[]>('/api/sales').then(result=>{if(live){setSales(result);setHasMore(result.length===50)}})
   .catch(e=>{if(live)setHistoryError(e.message)});
  return()=>{live=false};
 },[retry]);
 useEffect(()=>{let live=true;setAvailability({});setAvailabilityError('');
  if(catalog.items.length)readApi<BranchStock[]>(branchStockUrl('sellable',catalog.items.map(p=>p.id)))
   .then(rows=>{if(live)setAvailability(Object.fromEntries(rows.map(p=>[p.id,p])))})
   .catch(e=>{if(live)setAvailabilityError(e.message)});
  return()=>{live=false}
 },[catalog,retry,revision]);
 const cartHeading=useRef<HTMLHeadingElement>(null);
 function goToCart(){
  const target=cartHeading.current;
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'start'});
 }
 function changeItem(action:Extract<Parameters<typeof dispatch>[0],{id:string}>){
  setLastAdded(current=>current===action.id?null:current);
  setDirty(true);
  dispatch(action);
 }
 function clearCart(){
  setLastAdded(null);
  dispatch({type:'clear'});
  setDirty(draftId!==null);
 }
 function newSale(){
  if(saleId&&navigate){navigate('/ventas/nueva');return}
  setDetail(null);setDraftId(null);setCustomer(null);setDirty(false);setOperationError('');setNeedsReview(false);
  setLastAdded(null);dispatch({type:'clear'});
  requestAnimationFrame(()=>newSaleHeading.current?.focus());
 }
 useBeforeUnload(dirty||paymentDirty,()=>{dispatch({type:'clear'});setDirty(false);setPaymentDirty(false)});
 useEffect(()=>{
  if(!saleId)return;
  let active=true;
  setEntryLoading(true);setEntryError('');
  readApi<SaleDetail>('/api/sales/'+saleId).then(value=>{
   if(active){loadItems(value);setDetail(value)}
  }).catch(e=>{if(active)setEntryError(e instanceof Error?e.message:'No se pudo consultar la información.')})
   .finally(()=>{if(active)setEntryLoading(false)});
  return()=>{active=false};
 },[saleId,entryRetry]);
 async function showSale(id:string){
  setBusy(true);setOperationError('');setNotice('');
  try{const value=await readApi<SaleDetail>('/api/sales/'+id);loadItems(value);setDetail(value)}
  catch(e){setOperationError((e as Error).message)}finally{setBusy(false)}
 }
 function loadItems(value:SaleDetail){
  setNeedsReview(false);setPaymentDirty(false);
  dispatch({type:'restore',items:value.items.map(i=>({
   product:{id:i.productId,name:i.name,code:i.code,unitOfMeasure:i.unitOfMeasure,imageUrl:i.imageUrl,categoryName:'',status:'ACTIVO',salePrice:Number(i.unitPrice)},
   quantity:String(Number(i.quantity)),cents:itemPrice(i.unitPrice)-itemPrice(i.unitDiscount),regularCents:itemPrice(i.unitPrice),
  }))});
  setDirty(false);setLastAdded(null);setDraftId(value.id);setCustomer(value.customer?{id:value.customer.id,document_type:value.customer.type as CustomerRecord['document_type'],document_number:value.customer.number,legal_name:value.customer.name,phone:null,email:null,person_type:'POR_VERIFICAR'}:null);
 }
 async function persist(openPayment:boolean){
  if(suspended)return;
  setOperationError('');setNotice('');if(!validation.check())return;
  setBusy(true);
  try{
   const value=await sendSale<SaleDetail>('/api/sales'+(draftId?'/'+draftId:''),draftId?'PUT':'POST',
    {customerId:customer?.id??null,items:cart.items.map(i=>({productId:i.product.id,quantity:i.quantity}))});
   loadItems(value);
   setSales(rows=>[value,...rows.filter(r=>r.id!==value.id)]);
   if(openPayment)setDetail(value);else setNotice('Borrador guardado. No se movió el inventario.');
  }catch(e){setOperationError((e as Error).message)}finally{setBusy(false)}
 }
 async function settle(cancel:boolean,input?:unknown){
  if(!detail||suspended)return;
  setBusy(true);setOperationError('');
  try{
   const value=await sendSale<SaleDetail>('/api/sales/'+detail.id+(cancel?'/cancel':'/confirm'),'POST',input);
   setDetail(value);setDirty(false);setPaymentDirty(false);setSales(rows=>rows.map(row=>row.id===detail.id?value:row));setRetry(v=>v+1);
  }catch(e){
   if(e instanceof SaleRequestError&&e.code==='SALE_DRAFT_CHANGED')setNeedsReview(true);
   setOperationError((e as Error).message);
  }finally{setBusy(false);setCancelOpen(false)}
 }
 async function moreSales(){
  if(!sales.length)return;
  try{const rows=await readApi<SaleHead[]>('/api/sales?before='+sales[sales.length-1]!.id);
   setSales(prev=>[...prev,...rows.filter(r=>!prev.some(p=>p.id===r.id))]);setHasMore(rows.length===50)
  }catch(e){setHistoryError((e as Error).message)}
 }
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
 const byProduct=new Map(parsed.map(item=>[item.product.id,item]));
 const summary=cartSummary(cart.items);
 const errors=Object.fromEntries(parsed.filter(i=>i.milli===null).map(i=>[i.product.id,i.product.unitOfMeasure==='NIU'?'Ingresa un número entero entre 1 y 9999.':'Ingresa una cantidad positiva de hasta tres decimales.']));
 const validation=useFieldValidation(errors,id=>'sale-qty-'+id);
 const goHistory=navigate?()=>navigate('/ventas'):undefined;
 if(entryLoading||entryError)return <section className="sale-page">
  <Title title="Punto de venta" text="Consulta la venta registrada."/>
  {entryLoading?<p className="loading-state" role="status">{t('Consultando venta…')}</p>
   :<Feedback tone="error" title="No se pudo consultar la venta" detail={entryError} actions={<>
    {goHistory&&<ArticoButton icon="arrow_back" onClick={goHistory}>{t('Volver a ventas')}</ArticoButton>}
    <ArticoButton onClick={()=>setEntryRetry(value=>value+1)}>{t('Reintentar')}</ArticoButton>
   </>}/>}
 </section>;
 if(detail?.status==='PENDIENTE'&&turnLoading)return <p role="status">{t('Consultando turno de caja…')}</p>;
 if(detail?.status==='PENDIENTE'&&(!turn||detail.cashShiftId&&turn.id!==detail.cashShiftId))return <section className="sale-page">
  <Title title="Punto de venta" text="Registra ventas del turno abierto."/>
  <SaleSteps step={2}/>
  <Feedback tone="warning" title="El borrador no pertenece al turno activo" detail={turnError||"Solo puedes editar o cobrar un borrador de tu turno activo."}
   actions={<>{goHistory&&<ArticoButton icon="arrow_back" onClick={goHistory}>{t('Volver a ventas')}</ArticoButton>}
   {navigate&&<ArticoButton icon="schedule" onClick={()=>navigate('/turnos-caja')}>{t('Ir a turnos de caja')}</ArticoButton>}</>}/>
 </section>;
 if(detail?.status==='PENDIENTE'&&turn)return <section className="sale-page">
  <Title title="Punto de venta" text="Registra ventas del turno abierto."/>
  <SaleSteps step={2}/>
  <SaleCheckout onDirty={setPaymentDirty} key={detail.id+':'+detail.items.map(item=>item.id).join(',')} sale={detail} busy={busy} needsReview={needsReview||suspended} onReload={()=>{void showSale(detail.id)}} error={operationError} onConfirm={input=>settle(false,input)} onCancel={()=>setCancelOpen(true)} onEdit={()=>{setDetail(null);setPaymentDirty(false);setOperationError('');requestAnimationFrame(()=>cartHeading.current?.focus())}}/>
  <ConfirmDialog open={cancelOpen} title="Cancelar venta" message={t('El borrador se cancelará. No se registrarán pagos ni movimientos de inventario.')} variant="danger" loading={busy} onCancel={()=>setCancelOpen(false)} onConfirm={()=>{void settle(true)}}/>
 </section>;
 if(detail&&detail.status!=='PENDIENTE')return <section className="sale-page">
  <Title title="Punto de venta" text="Consulta la venta registrada."/>
  {detail.status==='COMPLETADA'&&<SaleSteps step={3}/>}
  <SaleOutcome key={detail.id} sale={detail} onBack={newSale} onHistory={goHistory}
   onReceipt={navigate&&detail.receipt?.id?()=>navigate('/comprobantes/'+detail.receipt!.id):undefined}/>
 </section>;
 return <section className="sale-page">
  <Title title="Punto de venta" text="Registra ventas del turno abierto."
   action={cart.items.length>0?<ArticoButton compact icon="shopping_cart" className="sale-cart-jump" onClick={goToCart}>{t('Ir al carrito')} · {formatNumber(cart.items.length)}</ArticoButton>:undefined}/>
  <h2 tabIndex={-1} ref={newSaleHeading} className="sr-only">{t('Nueva venta')}</h2>
  <div className="sale-checkout-note">
   {turnLoading?<span role="status">{t('Consultando turno de caja…')}</span>:turn?<span>{t('Turno abierto')} #{turn.id}</span>:<>
    <span>{t(turnError||'Abre un turno de caja activo para operar una venta.')}</span>{navigate&&<ArticoButton compact icon="schedule" onClick={()=>navigate('/turnos-caja')}>{t('Ir a turnos de caja')}</ArticoButton>}
    <ArticoButton compact onClick={()=>setRetry(v=>v+1)}>{t('Actualizar turno')}</ArticoButton>
   </>}
  </div>
  <details className="artico-panel sale-checkout-history">
   <summary>{t('Borradores y ventas del cajero')}</summary>
   {historyError?<p role="alert">{t(historyError)}</p>:sales.length?<ul>{sales.map(row=><li key={row.id}><span>{t('Venta')} #{row.number} · {pen(row.total)}</span><StatusBadge value={row.status}/>
    <ArticoButton compact disabled={busy||(row.status==='PENDIENTE'&&!turn)} onClick={()=>dirty?setRecover(row.id):void showSale(row.id)}>{t(row.status==='PENDIENTE'?'Recuperar borrador':'Ver detalle')}</ArticoButton></li>)}</ul>:<p>{t('No hay ventas registradas.')}</p>}
   {hasMore&&<ArticoButton compact onClick={()=>{void moreSales()}}>{t('Ver más ventas')}</ArticoButton>}
  </details>
  <SaleSteps step={1}/>
  <div className="sale-layout">
   <section className="artico-panel sale-catalog">
    <div className="artico-panel-heading"><h2>{t('Buscar productos')}</h2></div>
    <div className="sale-catalog-filters">
     <SearchField label="Buscar producto" value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Código interno, nombre o código de barras"/>
     <FormField id="sale-category" label="Categoría"><select value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}}><option value="">{t('Todas')}</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></FormField>
    </div>
    {loading?<div className="loading-state" role="status">{t('Consultando catálogo…')}</div>:error?<Feedback tone="error" title="Consulta del catálogo interrumpida" detail={error} actions={<ArticoButton compact onClick={()=>setReload(v=>v+1)}>{t('Reintentar')}</ArticoButton>}/>:catalog.items.length?<div className="sale-products">
     {catalog.items.map(p=>{
      const existing=byProduct.get(p.id);
      const blocked=cartIncreaseBlockReason(existing?existing.milli:0);
      const stock=availability[p.id]?.stock;
      const added=catalogAddMilli(p,stock,existing?.milli??0);
      const insufficient=stock!==undefined&&Math.round(Number(stock)*1000)<(existing?.milli??0)+added;
      const stockIssue=Boolean(existing)&&insufficient&&blocked!=='invalid';
      const limitTitle=stockIssue?'Existencias insuficientes':blocked==='limit'?'Cantidad máxima alcanzada.':blocked==='invalid'?'Revisa la cantidad':null;
      const limitDetail=stockIssue?t('Cantidad solicitada: {requested}. Disponible: {available}. Reduce la cantidad o elige otro producto.')
        .replace('{requested}',formatNumber(((existing?.milli??0)+added)/1000,{maximumFractionDigits:3})+' '+unitLabel(p.unitOfMeasure))
        .replace('{available}',formatNumber(stock,{maximumFractionDigits:3})+' '+unitLabel(p.unitOfMeasure))
        :blocked==='limit'?'Reduce la cantidad en el carrito para agregar más.':'Corrige la cantidad en el carrito para agregar más.';
      const feedback=lastAdded===p.id&&existing&&existing.milli!==null;
      const cartCount=existing&&existing.milli!==null?formatNumber(existing.milli/1000,{maximumFractionDigits:3}):'';
      const cartLabel=t('Carrito')+(cartCount?' · '+cartCount:'');
      return <article className="sale-product" key={p.id}>
       <div className="sale-product-main">
        <div><ProductIdentity product={p} showCode/><small className="sale-product-category">{p.categoryName}</small></div>
        <div className="sale-product-bottom"><div><ProductPrice product={p}/><small className="muted">/ {unitLabel(p.unitOfMeasure)}</small><ProductStock availability={availability[p.id]} unit={p.unitOfMeasure}/></div>
         <div className="sale-product-actions">
          <ArticoButton compact variant="primary" icon="add" disabled={busy||effectivePriceCents(p)===null||blocked!==null||insufficient}
           aria-describedby={limitTitle?'sale-add-limit-'+p.id:undefined}
           onClick={()=>{dispatch({type:'add',product:p,milli:added});setLastAdded(p.id);setDirty(true)}} aria-label={t('Agregar')+': '+p.name}>{t('Agregar')}</ArticoButton>
          {existing&&<ArticoButton compact icon="shopping_cart" className="sale-cart-jump sale-row-cart" aria-label={cartLabel+' · '+t('Ir al carrito')+': '+p.name} onClick={goToCart}>{cartLabel}</ArticoButton>}
         </div>
        </div>
       </div>
       {limitTitle&&<Feedback id={'sale-add-limit-'+p.id} className="sale-stock-feedback" tone="warning" announce={false} title={limitTitle} detail={limitDetail}/>}
       <div className="sale-add-status" role="status">{feedback&&<><span className="sr-only">{p.name}. </span>{t('Agregado. Cantidad en el carrito:')} {cartCount} {unitLabel(p.unitOfMeasure)}</>}</div>
      </article>
     })}
    </div>:<div className="artico-empty">{t('No se encontraron productos.')}</div>}
    {availabilityError&&<Feedback tone="warning" title="Existencias sin verificar" detail={availabilityError}/>}
    <div className="artico-pagination"><ArticoButton compact disabled={loading||page<=1} onClick={()=>setPage(v=>v-1)}>{t('Anterior')}</ArticoButton><span>{t('Página')} {formatNumber(page)}</span><ArticoButton compact disabled={loading||page*12>=catalog.total} onClick={()=>setPage(v=>v+1)}>{t('Siguiente')}</ArticoButton></div>
   </section>
   <section className="artico-panel sale-cart">
    <div className="artico-panel-heading"><div><h2 ref={cartHeading} tabIndex={-1} className="sale-cart-heading">{t('Carrito de compra')}</h2><p aria-live="polite">{formatNumber(cart.items.length)} {t(cart.items.length===1?'producto':'productos')}</p></div><ArticoButton compact icon="delete" disabled={busy||!cart.items.length} onClick={()=>setClear(true)}>{t('Vaciar carrito')}</ArticoButton></div>
    {cart.removed&&<div className="notice sale-undo" role="status"><span><Symbol name="info"/>{t('Producto retirado')}: {cart.removed.item.product.name}</span><ArticoButton compact icon="undo" disabled={busy} onClick={()=>dispatch({type:'undo'})}>{t('Deshacer')}</ArticoButton><ArticoButton compact icon="close" aria-label={t('Cerrar mensaje')} onClick={()=>dispatch({type:'dismiss'})}/></div>}
    {!cart.items.length?<div className="artico-empty">{t('Agrega productos del catálogo para calcular el total.')}</div>:<ul className="sale-items">{parsed.map(i=><li key={i.product.id} className="sale-item">
     <div className="sale-item-title"><ProductIdentity product={i.product} showCode/><ArticoButton compact variant="danger" icon="close" disabled={busy} aria-label={t('Quitar producto')+': '+i.product.name} onClick={()=>changeItem({type:'remove',id:i.product.id})}/></div>
     <div className="sale-item-values">
      <FormField id={'sale-qty-'+i.product.id} label="Cantidad" required error={validation.visible(i.product.id)}>{attrs=><div className="sale-quantity"><ArticoButton compact icon="remove" aria-label={t('Disminuir cantidad')+': '+i.product.name} disabled={busy||i.milli===null||i.milli<=1000} onClick={()=>changeItem({type:'step',id:i.product.id,delta:-1})}/><input {...validation.bind(i.product.id)} {...attrs} aria-label={t('Cantidad')+': '+i.product.name} type="text" inputMode={i.product.unitOfMeasure==='NIU'?'numeric':'decimal'} value={i.quantity} disabled={busy} onChange={e=>changeItem({type:'quantity',id:i.product.id,value:e.target.value})}/><ArticoButton compact icon="add" aria-label={t('Aumentar cantidad')+': '+i.product.name} disabled={busy||cartIncreaseBlockReason(i.milli)!==null} onClick={()=>changeItem({type:'step',id:i.product.id,delta:1})}/><small>{unitLabel(i.product.unitOfMeasure)}</small></div>}</FormField>
      <div className="sale-line-price"><small>{t('Precio unitario')}</small><strong>{cents(i.cents)}</strong></div>
      <div className="sale-line-price"><small>{t('Subtotal')}</small><strong>{i.milli===null?'—':cents(lineCents(i.cents,i.milli))}</strong></div>
     </div>
    </li>)}</ul>}
    <div className="sale-breakdown">
     <div><span>{t('Subtotal bruto')}</span><strong>{summary.valid?cents(summary.gross):'—'}</strong></div>
     <div><span>{t('Descuentos por producto')}</span><strong>{summary.valid?'− '+cents(summary.discount):'—'}</strong></div>
     <div className="sale-total"><span>{t('Total estimado')}</span><strong aria-live="polite">{summary.valid?cents(summary.total):'—'}</strong></div>
    </div>
    {turn&&<CustomerSelector value={customer} onChange={value=>{setCustomer(value);setDirty(true)}} disabled={busy}/>}
    {notice&&<Feedback tone="success" title="Borrador guardado" detail={notice}/>}
    {operationError&&<Feedback tone="error" title="Revisa el resultado de la venta" detail={operationError}/>}
    <div className="sale-checkout-actions">
     <ArticoButton icon="save" disabled={busy||suspended||!turn||!cart.items.length} onClick={()=>{void persist(false)}}>{t('Guardar borrador')}</ArticoButton>
     <ArticoButton variant="primary" icon="arrow_forward" disabled={busy||suspended||!turn||!cart.items.length} onClick={()=>{void persist(true)}}>{t('Continuar al cobro')}</ArticoButton>
     {draftId&&<ArticoButton disabled={busy} onClick={()=>dirty?setRecover('new'):newSale()}>{t('Nueva venta')}</ArticoButton>}
    </div>
   </section>
  </div>
  <ConfirmDialog open={recover!==null} title="Descartar cambios no guardados" message={t('El borrador guardado no se modifica. Se perderán los cambios locales de la selección.')} onCancel={()=>setRecover(null)} onConfirm={()=>{if(recover==='new')newSale();else if(recover)void showSale(recover);setRecover(null)}}/>
  <OperationDialog operation="discard"  open={clear} onCancel={()=>setClear(false)} onConfirm={()=>{clearCart();validation.reset();setClear(false)}}/>
 </section>;
}
