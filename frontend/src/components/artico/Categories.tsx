import {Feedback} from '../ui/Feedback';
import {apiFetch, useWriteSuspended} from '../../network/browserConnection';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {formatNumber,t} from '../../i18n';
import {FormActions,FormField,FormPage} from '../ui/FormComponents';
import {OperationDialog} from '../ui/OperationDialog';
import {createPath,crudRoute,detailPath,detailRouteId} from '../ui/formPolicy';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {ArticoButton,SearchField} from './Controls';
import {GridTable,readApi,Title} from './Management';
import {useFieldValidation} from './useFieldValidation';
import './categories.css';

const PATH='/categorias';
const API='/api/categories';
const PAGE_SIZE=10;
type Navigate=(path:string)=>void;
type Category={id:string;name:string;description:string|null;codePrefix:string};
type Draft={name:string;description:string};
const fieldId=(field:string)=>'category-'+field;
export const isCategoryPath=(path:string)=>crudRoute(PATH,path).kind!=='other'||detailRouteId(PATH,path)!==null;

const genericError='No se pudieron consultar las categorías.';
const errorText=(error:unknown)=>error instanceof Error?error.message:genericError;

async function save(draft:Draft,id?:string):Promise<Category>{
  const response=await apiFetch(id?API+'/'+encodeURIComponent(id):API,{
    method:id?'PUT':'POST',headers:{...authHeader(),'Content-Type':'application/json'},body:JSON.stringify(draft),
  });
  if(response.status===401)notifySessionExpired();
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw new Error(result?.error||'No se pudo guardar la categoría.');
  return result;
}

export function CategoriesPage({path,navigate}:{path:string;navigate:Navigate}){
  const [notice,setNotice]=useState<{id:string;message:string}|null>(null);
  const route=crudRoute(PATH,path);
  const detail=detailRouteId(PATH,path);
  const go=(path:string)=>{setNotice(null);navigate(path)};
  const saved=(item:Category,edited:boolean)=>{
    setNotice({id:item.id,message:edited?'La categoría se actualizó correctamente.':'La categoría se registró correctamente.'});
    navigate(detailPath(PATH,item.id));
  };
  if(route.kind==='new')return <CategoryForm key="new" navigate={go} onSaved={saved}/>;
  if(route.kind==='edit')return <CategoryRecord key={'edit-'+route.id} id={route.id} edit navigate={go} onSaved={saved}/>;
  if(detail)return <CategoryRecord key={'detail-'+detail} id={detail} navigate={go} onSaved={saved} notice={notice?.id===detail?notice.message:undefined}/>;
  return <CategoriesList navigate={go}/>;
}

function ErrorRetry({message,onRetry}:{message:string;onRetry:()=>void}){
  return <Feedback tone="error" title="Consulta de categorías interrumpida" detail={message} actions={<ArticoButton compact onClick={onRetry}>{t('Reintentar')}</ArticoButton>}/>;
}

function useCategories<T>(url:string){
  const [value,setValue]=useState<T|null>(null);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    setError('');
    readApi<T>(url).then(data=>{if(active)setValue(data)})
      .catch(err=>{if(active)setError(errorText(err))});
    return()=>{active=false};
  },[url,attempt]);
  return {value,error,retry:()=>setAttempt(n=>n+1)};
}

function CategoriesList({navigate}:{navigate:Navigate}){
  const {value,error,retry}=useCategories<Category[]>(API);
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const heading=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const h1=heading.current?.querySelector('h1');
    if(h1){h1.tabIndex=-1;h1.focus({preventScroll:true})}
  },[]);
  const needle=query.trim().normalize('NFC').toLowerCase();
  const matched=(value??[]).filter(({name,description,codePrefix})=>
    [name,description,codePrefix].some(text=>text?.normalize('NFC').toLowerCase().includes(needle)));
  return <section className="category-page">
    <div ref={heading}><Title title="Categorías" text="Organiza los productos del catálogo por categoría."
      action={<ArticoButton variant="primary" icon="add" onClick={()=>navigate(createPath(PATH))}>{t('Nueva categoría')}</ArticoButton>}/></div>
    <div className="artico-filters category-filters">
      <SearchField label="Buscar categoría" placeholder="Nombre, descripción o prefijo" value={query}
        onChange={value=>{setQuery(value.slice(0,100));setPage(1)}}/>
      {query&&<ArticoButton compact onClick={()=>{setQuery('');setPage(1)}}>{t('Limpiar')}</ArticoButton>}
    </div>
    {error?<ErrorRetry message={error} onRetry={retry}/>
      :!value?<div className="loading-state" role="status">{t('Consultando categorías…')}</div>
      :<>
        <p className="result" role="status">{formatNumber(matched.length)} {t(matched.length===1?'categoría encontrada':'categorías encontradas')}</p>
        <GridTable rows={matched.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE)} empty="No se encontraron categorías." cols={[
          {key:'name',label:'Nombre',render:row=><strong>{String(row.name)}</strong>},
          {key:'codePrefix',label:'Prefijo de código',render:row=><span className="code-text">{String(row.codePrefix)}</span>},
          {key:'description',label:'Descripción',render:row=>String(row.description??'—')},
          {key:'actions',label:'Acciones',render:row=><ArticoButton compact icon="visibility" aria-label={t('Ver detalle')+': '+row.name} onClick={()=>navigate(detailPath(PATH,String(row.id)))}>{t('Ver detalle')}</ArticoButton>},
        ]}/>
        {matched.length>PAGE_SIZE&&<nav className="artico-pagination" aria-label={t('Páginas de categorías')}>
          <ArticoButton compact disabled={page<=1} onClick={()=>setPage(p=>p-1)}>{t('Anterior')}</ArticoButton>
          <span>{t('Página')} {formatNumber(page)}</span>
          <ArticoButton compact disabled={page*PAGE_SIZE>=matched.length} onClick={()=>setPage(p=>p+1)}>{t('Siguiente')}</ArticoButton>
        </nav>}
      </>}
  </section>;
}

