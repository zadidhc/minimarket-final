import {Feedback} from '../ui/Feedback';
import {apiFetch,useWriteSuspended} from '../../network/browserConnection';
import {useEffect,useState,type FormEvent} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {formatNumber,t} from '../../i18n';
import {FormActions,FormField,FormPage} from '../ui/FormComponents';
import {crudRoute,createPath,detailPath,detailRouteId} from '../ui/formPolicy';
import {OperationDialog} from '../ui/OperationDialog';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {ArticoButton,ResponsiveFilters,SearchField} from './Controls';
import {GridTable,Title,readApi} from './Management';
import {useFieldValidation} from './useFieldValidation';
import './suppliers.css';

const SUPPLIERS='/proveedores';
const API='/api/suppliers';
const SIZE=10;
type Props={path:string;navigate:(path:string)=>void};
type Supplier={
  id:string;ruc:string;legalName:string;representativeName:string;
  phone:string|null;email:string|null;address:string|null;hasReceipts:boolean;
};
type Fields={ruc:string;legalName:string;representativeName:string;phone:string;email:string;address:string};
type Result={items:Supplier[];total:number};
const empty:Fields={ruc:'',legalName:'',representativeName:'',phone:'',email:'',address:''};
const fieldId=(name:string)=>'supplier-'+name;
const val=(value:unknown)=>String(value??'').trim()||'—';
const failure=(err:unknown)=>err instanceof Error?err.message:'No se pudo completar la operación.';
export const isSupplierPath=(path:string)=>crudRoute(SUPPLIERS,path).kind!=='other'||detailRouteId(SUPPLIERS,path)!==null;

function validate(draft:Fields) {
  const errors:Partial<Record<keyof Fields,string>>={};
  if(!/^\d{11}$/.test(draft.ruc.trim()))errors.ruc='Ingresa un RUC de 11 dígitos.';
  if(!draft.legalName.trim()||draft.legalName.trim().length>200)errors.legalName='Ingresa la razón social (hasta 200 caracteres).';
  if(!draft.representativeName.trim()||draft.representativeName.trim().length>160)errors.representativeName='Ingresa el representante legal (hasta 160 caracteres).';
  const phone=draft.phone.trim(),email=draft.email.trim();
  if(phone&&(phone.length>15||!/^\+?[\d ()-]+$/.test(phone)||phone.replace(/\D/g,'').length<7))errors.phone='Ingresa un teléfono válido de hasta 15 caracteres.';
  if(email&&(email.length>150||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split('@').length!==2))errors.email='Ingresa un correo válido de hasta 150 caracteres.';
  if(draft.address.trim().length>500)errors.address='La dirección admite hasta 500 caracteres.';
  return errors;
}

async function saveSupplier(draft:Fields,id?:string):Promise<Supplier>{
  const response=await apiFetch(id?API+'/'+encodeURIComponent(id):API,{
    method:id?'PUT':'POST',headers:{...authHeader(),'Content-Type':'application/json'},body:JSON.stringify(draft),
  });
  if(response.status===401)notifySessionExpired();
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(result?.error||'No se pudo guardar el proveedor.');
  if(!result)throw new Error('No se pudo guardar el proveedor.');
  return result;
}

export function SuppliersPage({path,navigate}:Props){
  const [notice,setNotice]=useState('');
  const [query,setQuery]=useState(''),[page,setPage]=useState(1);
  const route=crudRoute(SUPPLIERS,path);
  const detail=detailRouteId(SUPPLIERS,path);
  const go=(target:string)=>{setNotice('');navigate(target)};
  function saved(supplier:Supplier,edited:boolean){
    setNotice(edited?'El proveedor se actualizó correctamente.':'El proveedor se registró correctamente.');
    navigate(detailPath(SUPPLIERS,supplier.id));
  }
  if(route.kind==='new')return <SupplierForm key="new" navigate={go} onSaved={saved}/>;
  if(route.kind==='edit')return <SupplierRecord key={'edit-'+route.id} id={route.id} mode="edit" navigate={go} notice="" onSaved={saved}/>;
  if(detail)return <SupplierRecord key={'detail-'+detail} id={detail} mode="detail" navigate={go} notice={notice} onSaved={saved}/>;
  return <SuppliersList navigate={go} filters={{query,page,setQuery,setPage}}/>;
}

