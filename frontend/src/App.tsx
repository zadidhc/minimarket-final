import {t,useLocale,formatCurrency,formatNumber} from './i18n';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {ConfirmDialog} from './components/ui/ConfirmDialog';
import {ArticoButton,StatusSwitch,FieldHelp,SearchField,StatusFilter,ResponsiveFilters} from './components/artico/Controls';
import {authHeader,notifySessionExpired,type SessionUser} from './auth/session';

type Category={id:string;name:string};
type TaxType='GRAVADO'|'EXONERADO'|'INAFECTO';
type Product={id:string;code:string;name:string;categoryId:string;categoryName:string;salePrice:number;status:'ACTIVO'|'INACTIVO';unitOfMeasure:string;description:string|null;barcode:string|null;tracksExpiration:boolean;defaultVatAffectation:TaxType;promotionalPrice:number|null;promotionStartAt:string|null;promotionEndAt:string|null;imageUrl:string|null};
type FormData={categoryId:string;name:string;description:string;barcode:string;unitOfMeasure:string;salePrice:string;promotionalPrice:string;promotionStartAt:string;promotionEndAt:string;imageUrl:string;tracksExpiration:boolean;defaultVatAffectation:TaxType};
type FieldName='name'|'categoryId'|'unitOfMeasure'|'barcode'|'salePrice'|'defaultVatAffectation'|'promotionalPrice'|'promotionStartAt'|'promotionEndAt'|'imageUrl';
type Errors=Partial<Record<FieldName,string>>;

const initial:FormData={categoryId:'',name:'',description:'',barcode:'',unitOfMeasure:'NIU',salePrice:'',promotionalPrice:'',promotionStartAt:'',promotionEndAt:'',imageUrl:'',tracksExpiration:false,defaultVatAffectation:'GRAVADO'};

// BORRADOR LOCAL: se conserva durante las recargas de esta pestaña, no en PostgreSQL.
// Se separa por usuario y por ruta para no mezclar un registro nuevo con una edición.
type CatalogDraft={form:FormData;promo:boolean};
const DRAFT_PREFIX='minimarket.catalog.draft.v1.';
const draftKey=(userId:string,path:string)=>`${DRAFT_PREFIX}${userId}:${path}`;
function readDraft(userId:string,path:string):CatalogDraft|null{
 try{
  const raw=sessionStorage.getItem(draftKey(userId,path));
  if(!raw)return null;
  const saved:unknown=JSON.parse(raw);
  if(typeof saved!=='object'||saved===null||!('form' in saved)||!('promo' in saved))return null;
  const d=saved as {form:unknown;promo:unknown};
  if(typeof d.promo!=='boolean'||typeof d.form!=='object'||d.form===null)return null;
  const f=d.form as Partial<FormData>;
  if(typeof f.name!=='string'||typeof f.categoryId!=='string'||typeof f.salePrice!=='string')return null;
  return {form:{...initial,...f},promo:d.promo};
 }catch{return null}
}
function writeDraft(userId:string,path:string,draft:CatalogDraft):void{
 try{sessionStorage.setItem(draftKey(userId,path),JSON.stringify(draft))}catch{/* Almacenamiento no disponible. */}
}
function removeDraft(userId:string,path:string):void{
 try{sessionStorage.removeItem(draftKey(userId,path))}catch{/* Sin acceso al almacenamiento. */}
}
function clearDraftsForUser(userId:string):void{
 try{
  const prefix=`${DRAFT_PREFIX}${userId}:`;
  for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(prefix))sessionStorage.removeItem(key)}
 }catch{/* Sin acceso al almacenamiento. */}
}
function formFromProduct(p:Product):FormData{
 return {categoryId:p.categoryId,name:p.name,description:p.description||'',barcode:p.barcode||'',unitOfMeasure:p.unitOfMeasure,salePrice:String(p.salePrice),promotionalPrice:p.promotionalPrice==null?'':String(p.promotionalPrice),promotionStartAt:toLocal(p.promotionStartAt),promotionEndAt:toLocal(p.promotionEndAt),imageUrl:p.imageUrl||'',tracksExpiration:p.tracksExpiration,defaultVatAffectation:p.defaultVatAffectation};
}

