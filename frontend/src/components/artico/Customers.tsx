import {Feedback} from '../ui/Feedback';
import {apiFetch} from '../../network/browserConnection';
import {useEffect,useId,useRef,useState,type FormEvent,type RefObject} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {formatCount,t,useLocale} from '../../i18n';
import {FormActions,FormField,FormPage} from '../ui/FormComponents';
import {OperationDialog} from '../ui/OperationDialog';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {ArticoButton,SearchField} from './Controls';
import './customers.css';

type DocumentType='DNI'|'RUC'|'CE'|'PASAPORTE';
type Fields={document_type:DocumentType;document_number:string;legal_name:string;phone:string;email:string};
export type CustomerRecord=Omit<Fields,'phone'|'email'>&{id:string;phone:string|null;email:string|null;person_type:'NATURAL'|'JURIDICA'|'POR_VERIFICAR'};
type CustomerResult={items:CustomerRecord[];total:number;limit:number;offset:number};
const documents:DocumentType[]=['DNI','RUC','CE','PASAPORTE'];
const labels={DNI:'DNI',RUC:'RUC',CE:'Carné de extranjería',PASAPORTE:'Pasaporte'} as const;
const people={NATURAL:'Persona natural',JURIDICA:'Persona jurídica',POR_VERIFICAR:'Tipo de persona por verificar'} as const;
const blank:Fields={document_type:'DNI',document_number:'',legal_name:'',phone:'',email:''};
class CustomerApiError extends Error { constructor(message:string,readonly field?:keyof Fields){super(message);}}
async function api<T>(path:string, method='GET', data?:Fields, signal?:AbortSignal):Promise<T>{
 const response=await apiFetch('/api/customers'+path,{method,headers:{...authHeader(),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,signal,cache:'no-store'});
 if(response.status===401)notifySessionExpired();
 const body=await response.json().catch(()=>null);
 if(!response.ok||!body)throw new CustomerApiError(typeof body?.error==='string'?body.error:'No se pudo completar la operación de clientes.',body?.field);
 return body as T;
}
function errorText(error:unknown){return error instanceof CustomerApiError?error.message:'No se pudo completar la operación de clientes.';}
function fromRecord({document_type,document_number,legal_name,phone,email}:CustomerRecord):Fields{
 return {document_type,document_number,legal_name,phone:phone??'',email:email??''};
}
function useCustomers(query:string,offset:number,limit:number,enabled=true){
 const [data,setData]=useState<CustomerResult|null>(null);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(enabled);
 const [revision,retry]=useState(0);
 useEffect(()=>{
  if(!enabled){setLoading(false);return;}
  const controller=new AbortController();
  setLoading(true);setError('');setData(null);
  const timer=window.setTimeout(()=>{
   const params=new URLSearchParams({q:query,offset:String(offset),limit:String(limit)});
   api<CustomerResult>('?'+params.toString(),'GET',undefined,controller.signal)
    .then(result=>{if(!controller.signal.aborted)setData(result);})
    .catch(err=>{if(!controller.signal.aborted)setError(errorText(err));})
    .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  },query?250:0);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[query,offset,limit,enabled,revision]);
 return {data,error,loading,retry:()=>retry(n=>n+1)};
}
function CustomerEditor({initial,onSaved,onCancel,inline=false,disabled=false,cancelRef}:{initial?:CustomerRecord;onSaved:(value:CustomerRecord)=>void;onCancel:()=>void;inline?:boolean;disabled?:boolean;cancelRef?:RefObject<(()=>void)|null>}){
 const prefix=useId();
 const [fields,update]=useState(initial?fromRecord(initial):blank);
 const [error,setError]=useState('');
 const [fieldError,setFieldError]=useState<keyof Fields>();
 const [busy,setBusy]=useState(false);
 const [discard,setDiscard]=useState(false);
 const original=useRef(fields);
 const dirty=JSON.stringify(original.current)!==JSON.stringify(fields);
 useBeforeUnload(!inline&&dirty&&!busy);
 const cancel=()=>{if(!busy&&!disabled){if(dirty)setDiscard(true);else onCancel();}};
 useEffect(()=>{
  if(!cancelRef)return;
  cancelRef.current=cancel;
  return ()=>{if(cancelRef.current===cancel)cancelRef.current=null;};
 });
 const discardDialog=<OperationDialog operation="discard" open={discard} onCancel={()=>setDiscard(false)} onConfirm={()=>{setDiscard(false);onCancel();}}/>;
 const errorBanner=useRef<HTMLDivElement>(null);
 const first=useRef<HTMLSelectElement>(null);
 const gate=useRef(false);
 const main=useRef<HTMLDivElement>(null);
 const set=(key:keyof Fields,value:string)=>{update(f=>({...f,[key]:value}));if(key===fieldError){setError('');setFieldError(undefined);}};
 useEffect(()=>{if(inline)first.current?.focus();},[inline]);
 async function save(){
  if(gate.current||disabled)return;
  gate.current=true;setBusy(true);setError('');setFieldError(undefined);
  // Serialize only authored fields (no form id or previously derived classification).
  const {document_type,document_number,legal_name,phone,email}=fields;
  try {onSaved(await api<CustomerRecord>(initial?'/'+initial.id:'',initial?'PUT':'POST',{document_type,document_number,legal_name,phone,email}));}
  catch(err){
   const field=err instanceof CustomerApiError?err.field:undefined;
   if(field&&!Object.hasOwn(blank,field)){setFieldError(undefined);setError(errorText(err));requestAnimationFrame(()=>errorBanner.current?.focus());return;}
   setError(errorText(err));setFieldError(field);
   requestAnimationFrame(()=>field?main.current?.querySelector<HTMLElement>('[name="'+field+'"]')?.focus():errorBanner.current?.focus());
  }finally{gate.current=false;setBusy(false);}
 }
 const check=disabled||busy;
 const inputs=<div className="standard-form-grid customer-fields" ref={main}>
  {error&&!fieldError&&<Feedback tone="error" title="Revisa los datos del cliente" detail={error} className="standard-field-full" ref={errorBanner} tabIndex={-1}/>}
  <FormField id={prefix+'-type'} label="Tipo de documento" required error={fieldError==='document_type'?error:undefined}>
   {attrs=><select {...attrs} ref={first} name="document_type" value={fields.document_type} onChange={e=>set('document_type',e.target.value)} disabled={check}>
    {documents.map(type=><option key={type} value={type}>{t(labels[type])}</option>)}
   </select>}
  </FormField>
  <FormField id={prefix+'-document'} label="Número de documento" required error={fieldError==='document_number'?error:undefined}>
   <input name="document_number" autoComplete="off" inputMode={['DNI','RUC'].includes(fields.document_type)?'numeric':'text'} maxLength={20} value={fields.document_number} onChange={e=>set('document_number',e.target.value)} disabled={check}/>
  </FormField>
  <FormField id={prefix+'-name'} label="Nombre o razón social" required error={fieldError==='legal_name'?error:undefined} full>
   <input name="legal_name" autoComplete="off" maxLength={200} value={fields.legal_name} onChange={e=>set('legal_name',e.target.value)} disabled={check}/>
  </FormField>
  <FormField id={prefix+'-phone'} label="Teléfono (opcional)" error={fieldError==='phone'?error:undefined}><input name="phone" type="tel" maxLength={15} value={fields.phone} onChange={e=>set('phone',e.target.value)} disabled={check}/></FormField>
  <FormField id={prefix+'-email'} label="Correo electrónico (opcional)" error={fieldError==='email'?error:undefined}><input name="email" type="email" maxLength={150} value={fields.email} onChange={e=>set('email',e.target.value)} disabled={check}/></FormField>
 </div>;
 const submit=(e:FormEvent)=>{e.preventDefault();void save();};
 return inline?<div aria-busy={busy} onKeyDown={e=>{if(e.key==='Enter'&&(e.target as Element).tagName==='INPUT'){e.preventDefault();void save();}}}>{inputs}
  <div className="standard-form-actions"><ArticoButton disabled={check} onClick={cancel}>{t('Cancelar')}</ArticoButton><ArticoButton variant="primary" disabled={check} onClick={()=>void save()}>{t(busy?'Guardando…':'Registrar cliente')}</ArticoButton></div>
  {discardDialog}
 </div>:<form noValidate className="artico-panel standard-form-surface" onSubmit={submit} aria-busy={busy}>{inputs}<FormActions onCancel={cancel} busy={busy} submitLabel={initial?'Guardar cambios':'Registrar cliente'}/>{discardDialog}</form>;
}

export function CustomerSelector({value,onChange,disabled=false,allowAnonymous=true}:{value:CustomerRecord|null;onChange:(value:CustomerRecord|null)=>void;disabled?:boolean;allowAnonymous?:boolean}){
 useLocale();
 const [query,setQuery]=useState('');
 const [creating,setCreating]=useState(false);
 const [searching,setSearching]=useState(false);
 const [notice,setNotice]=useState('');
 const groupId=useId();
 const createTrigger=useRef<HTMLButtonElement>(null);
 const selectedStatus=useRef<HTMLParagraphElement>(null);
 const results=useCustomers(query,0,10,searching&&!creating&&query.trim().length>1);
 const select=(customer:CustomerRecord)=>{
  onChange(customer);setQuery('');setSearching(false);setCreating(false);setNotice('Cliente seleccionado.');
  requestAnimationFrame(()=>selectedStatus.current?.focus());
 };
 return <section className="customer-selector" aria-labelledby={groupId+'-label'}>
  <h3 id={groupId+'-label'}>{t('Cliente')}</h3>
  <p tabIndex={-1} ref={selectedStatus}>{value?<><strong>{value.legal_name}</strong> · {t(labels[value.document_type])} {value.document_number}</>:t(allowAnonymous?'Sin cliente identificado':'Selecciona un cliente para continuar.')}</p>
  <p className="customer-live" role="status">{t(notice)}</p>
  <div className="customer-selector-actions">
   <ArticoButton disabled={disabled||creating} aria-expanded={searching} aria-controls={searching?groupId+'-matches':undefined} onClick={()=>{setSearching(v=>!v);setCreating(false);setNotice('');requestAnimationFrame(()=>document.getElementById(groupId+'-search')?.focus());}}>{t(value?'Cambiar cliente':'Buscar cliente')}</ArticoButton>
   <button className="artico-btn artico-btn--secondary" ref={createTrigger} type="button" disabled={disabled||creating} aria-expanded={creating} aria-controls={creating?groupId+'-edit':undefined} onClick={()=>{setCreating(v=>!v);setSearching(false);setNotice('');}}>{t('Nuevo cliente')}</button>
   {value&&allowAnonymous&&<ArticoButton disabled={disabled||creating} onClick={()=>{onChange(null);setNotice('Cliente retirado.');requestAnimationFrame(()=>selectedStatus.current?.focus());}}>{t('Quitar cliente')}</ArticoButton>}
  </div>
  {searching&&<div id={groupId+'-matches'} onKeyDown={e=>{if(e.key==='Enter'&&(e.target as HTMLInputElement).type==='search')e.preventDefault();}}>
   <SearchField id={groupId+'-search'} label="Nombre o número de documento" placeholder="Buscar cliente" value={query} onChange={setQuery}/>
   {query.trim().length<2?<p>{t('Escribe al menos 2 caracteres para buscar.')}</p>:results.loading?<p role="status">{t('Buscando clientes…')}</p>:results.error?<p role="alert">{t(results.error)} <ArticoButton disabled={disabled} onClick={results.retry}>{t('Reintentar')}</ArticoButton></p>:results.data?.items.length?
    <ul className="customer-matches">{results.data.items.map(item=><li key={item.id}><ArticoButton disabled={disabled} aria-label={t('Seleccionar cliente')+': '+item.legal_name+' · '+item.document_number} onClick={()=>select(item)}>{item.legal_name} · {t(labels[item.document_type])} {item.document_number}</ArticoButton></li>)}</ul>:<p role="status">{t('No se encontraron clientes.')}</p>}
   {results.data&&results.data.total>10&&<p>{t('Afina la búsqueda para ver más coincidencias.')}</p>}
  </div>}
  {creating&&<div id={groupId+'-edit'}><CustomerEditor inline disabled={disabled} onSaved={select} onCancel={()=>{setCreating(false);requestAnimationFrame(()=>createTrigger.current?.focus());}}/></div>}
 </section>;
}

export const isCustomerPath=(path:string)=>path==='/clientes'||path==='/clientes/nuevo'||/^\/clientes\/editar\/[1-9]\d{0,18}$/.test(path);
export function CustomersPage({path,navigate}:{path:string;navigate:(path:string)=>void}){
 useLocale();
 const match=path.match(/^\/clientes\/editar\/([1-9]\d*)$/);
 const editId=match?.[1];
 const isNew=path==='/clientes/nuevo';
 const editor=isNew||Boolean(editId);
 const [saved,setSaved]=useState('');
 const [current,setCurrent]=useState<CustomerRecord>();
 const [error,setError]=useState('');
 const [retry,setRetry]=useState(0);
 const [query,setQuery]=useState('');
 const [offset,setOffset]=useState(0);
 const listResults=useCustomers(query,offset,20,!editor);
 const focus=useRef<HTMLHeadingElement>(null);
 const cancelRef=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  if(!editor)focus.current?.focus({preventScroll:true});
 },[editor]);
 useEffect(()=>{
  setCurrent(undefined);setError('');
  if(!editId)return;
  const controller=new AbortController();
  api<CustomerRecord>('/'+editId,'GET',undefined,controller.signal).then(setCurrent).catch(err=>{if(!controller.signal.aborted)setError(errorText(err));});
  return ()=>controller.abort();
 },[editId,retry]);
 const goList=()=>navigate('/clientes');
 if(editor)return <FormPage title={editId?'Editar cliente':'Nuevo cliente'} description="Gestiona los datos de identificación y contacto del cliente." back onBack={()=>{if(cancelRef.current)cancelRef.current();else goList();}}>
   {error?<Feedback tone="error" title="Consulta de clientes interrumpida" detail={error} actions={<ArticoButton onClick={()=>setRetry(i=>i+1)}>{t('Reintentar')}</ArticoButton>}/>
    :editId&&current?.id!==editId?<p role="status">{t('Cargando cliente…')}</p>
    :<CustomerEditor key={path} cancelRef={cancelRef} initial={editId?current:undefined} onCancel={goList} onSaved={()=>{setSaved('Cliente guardado.');setOffset(0);listResults.retry();goList();}}/>}
 </FormPage>;
 const {data,loading,error:listError}=listResults;
 return <section className="standard-form-page customer-page">
  <header className="standard-form-heading"><h1 ref={focus} tabIndex={-1}>{t('Clientes')}</h1><p>{t('Consulta, registra y actualiza clientes para ventas y comprobantes internos.')}</p></header>
  <ArticoButton variant="primary" icon="add" onClick={()=>{setSaved('');navigate('/clientes/nuevo');}}>{t('Nuevo cliente')}</ArticoButton>
  <SearchField label="Nombre o número de documento" placeholder="Buscar cliente" value={query} onChange={value=>{setQuery(value);setOffset(0);}}/>
  {saved&&<Feedback tone="success" title="Cliente guardado" detail={saved}/>}
  {loading?<p role="status">{t('Buscando clientes…')}</p>:listError?<p role="alert">{t(listError)} <ArticoButton onClick={listResults.retry}>{t('Reintentar')}</ArticoButton></p>:data?.items.length?
   <>
    <p role="status">{formatCount(data.total,'cliente','clientes')}</p>
    <ul className="customer-list" aria-label={t('Clientes')}>
     {data.items.map(item=><li key={item.id} className="artico-panel customer-row">
      <div><strong>{item.legal_name}</strong><span>{t(labels[item.document_type])} {item.document_number} · {t(people[item.person_type])}</span><span>{[item.phone,item.email].filter(Boolean).join(' · ')}</span></div>
      <ArticoButton aria-label={t('Editar cliente')+': '+item.legal_name} onClick={()=>{setSaved('');navigate('/clientes/editar/'+item.id);}}>{t('Editar cliente')}</ArticoButton>
     </li>)}
    </ul>
    <nav className="customer-selector-actions" aria-label={t('Paginación de clientes')}>
     <ArticoButton disabled={!data.offset} onClick={()=>setOffset(n=>Math.max(0,n-data.limit))}>{t('Anterior')}</ArticoButton>
     <ArticoButton disabled={data.offset+data.limit>=data.total} onClick={()=>setOffset(n=>n+data.limit)}>{t('Siguiente')}</ArticoButton>
    </nav>
   </>:data&&<p role="status">{t('No se encontraron clientes.')}</p>}
 </section>;
}