type SupplierFilters={query:string;page:number;setQuery:(value:string)=>void;setPage:(value:number)=>void};
function SuppliersList({navigate,filters}:{navigate:Props['navigate'];filters:SupplierFilters}){
  const {query,page,setQuery,setPage}=filters;
  const filtered=Boolean(query.trim());
  const [data,setData]=useState<Result>({items:[],total:0});
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading'),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    setStatus('loading');
    const timer=setTimeout(()=>{
      const qs=new URLSearchParams({q:query.trim(),page:String(page),pageSize:String(SIZE)});
      readApi<Result>(API+'?'+qs.toString()).then(result=>{
        if(active){setData(result);setStatus('ready')}
      }).catch(err=>{if(active){setError(failure(err));setStatus('error')}});
    },query?220:0);
    return()=>{active=false;clearTimeout(timer)};
  },[query,page,retry]);
  const clear=()=>{setPage(1);setQuery('')};
  return <section className="supplier-page">
    <Title title="Proveedores" text="Consulta y administra los datos comerciales y de contacto de los proveedores."
      action={<ArticoButton variant="primary" icon="add" onClick={()=>navigate(createPath(SUPPLIERS))}>{t('Nuevo proveedor')}</ArticoButton>}/>
    <ResponsiveFilters active={filtered}>
      <SearchField label="Buscar proveedor" placeholder="RUC, razón social o representante" value={query}
        onChange={value=>{setPage(1);setQuery(value.slice(0,100))}}/>
      {filtered&&<ArticoButton compact onClick={clear}>{t('Limpiar filtros')}</ArticoButton>}
    </ResponsiveFilters>
    {status==='loading'?<div className="loading-state" role="status">{t('Consultando proveedores…')}</div>
      :status==='error'?<Feedback tone="error" title="Consulta de proveedores interrumpida" detail={error} actions={<ArticoButton compact onClick={()=>setRetry(n=>n+1)}>{t('Reintentar')}</ArticoButton>}/>
      :!data.items.length&&page===1?<Feedback tone="info"
        title={filtered?'Sin resultados para estos filtros.':'No se encontraron proveedores.'}
        detail={filtered?'Prueba con otros términos o limpia los filtros.':'Registra un proveedor antes de crear la entrada.'}
        actions={filtered?<ArticoButton onClick={clear}>{t('Limpiar filtros')}</ArticoButton>
          :undefined}/>
      :<>
        <p className="result supplier-count" role="status">{formatNumber(data.total)} {t(data.total===1?'proveedor encontrado':'proveedores encontrados')}</p>
        <GridTable rows={data.items} empty="No se encontraron proveedores." cols={[
          {key:'ruc',label:'RUC',render:s=><span className="code-text">{val(s.ruc)}</span>},
          {key:'legalName',label:'Razón social',render:s=><strong>{val(s.legalName)}</strong>},
          {key:'representativeName',label:'Representante legal',render:s=>val(s.representativeName)},
          {key:'phone',label:'Teléfono',render:s=>val(s.phone)},
          {key:'email',label:'Correo electrónico',render:s=>val(s.email)},
          {key:'actions',label:'Acciones',render:s=><div className="supplier-actions">
            <ArticoButton compact icon="visibility" aria-label={t('Ver detalle')+': '+val(s.legalName)} onClick={()=>navigate(detailPath(SUPPLIERS,String(s.id)))}>{t('Ver detalle')}</ArticoButton>
            <ArticoButton compact icon="edit" aria-label={t('Editar proveedor')+': '+val(s.legalName)} onClick={()=>navigate(createPath(SUPPLIERS,String(s.id)))}>{t('Editar')}</ArticoButton>
          </div>},
        ]}/>
        {(page>1||data.total>SIZE)&&<nav className="artico-pagination" aria-label={t('Páginas de proveedores')}>
          <ArticoButton compact disabled={page===1} onClick={()=>setPage(Math.max(1,page-1))}>{t('Anterior')}</ArticoButton>
          <span>{t('Página')} {formatNumber(page)}</span>
          <ArticoButton compact disabled={page*SIZE>=data.total} onClick={()=>setPage(page+1)}>{t('Siguiente')}</ArticoButton>
        </nav>}
      </>}
  </section>;
}

function SupplierRecord({id,mode,navigate,notice,onSaved}:{
  id:string;mode:'edit'|'detail';navigate:Props['navigate'];notice:string;onSaved:(item:Supplier,edited:boolean)=>void;
}){
  const [supplier,setSupplier]=useState<Supplier|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    setError('');
    readApi<Supplier>(API+'/'+encodeURIComponent(id)).then(value=>{if(active)setSupplier(value)})
      .catch(err=>{if(active)setError(failure(err))});
    return()=>{active=false};
  },[id,retry]);
  const back=()=>navigate(SUPPLIERS);
  const title=mode==='edit'?'Editar proveedor':'Detalle del proveedor';
  if(!supplier)return <FormPage title={title} back onBack={back}>
    {error?<Feedback tone="error" title="Consulta de proveedores interrumpida" detail={error} actions={<ArticoButton compact onClick={()=>setRetry(n=>n+1)}>{t('Reintentar')}</ArticoButton>}/>
      :<div className="loading-state" role="status">{t('Consultando proveedor…')}</div>}
  </FormPage>;
  if(mode==='edit')return <SupplierForm key={supplier.id} supplier={supplier} navigate={navigate} onSaved={onSaved}/>;
  const fields:[string,string|null][]=[
    ['RUC',supplier.ruc],['Representante legal',supplier.representativeName],['Teléfono',supplier.phone],
    ['Correo electrónico',supplier.email],['Dirección',supplier.address],
  ];
  return <FormPage title={title} back onBack={back}>
    {notice&&<Feedback tone="success" title="Proveedor guardado" detail={notice}/>}
    <section className="artico-panel standard-form-surface" aria-labelledby="supplier-name">
      <h2 id="supplier-name">{supplier.legalName}</h2>
      <dl className="artico-detail-grid">{fields.map(([key,value])=><div key={key}>
        <dt>{t(key)}</dt><dd>{value||'—'}</dd>
      </div>)}</dl>
      {supplier.hasReceipts&&<p>{t('Este proveedor ya está vinculado a entradas de mercadería.')}</p>}
      <FormActions><ArticoButton icon="edit" variant="primary" onClick={()=>navigate(createPath(SUPPLIERS,id))}>{t('Editar proveedor')}</ArticoButton></FormActions>
    </section>
  </FormPage>;
}