const units=[{id:'NIU',name:'Unidad',help:'Productos por pieza, botella, bolsa o paquete.'},{id:'KGM',name:'Kilogramo',help:'Productos vendidos por peso en kg.'},{id:'GRM',name:'Gramo',help:'Productos vendidos por peso en g.'},{id:'LTR',name:'Litro',help:'Productos vendidos por volumen en L.'},{id:'MLT',name:'Mililitro',help:'Productos vendidos por volumen en mL.'}];
const money=formatCurrency;
const toLocal=(iso:string|null)=>{if(!iso)return '';const d=new Date(iso);return Number.isNaN(d.valueOf())?'':new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const api=async<T,>(path:string,init?:RequestInit):Promise<T>=>{const r=await fetch(`/api${path}`,{...init,headers:{'Content-Type':'application/json',...authHeader(),...init?.headers}});if(r.status===401){notifySessionExpired();throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.')}const t=await r.text();let d:{error?:string};try{d=JSON.parse(t)}catch{d={error:t}}if(!r.ok)throw new Error(d.error||`No se pudo completar la operación (HTTP ${r.status}).`);return d as T};
const isPrice=(x:string)=>/^\d+(\.\d{1,2})?$/.test(x.trim())&&Number(x)>0&&Number(x)<=9999.99;
function validate(f:FormData,promo:boolean):Errors{
 const e:Errors={};
 if(!f.name.trim())e.name='Ingresa el nombre del producto.';
 else if(f.name.trim().length>160)e.name='El nombre no puede superar 160 caracteres.';
 if(!f.categoryId)e.categoryId='Selecciona una categoría.';
 if(!units.some(u=>u.id===f.unitOfMeasure))e.unitOfMeasure='Selecciona una unidad de medida.';
 if(f.barcode.trim().length>20)e.barcode='El código de barras admite hasta 20 caracteres.';
 if(!isPrice(f.salePrice))e.salePrice='Ingresa un precio mayor que cero, con hasta dos decimales.';
 if(!['GRAVADO','EXONERADO','INAFECTO'].includes(f.defaultVatAffectation))e.defaultVatAffectation='Selecciona el tratamiento del IGV.';
 if(f.imageUrl.trim()&&!/^https?:\/\//i.test(f.imageUrl.trim()))e.imageUrl='La dirección de imagen debe comenzar por https:// o http://.';
 if(promo){
  if(!isPrice(f.promotionalPrice))e.promotionalPrice='Ingresa un precio promocional válido, mayor que S/ 0.00.';
  else if(isPrice(f.salePrice)&&Number(f.promotionalPrice)>Number(f.salePrice))e.promotionalPrice='La promoción no puede superar el precio normal.';
  if(!f.promotionStartAt)e.promotionStartAt='Selecciona la fecha y hora de inicio.';
  if(!f.promotionEndAt)e.promotionEndAt='Selecciona la fecha y hora de fin.';
  if(f.promotionStartAt&&f.promotionEndAt&&new Date(f.promotionStartAt)>=new Date(f.promotionEndAt))e.promotionEndAt='La fecha final debe ser posterior a la inicial.';
 }
 return e;
}
function Icon({name,size=17}:{name:'search'|'plus'|'edit'|'archive'|'restore'|'arrow-left'|'arrow-right'|'info'|'check'|'x'|'tag';size?:number}){
 const common={width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.9,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,'aria-hidden':true as const};
 const shapes:Record<typeof name,ReactNode>={
  search:<><circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 5 5"/></>,
  plus:<path d="M12 5v14M5 12h14"/>,
  edit:<><path d="m14 5 5 5M4 20l4.5-1 10.9-10.9a2 2 0 0 0-2.8-2.8L5.7 16.2 4 20Z"/></>,
  archive:<><rect x="4" y="4" width="16" height="5" rx="1"/><path d="M6 9v11h12V9M10 14h4"/></>,
  restore:<><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></>,
  'arrow-left':<path d="m14 5-7 7 7 7M7 12h13"/>,
  'arrow-right':<path d="m10 5 7 7-7 7M17 12H4"/>,
  info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/></>,
  check:<path d="m4 12 5 5L20 6"/>,
  x:<path d="M6 6l12 12M18 6 6 18"/>,
  tag:<><path d="M4 12V4h8l8 8-8 8-8-8Z"/><circle cx="8.5" cy="8.5" r="1"/></>
 };
 return <svg {...common}>{shapes[name]}</svg>;
}
function Field({id,label,required=false,hint,error,children,full=false}:{id:FieldName;label:string;required?:boolean;hint?:string;error?:string;children:ReactNode;full?:boolean}){
 return <div className={`field${full?' field-full':''}${error?' field-error':''}`}>
  <div className="artico-field-label"><label htmlFor={id}>{t(label)}{required&&<span className="required" aria-label={t("obligatorio")}> *</span>}</label>{hint&&<FieldHelp title={label}>{hint}</FieldHelp>}</div>
  {children}
  {error?<p className="field-feedback" id={`${id}-help`}>{t(error)}</p>:hint?<p className="sr-only" id={`${id}-help`}>{t(hint)}</p>:null}
 </div>;
}
// MINIMARKET_IMAGENES_V1: URL guardada y representada visualmente con alternativa si falla.
function ProductPhoto({url,name,preview=false}:{url:string|null|undefined;name:string;preview?:boolean}){
 const [failed,setFailed]=useState(false);
 const link=(url??'').trim();
 const valid=/^https?:\/\/\S+/i.test(link);
 const visible=valid&&!failed;
 return <div className={`product-photo${preview?' product-photo-preview':''}${visible?'':' product-photo-empty'}`}>
  {visible?<img src={link} alt={t(`Fotografía de ${name||'producto'}`)} loading={preview?'eager':'lazy'} onError={()=>setFailed(true)}/>:
   <span className="product-photo-fallback" aria-hidden="true">▧</span>}
  {preview&&!visible&&<span className="product-photo-message" role="status">{t(valid?'No se pudo cargar esta imagen. Comprueba que sea un enlace directo y público.':'Escribe una dirección http:// o https:// de imagen.')}</span>}
 </div>;
}

const promotionNow=(p:Product)=>p.promotionalPrice!=null&&!!p.promotionStartAt&&!!p.promotionEndAt&&Date.now()>=new Date(p.promotionStartAt).getTime()&&Date.now()<=new Date(p.promotionEndAt).getTime();

export default function App({user,onLogout,pathname,navigate,welcome=''}:{user:SessionUser;onLogout:()=>void;pathname:string;navigate:(path:string,replace?:boolean)=>void;welcome?:string}){
 // Confirmación para cerrar sesión y para descartar formularios con cambios.
 const [confirmLogout,setConfirmLogout]=useState(false);
 const [confirmDiscard,setConfirmDiscard]=useState(false);
 const [cats,setCats]=useState<Category[]>([]);const [items,setItems]=useState<Product[]>([]);const [total,setTotal]=useState(0);
 const [query,setQuery]=useState('');const [searchTerm,setSearchTerm]=useState('');const [cat,setCat]=useState('');const [status,setStatus]=useState('ACTIVO');const [page,setPage]=useState(1);
 const [editing,setEditing]=useState<Product|null>(null);const [form,setForm]=useState<FormData>(initial);const [promo,setPromo]=useState(false);const screen=pathname==='/productos'?'list':'form';
 const [readyRoute,setReadyRoute]=useState<string|null>(null);
 const [message,setMessage]=useState(welcome);const [error,setError]=useState('');const [formError,setFormError]=useState('');const [loading,setLoading]=useState(false);const [saving,setSaving]=useState(false);const [reload,setReload]=useState(0);
 const [confirmDisable,setConfirmDisable]=useState<Product|null>(null);const [disabling,setDisabling]=useState(false);
 const [touched,setTouched]=useState<FieldName[]>([]);const [submitted,setSubmitted]=useState(false);const baseline=useRef('');const heading=useRef<HTMLHeadingElement>(null);const summary=useRef<HTMLDivElement>(null);const formErrorRef=useRef<HTMLDivElement>(null);
 const validation=validate(form,promo);const visibleErrors=Object.fromEntries(Object.entries(validation).filter(([key])=>submitted||touched.includes(key as FieldName))) as Errors;
 // Compara los valores actuales con los del momento en que se abrió el formulario.
 const hasUnsavedChanges=screen==='form'&&JSON.stringify({next:form,isPromo:promo})!==baseline.current;
 const pages=Math.max(1,Math.ceil(total/10));
 const load=()=>setReload(x=>x+1);
 useEffect(()=>{api<Category[]>('/categories').then(setCats).catch(e=>setError(e.message))},[]);
 useEffect(()=>{const id=setTimeout(()=>setSearchTerm(query),300);return()=>clearTimeout(id)},[query]);
 useEffect(()=>{if(screen!=='list')return;let cancelled=false;setLoading(true);api<{items:Product[];total:number}>(`/products?q=${encodeURIComponent(searchTerm)}&categoryId=${encodeURIComponent(cat)}&status=${status}&page=${page}&pageSize=10`).then(v=>{if(!cancelled){setItems(v.items);setTotal(v.total);setError('')}}).catch(e=>{if(!cancelled)setError(e.message)}).finally(()=>{if(!cancelled)setLoading(false)});return()=>{cancelled=true}},[searchTerm,cat,status,page,reload,screen]);

 // RUTAS: /productos (listado), /productos/nuevo (alta), /productos/editar/:id (edición).
 // Al actualizar F5, se reconstruye la pantalla y se recupera el borrador temporal.
 useEffect(()=>{
  let active=true;
  setReadyRoute(null);
  setConfirmDiscard(false);
  if(pathname==='/productos')return;
  setError('');
  setMessage('');
  setTouched([]);
  setSubmitted(false);
  if(pathname==='/productos/nuevo'){
   const saved=readDraft(user.id,pathname);
   const next={...initial};
   setEditing(null);
   setForm(saved?.form??next);
   setPromo(saved?.promo??false);
   baseline.current=JSON.stringify({next,isPromo:false});
   setReadyRoute(pathname);
   return;
  }
  const match=/^\/productos\/editar\/([^/]+)$/.exec(pathname);
  if(!match){navigate('/productos',true);return}
  let productId:string;
  try{productId=decodeURIComponent(match[1]!)}catch{navigate('/productos',true);return}
  // El backend ya expone GET /products/:id, por eso recargar una edición funciona.
  api<Product>(`/products/${encodeURIComponent(productId)}`).then(p=>{
   if(!active)return;
   const next=formFromProduct(p);
   const isPromo=p.promotionalPrice!=null;
   const saved=readDraft(user.id,pathname);
   setEditing(p);
   setForm(saved?.form??next);
   setPromo(saved?.promo??isPromo);
   baseline.current=JSON.stringify({next,isPromo});
   setReadyRoute(pathname);
  }).catch(e=>{
   if(!active)return;
   setError(e instanceof Error?e.message:'No se pudo recuperar el producto para editar.');
   navigate('/productos',true);
  });
  return()=>{active=false};
 },[pathname,user.id]);
 // La edición se conserva en la pestaña. Guardar o descartar borra el borrador.
 useEffect(()=>{
  if(screen==='form'&&readyRoute===pathname){writeDraft(user.id,pathname,{form,promo})}
 },[form,promo,pathname,readyRoute,screen,user.id]);

 useEffect(()=>{heading.current?.focus()},[screen]);
 const edit=(p:Product|null)=>{
  setError('');setFormError('');setMessage('');
  navigate(p?`/productos/editar/${encodeURIComponent(p.id)}`:'/productos/nuevo');
  window.scrollTo(0,0);
 };
 const change=(key:keyof FormData,value:string|boolean)=>setForm(old=>({...old,[key]:value}));
 const mark=(key:FieldName)=>setTouched(old=>old.includes(key)?old:[...old,key]);
 const props=(key:FieldName)=>({id:key,'aria-invalid':Boolean(visibleErrors[key]) as boolean,'aria-describedby':`${key}-help`,onBlur:()=>mark(key)});
 const togglePromo=(value:boolean)=>{setPromo(value);if(!value)setForm(old=>({...old,promotionalPrice:'',promotionStartAt:'',promotionEndAt:''}))};
 // Si el formulario cambió, se usa el modal del sistema en lugar de window.confirm.
 const leaveForm=()=>{removeDraft(user.id,pathname);setConfirmDiscard(false);navigate('/productos');setError('');setFormError('');setSubmitted(false);setTouched([])};
 const cancel=()=>{
  if(saving)return;
  const changed=JSON.stringify({next:form,isPromo:promo})!==baseline.current;
  if(changed){setConfirmDiscard(true);return}
  leaveForm();
 };
 const save=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(saving)return;setSubmitted(true);const errors=validate(form,promo);if(Object.keys(errors).length){requestAnimationFrame(()=>summary.current?.focus());return}
  setSaving(true);setFormError('');const promoPrice=promo?Number(form.promotionalPrice):null;
  const payload={...form,name:form.name.trim(),salePrice:Number(form.salePrice),promotionalPrice:promoPrice,promotionStartAt:promo?new Date(form.promotionStartAt).toISOString():null,promotionEndAt:promo?new Date(form.promotionEndAt).toISOString():null};
  try{const result=await api<Product>(editing?`/products/${editing.id}`:'/products',{method:editing?'PUT':'POST',body:JSON.stringify(payload)});setFormError('');removeDraft(user.id,pathname);navigate('/productos');setPage(1);setMessage(`Producto «${result.name}» (${result.code}) ${editing?'actualizado':'registrado'} correctamente.`);load();window.scrollTo(0,0)}
  catch(e){setFormError(e instanceof Error?e.message:'No se pudo guardar el producto. Tus datos se conservaron.');requestAnimationFrame(()=>formErrorRef.current?.focus())}finally{setSaving(false)}
 };
 const changeStatus=async(p:Product)=>{
  if(disabling||loading)return;
  if(p.status==='ACTIVO'){setConfirmDisable(p);return}
  setDisabling(true);setError('');
  try{await api(`/products/${p.id}/status`,{method:'PATCH',body:JSON.stringify({status:'ACTIVO'})});setItems(old=>old.map(item=>item.id===p.id?{...item,status:'ACTIVO'}:item));setMessage(`Producto «${p.name}» reactivado correctamente.`);load()}
  catch(e){setError(e instanceof Error?e.message:'No se pudo actualizar el estado.')}
  finally{setDisabling(false)}
 };
 const confirmDisableProduct=async()=>{
  if(!confirmDisable||disabling)return;
  const target=confirmDisable;setDisabling(true);setError('');
  try{await api(`/products/${target.id}/status`,{method:'PATCH',body:JSON.stringify({status:'INACTIVO'})});setItems(old=>old.map(item=>item.id===target.id?{...item,status:'INACTIVO'}:item));setConfirmDisable(null);setMessage(`Producto «${target.name}» desactivado correctamente.`);load()}
  catch(e){setConfirmDisable(null);setError(e instanceof Error?e.message:'No se pudo actualizar el estado.')}
  finally{setDisabling(false)}
 };
 const filterReset=()=>{setQuery('');setSearchTerm('');setCat('');setStatus('ACTIVO');setPage(1)};
 const buttonActions=(p:Product)=> <div className="table-actions"><ArticoButton compact variant="secondary" icon="edit" onClick={()=>edit(p)} aria-label={t(`Editar ${p.name}`)}>{t("Editar")}</ArticoButton><ArticoButton compact variant={p.status==='ACTIVO'?'danger':'secondary'} icon={p.status==='ACTIVO'?'archive':'restore_from_trash'} disabled={disabling||loading} onClick={()=>changeStatus(p)} aria-label={t(p.status==='ACTIVO'?'Desactivar':'Reactivar')+' '+p.name}>{t(p.status==='ACTIVO'?'Desactivar':'Reactivar')}</ArticoButton></div>;
 const productStatus=(p:Product)=><StatusSwitch value={p.status} label={`Estado de ${p.name}`} onToggle={()=>changeStatus(p)} disabled={disabling||loading}/>;
 return <>
  <a href="#contenido" className="skip">{t("Saltar al contenido")}</a>
  <div id="contenido" className="container main-content" tabIndex={-1}>
   {message&&<div className="notice" role="status"><span><Icon name="check"/> {t(message)}</span><button type="button" className="btn-close" onClick={()=>setMessage('')} aria-label={t("Cerrar mensaje")}><Icon name="x"/></button></div>}
   {error&&<div className="alert" role="alert"><span><Icon name="info"/> {t(error)}</span><button type="button" className="btn-close" onClick={()=>setError('')} aria-label={t("Cerrar error")}><Icon name="x"/></button></div>}
   {screen==='list'?<>
    <div className="top"><div><p className="eyebrow">{t("Gestión de catálogo")}</p><h1 ref={heading} tabIndex={-1}>{t("Productos")}</h1><p className="subtitle">{t("Consulta y administra los productos del minimarket.")}</p></div><ArticoButton variant="primary" className="btn-add" icon="add" onClick={()=>edit(null)}>{t("Nuevo producto")}</ArticoButton></div>
    <ResponsiveFilters className="filters" active={!!(query||cat||status!=='ACTIVO')}><SearchField id="search" label="Buscar producto" value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Nombre, código o código de barras"/><div className="filter-group"><label htmlFor="category-filter">{t("Categoría")}</label><select id="category-filter" value={cat} onChange={e=>{setCat(e.target.value);setPage(1)}}><option value="">{t("Todas las categorías")}</option>{cats.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></div><StatusFilter value={status} onChange={v=>{setStatus(v);setPage(1)}} options={[[ 'TODOS','Todos'],['ACTIVO','Activos'],['INACTIVO','Inactivos']]}/></ResponsiveFilters>
    <div className="result-row"><p className="result" aria-live="polite">{loading?t('Cargando productos…'):`${formatNumber(total)} ${t(total===1?'producto encontrado':'productos encontrados')}`}</p>{(query||cat||status!=='ACTIVO')&&<button className="btn-link" onClick={filterReset}>{t("Limpiar filtros")}</button>}</div>
    {loading?<div className="loading-state" role="status">{t("Cargando catálogo…")}</div>:items.length===0?<div className="empty"><Icon name="search" size={28}/><h2>{t(query||cat||status!=='ACTIVO'?'Sin resultados para estos filtros':'Aún no hay productos registrados')}</h2><p>{t(query||cat||status!=='ACTIVO'?'Prueba con otros términos o limpia los filtros.':'Registra el primer producto para comenzar.')}</p>{query||cat||status!=='ACTIVO'?<button onClick={filterReset} className="btn-edit">{t("Limpiar filtros")}</button>:<button onClick={()=>edit(null)} className="primary"><Icon name="plus"/> {t("Registrar producto")}</button>}</div>:<>
     <div className="table-view"><table><caption className="sr-only">{t("Listado de productos del minimarket")}</caption><thead><tr><th scope="col">{t("Código")}</th><th scope="col">{t("Producto")}</th><th scope="col">{t("Categoría")}</th><th scope="col" className="numeric">{t("Precio")}</th><th scope="col">{t("Estado")}</th><th scope="col">{t("Acciones")}</th></tr></thead><tbody>{items.map(p=><tr key={p.id}><td className="code-text">{p.code}</td><td><div className="product-identity">{p.imageUrl&&<ProductPhoto key={p.imageUrl} url={p.imageUrl} name={p.name}/>}<div className="product-identity-text"><strong className="product-name">{p.name}</strong>{p.barcode&&<div className="muted barcode-label">{t("Barras:")} {p.barcode}</div>}</div></div></td><td>{p.categoryName}</td><td className="numeric"><strong className={promotionNow(p)?'old-price':''}>{money(p.salePrice)}</strong>{promotionNow(p)&&<div className="offer-price"><Icon name="tag" size={14}/> {money(p.promotionalPrice!)}</div>}</td><td>{productStatus(p)}</td><td>{buttonActions(p)}</td></tr>)}</tbody></table></div>
     <ul className="cards">{items.map(p=><li className="card" key={p.id}><div className="card-identity">{p.imageUrl&&<ProductPhoto key={p.imageUrl} url={p.imageUrl} name={p.name}/>}<div className="card-identity-text"><div className="card-title"><strong>{p.name}</strong>{productStatus(p)}</div><div className="muted">{p.code} · {p.categoryName}</div></div></div><div className="card-price">{promotionNow(p)?<><span className="old-price">{money(p.salePrice)}</span><strong className="offer-price">{money(p.promotionalPrice!)}</strong></>:<strong>{money(p.salePrice)}</strong>}</div>{buttonActions(p)}</li>)}</ul>
    </>}
    {!loading&&pages>1&&<nav className="pagination" aria-label={t("Paginación de productos")}><button className="page-btn" disabled={page<=1} onClick={()=>setPage(x=>x-1)}><Icon name="arrow-left"/> {t("Anterior")}</button><span>{t("Página")} <strong>{page}</strong> {t("de")} <strong>{pages}</strong></span><button className="page-btn" disabled={page>=pages} onClick={()=>setPage(x=>x+1)}>{t("Siguiente")} <Icon name="arrow-right"/></button></nav>}
    {!loading&&pages===1&&total>0&&<p className="single-page" aria-live="polite">{t("Todos los resultados se muestran en esta página.")}</p>}
   </>:readyRoute!==pathname?<div className="loading-state" role="status">{t("Recuperando formulario…")}</div>:<>
    <button type="button" className="back" disabled={saving} onClick={cancel}><Icon name="arrow-left"/> {t("Volver al listado")}</button>
    <div className="form-title"><p className="eyebrow">{t("Catálogo de productos")}</p><h1 ref={heading} tabIndex={-1}>{t(editing?'Editar producto':'Nuevo producto')}</h1><p className="subtitle">{t("Los campos marcados con")} <strong>*</strong> {t("son obligatorios. El código interno se genera automáticamente al registrar.")}</p></div>
    <form className="product-form" onSubmit={save} noValidate>
     {/* Los errores del servidor se muestran junto al formulario, no en el buscador. */}
     {formError&&<div className="alert form-api-error" role="alert" tabIndex={-1} ref={formErrorRef}><span><Icon name="info"/> {t(formError)}</span><button type="button" className="btn-close" onClick={()=>setFormError('')} aria-label={t("Cerrar error")}><Icon name="x"/></button></div>}
     {submitted&&Object.keys(validation).length>0&&<div className="form-summary" id="form-errors" ref={summary} role="alert" tabIndex={-1}><strong>{t("Revisa")}  {t(Object.keys(validation).length===1?'el campo señalado':'los campos señalados')} {t("antes de guardar.")}</strong><ul>{Object.entries(validation).map(([key,msg])=><li key={key}><a href={`#${key}`}>{t(msg)}</a></li>)}</ul></div>}
     <fieldset><legend>{t("1. Identificación")}</legend><p className="group-intro">{t("Datos para reconocer el producto y encontrarlo rápidamente en el catálogo.")}</p><div className="fields">
      {editing&&<div className="field"><div className="artico-field-label"><label htmlFor="internalCode">{t("Código interno")}</label><FieldHelp title={t("Código interno")}>{t("Se asignó al registrar y no cambia al editar.")}</FieldHelp></div><input id="internalCode" value={editing.code} disabled/></div>}
      <Field id="name" label={t("Nombre del producto")} required error={visibleErrors.name}><input {...props('name')} maxLength={160} value={form.name} placeholder={t("Ej. Agua mineral sin gas 625 ml")} onChange={e=>change('name',e.target.value)}/></Field>
      <Field id="categoryId" label={t("Categoría")} required error={visibleErrors.categoryId} hint={t(editing?'Elige la categoría del producto. El código interno asignado no cambiará.':'Elige una categoría para clasificar el producto y generar su código interno.')}><select {...props('categoryId')} value={form.categoryId} onChange={e=>change('categoryId',e.target.value)}><option value="">{t("Selecciona una categoría")}</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field id="unitOfMeasure" label={t("Unidad de venta")} required error={visibleErrors.unitOfMeasure} hint={units.find(u=>u.id===form.unitOfMeasure)?.help}><select {...props('unitOfMeasure')} value={form.unitOfMeasure} onChange={e=>change('unitOfMeasure',e.target.value)}>{units.map(u=><option key={u.id} value={u.id}>{t(u.name)} ({u.id})</option>)}</select></Field>
      <Field id="barcode" label={t("Código de barras (opcional)")} error={visibleErrors.barcode} hint={t("Se encuentra en el envase. Puedes escribirlo o escanearlo con un lector USB; no es el código interno.")}><input {...props('barcode')} maxLength={20} value={form.barcode} inputMode="numeric" placeholder={t("Ej. 7750001000011")} onChange={e=>change('barcode',e.target.value)}/></Field>
      <div className="field field-full"><label htmlFor="description">{t("Descripción (opcional)")}</label><textarea id="description" value={form.description} placeholder={t("Detalle o presentación del producto")} onChange={e=>change('description',e.target.value)}/></div>
      <Field id="imageUrl" label={t("Enlace de imagen del producto (opcional)")} full error={visibleErrors.imageUrl} hint={t("Pega el enlace directo a una imagen pública (https://...). No es el enlace a una tienda o página de venta.")}><input {...props('imageUrl')} type="url" value={form.imageUrl} placeholder="https://ejemplo.com/producto.jpg" onChange={e=>change('imageUrl',e.target.value)}/></Field>{form.imageUrl.trim()&&<div className="field field-full image-preview-block"><span className="image-preview-label">{t("Vista previa del enlace")}</span><ProductPhoto key={form.imageUrl.trim()} url={form.imageUrl} name={form.name||'producto'} preview/></div>}
     </div></fieldset>
     <fieldset><legend>{t("2. Precio e impuestos")}</legend><p className="group-intro">{t("Precio de venta y clasificación tributaria del producto.")}</p><div className="fields">
      <Field id="salePrice" label={t("Precio de venta al público (S/)")} required error={visibleErrors.salePrice} hint={t("Ingresa el precio final del producto. Ejemplo: 4.50")}><input {...props('salePrice')} type="number" inputMode="decimal" min="0.01" max="9999.99" step="0.01" value={form.salePrice} placeholder="0.00" onChange={e=>change('salePrice',e.target.value)}/></Field>
      <Field id="defaultVatAffectation" label={t("Tratamiento del IGV")} required error={visibleErrors.defaultVatAffectation} hint={t("Se propone Gravado por defecto. Verifica si el producto está legalmente exonerado o inafecto.")}><select {...props('defaultVatAffectation')} value={form.defaultVatAffectation} onChange={e=>change('defaultVatAffectation',e.target.value as TaxType)}><option value="GRAVADO">{t("Gravado — sujeto al IGV")}</option><option value="EXONERADO">{t("Exonerado — beneficio legal")}</option><option value="INAFECTO">{t("Inafecto — fuera del ámbito del IGV")}</option></select></Field>
     </div></fieldset>
     <fieldset><legend>{t("3. Promoción")}</legend><label className="check-row" htmlFor="enablePromotion"><input id="enablePromotion" type="checkbox" checked={promo} onChange={e=>togglePromo(e.target.checked)}/><span><strong>{t("Aplicar un precio promocional")}</strong><small>{t("Opcional. Define el descuento y el periodo en que estará vigente.")}</small></span></label>
      {promo&&<div className="fields promo-fields"><Field id="promotionalPrice" label={t("Precio promocional (S/)")} required error={visibleErrors.promotionalPrice} hint={t("Debe ser igual o menor que el precio normal.")}><input {...props('promotionalPrice')} type="number" inputMode="decimal" min="0.01" max="9999.99" step="0.01" value={form.promotionalPrice} placeholder="0.00" onChange={e=>change('promotionalPrice',e.target.value)}/></Field><div className="field field-placeholder" aria-hidden="true"/><Field id="promotionStartAt" label={t("Inicio de la promoción")} required error={visibleErrors.promotionStartAt}><input {...props('promotionStartAt')} type="datetime-local" value={form.promotionStartAt} onChange={e=>change('promotionStartAt',e.target.value)}/></Field><Field id="promotionEndAt" label={t("Fin de la promoción")} required error={visibleErrors.promotionEndAt}><input {...props('promotionEndAt')} type="datetime-local" value={form.promotionEndAt} onChange={e=>change('promotionEndAt',e.target.value)}/></Field><p className="field-hint field-full">{t("Las fechas se interpretan en el horario local del dispositivo.")}</p></div>}
     </fieldset>
     <fieldset><legend>{t("4. Control de vencimiento")}</legend><label className="check-row" htmlFor="tracksExpiration"><input id="tracksExpiration" type="checkbox" checked={form.tracksExpiration} onChange={e=>change('tracksExpiration',e.target.checked)}/><span><strong>{t("Controlar vencimiento por lote")}</strong><small>{t("Activa esta opción si el producto tiene fecha de vencimiento. Los lotes y sus fechas se registran al ingresar mercadería o inventario inicial.")}</small></span></label></fieldset>
     <div className="form-actions"><ArticoButton variant="secondary" className="btn-cancel" onClick={cancel} disabled={saving}>{t("Cancelar")}</ArticoButton><ArticoButton type="submit" variant="primary" icon="check" disabled={saving} className="btn-save">{t(saving?'Guardando…':editing?'Guardar cambios':'Registrar producto')}</ArticoButton></div>
    </form>
   </>}
  </div>
  <ConfirmDialog
   open={confirmDiscard}
   title={t("¿Descartar los cambios?")}
   message={t("Los cambios del producto aún no se han guardado. Si continúas, se perderán.")}
   confirmLabel={t("Descartar cambios")}
   cancelLabel={t("Seguir editando")}
   variant="warning"
   onCancel={()=>setConfirmDiscard(false)}
   onConfirm={leaveForm}
  />
  <ConfirmDialog
   open={confirmDisable!==null}
   title={t("Desactivar producto")}
   message={confirmDisable?<>{t("¿Desactivar")} <strong>{confirmDisable.name}</strong>{t("? No estará disponible para nuevas operaciones. Su historial se conserva y podrás reactivarlo.")}</>:''}
   confirmLabel={t("Desactivar")}
   cancelLabel={t("Cancelar")}
   variant="danger"
   loading={disabling}
   onCancel={()=>{if(!disabling)setConfirmDisable(null)}}
   onConfirm={confirmDisableProduct}
  />
  <ConfirmDialog
   open={confirmLogout}
   title={t("¿Cerrar sesión?")}
   message={hasUnsavedChanges?<>{t("Tienes cambios sin guardar en el formulario del producto.")} <strong>{t("Si cierras sesión, se perderán.")}</strong></>:t('Tendrás que volver a ingresar tu usuario y contraseña para administrar el catálogo.')}
   confirmLabel={t("Cerrar sesión")}
   cancelLabel={t("Cancelar")}
   variant={hasUnsavedChanges?'warning':'default'}
   onCancel={()=>setConfirmLogout(false)}
   onConfirm={()=>{setConfirmLogout(false);clearDraftsForUser(user.id);onLogout()}}
  />
 </>;
}