function CategoryRecord({id,edit=false,notice,navigate,onSaved}:{
  id:string;edit?:boolean;notice?:string|undefined;navigate:Navigate;onSaved:(item:Category,edited:boolean)=>void;
}){
  const {value,error,retry}=useCategories<Category>(API+'/'+encodeURIComponent(id));
  const back=()=>navigate(PATH);
  const title=edit?'Editar categoría':'Detalle de categoría';
  if(!value)return <FormPage title={title} back onBack={back}>
    {error?<ErrorRetry message={error} onRetry={retry}/>:<div className="loading-state" role="status">{t('Consultando categoría…')}</div>}
  </FormPage>;
  if(edit)return <CategoryForm item={value} navigate={navigate} onSaved={onSaved}/>;
  return <FormPage title={title} back onBack={back} className="category-page">
    {notice&&<Feedback tone="success" title="Categoría guardada" detail={notice}/>}
    <section className="artico-panel standard-form-surface" aria-labelledby="category-title">
      <h2 id="category-title">{value.name}</h2>
      <dl className="artico-detail-grid">
        <div><dt>{t('Prefijo de código')}</dt><dd><span className="code-text">{value.codePrefix}</span></dd></div>
        <div><dt>{t('Descripción')}</dt><dd>{value.description??'—'}</dd></div>
      </dl>
      <FormActions><ArticoButton icon="edit" variant="primary" onClick={()=>navigate(createPath(PATH,id))}>{t('Editar categoría')}</ArticoButton></FormActions>
    </section>
  </FormPage>;
}

function CategoryForm({item,navigate,onSaved}:{item?:Category;navigate:Navigate;onSaved:(item:Category,edited:boolean)=>void}){
  const suspended=useWriteSuspended(API);
  const [initial]=useState<Draft>(()=>({name:item?.name??'',description:item?.description??''}));
  const [draft,setDraft]=useState(initial);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [leave,setLeave]=useState(false);
  const dirty=draft.name!==initial.name||draft.description!==initial.description;
  useBeforeUnload(dirty&&!saving);
  const name=draft.name.trim().normalize('NFC'),description=draft.description.trim();
  const errors:Partial<Record<keyof Draft,string>>={};
  if(!name||[...name].length>100||/[\u0000-\u001f\u007f]/.test(name))errors.name='Ingresa un nombre de categoría válido de hasta 100 caracteres.';
  if([...description].length>500||description.includes('\u0000'))errors.description='La descripción de categoría admite hasta 500 caracteres.';
  const validation=useFieldValidation(errors,fieldId);
  const back=()=>navigate(item?detailPath(PATH,item.id):PATH);
  const requestLeave=()=>dirty?setLeave(true):back();
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(saving||suspended||!validation.check())return;
    setSaving(true);setError('');
    try{onSaved(await save({name,description},item?.id),Boolean(item))}
    catch(err){setError(errorText(err));setSaving(false)}
  }
  return <FormPage title={item?'Editar categoría':'Nueva categoría'} description="Define un nombre y, si lo necesitas, una descripción para clasificar productos."
    back onBack={requestLeave} busy={saving} className="category-page">
    {error&&<Feedback tone="error" title="Revisa los datos de la categoría" detail={error}/>}
    <form className="artico-panel standard-form-surface" noValidate onSubmit={submit} aria-busy={saving}>
      <div className="standard-form-grid">
        <FormField id={fieldId('name')} label="Nombre" required full error={validation.visible('name')}>
          <input {...validation.bind('name')} value={draft.name} disabled={saving} onChange={e=>setDraft({...draft,name:e.target.value})}/>
        </FormField>
        <FormField id={fieldId('description')} label="Descripción" full error={validation.visible('description')}>
          <textarea {...validation.bind('description')} value={draft.description} disabled={saving} rows={4} onChange={e=>setDraft({...draft,description:e.target.value})}/>
        </FormField>
      </div>
      {item&&<p>{t('El prefijo de código no cambia al renombrar una categoría.')} <strong className="code-text">{item.codePrefix}</strong></p>}
      <FormActions onCancel={requestLeave} submitLabel={item?'Guardar cambios':'Guardar categoría'} busy={saving} submitDisabled={suspended}/>
    </form>
    <OperationDialog operation="discard" open={leave} onCancel={()=>setLeave(false)} onConfirm={back}/>
  </FormPage>;
}