function SupplierForm({supplier,navigate,onSaved}:{supplier?:Supplier;navigate:Props['navigate'];onSaved:(item:Supplier,edited:boolean)=>void}){
  const suspended=useWriteSuspended(API);
  const [initial]=useState<Fields>(()=>supplier?{
    ruc:supplier.ruc,legalName:supplier.legalName,representativeName:supplier.representativeName,
    phone:supplier.phone??'',email:supplier.email??'',address:supplier.address??'',
  }:{...empty});
  const [draft,setDraft]=useState(initial),[saving,setSaving]=useState(false),[error,setError]=useState(''),[leave,setLeave]=useState(false);
  const dirty=Object.keys(initial).some(key=>initial[key as keyof Fields]!==draft[key as keyof Fields]);
  useBeforeUnload(dirty&&!saving);
  const validation=useFieldValidation(validate(draft),fieldId);
  const set=(name:keyof Fields,value:string)=>setDraft(old=>({...old,[name]:value}));
  const back=()=>navigate(supplier?detailPath(SUPPLIERS,supplier.id):SUPPLIERS);
  const requestLeave=()=>dirty?setLeave(true):back();
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(saving||suspended||!validation.check())return;
    setSaving(true);setError('');
    try{onSaved(await saveSupplier(draft,supplier?.id),Boolean(supplier))}
    catch(err){setError(failure(err));setSaving(false)}
  }
  const titles={ruc:'RUC',legalName:'Razón social',representativeName:'Representante legal',phone:'Teléfono',email:'Correo electrónico',address:'Dirección'} as const;
  const input=(name:Exclude<keyof Fields,'address'>,options:{max:number;required?:boolean;type?:string;inputMode?:'numeric';hint?:string;readOnly?:boolean})=>
    <FormField id={fieldId(name)} label={titles[name]} required={options.required} hint={options.hint} error={validation.visible(name)}>
      <input {...validation.bind(name)} value={draft[name]} onChange={event=>set(name,event.target.value)} autoComplete="off"
        maxLength={options.max} type={options.type??'text'} inputMode={options.inputMode} readOnly={options.readOnly} disabled={saving}/>
    </FormField>;
  return <FormPage title={supplier?'Editar proveedor':'Nuevo proveedor'} description="Registra la información comercial y de contacto del proveedor." back onBack={requestLeave} busy={saving}>
    {error&&<Feedback tone="error" title="Revisa los datos del proveedor" detail={error}/>}
    {supplier?.hasReceipts&&<Feedback tone="warning" title="RUC protegido" detail="El RUC está protegido porque el proveedor ya está vinculado a entradas." announce={false}/>}
    <form className="artico-panel standard-form-surface" noValidate onSubmit={submit} aria-busy={saving}>
      <div className="standard-form-grid">
        {input('ruc',{max:11,required:true,inputMode:'numeric',readOnly:Boolean(supplier?.hasReceipts),
          hint:supplier?.hasReceipts?undefined:'Ingresa los 11 dígitos del RUC.'})}
        {input('legalName',{max:200,required:true})}
        {input('representativeName',{max:160,required:true})}
        {input('phone',{max:15,type:'tel'})}
        {input('email',{max:150,type:'email'})}
        <FormField id={fieldId('address')} label={titles.address} error={validation.visible('address')} full>
          <textarea {...validation.bind('address')} rows={3} maxLength={500} disabled={saving} value={draft.address} onChange={event=>set('address',event.target.value)}/>
        </FormField>
      </div>
      <FormActions onCancel={requestLeave} submitLabel={supplier?'Guardar cambios':'Guardar proveedor'} busy={saving} submitDisabled={suspended}/>
    </form>
    <OperationDialog operation="discard" open={leave} onCancel={()=>setLeave(false)} onConfirm={back}/>
  </FormPage>;
}
