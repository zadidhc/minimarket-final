import {apiResult} from '../../network/apiResult';
import {Feedback} from '../ui/Feedback';
import {apiFetch} from '../../network/browserConnection';
import {FormPage,FormField,FormActions} from '../ui/FormComponents';
import {crudRoute,createPath} from '../ui/formPolicy';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {t} from '../../i18n';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {ArticoButton,StatusSwitch,FieldHelp,SearchField,StatusFilter,ResponsiveFilters} from './Controls';
import {Symbol} from './ArticoShell';
import {OperationDialog} from '../ui/OperationDialog';
import {GridTable,Title,readApi} from './Management';
import {useFieldValidation} from './useFieldValidation';
import {businessErrors,branchErrors} from './organizationValidation';

export type Business={id:string;trade_name:string;legal_name:string;ruc:string;logo_url:string|null;phone:string|null;email:string|null;tax_address:string|null;tax_regime:string};
type Branch={id:string;code:string;name:string;address:string;phone:string|null;status:string;ubigeo_code:string|null;establishment_code:string|null;tax_configuration:string;district:string|null;province:string|null;department:string|null};
type Geo={departments:{code:string;name:string}[];provinces:{code:string;name:string;department_code:string}[];districts:{code:string;name:string;province_code:string}[]};
async function writeApi<T>(url:string,method:string,body:unknown):Promise<T>{
  const response=await apiFetch(url,{method,headers:{...authHeader(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(response.status===401)notifySessionExpired();
  return apiResult<T>(response,'No se pudo guardar. Revisa los datos del formulario antes de continuar.');
}
function message(e:unknown){return e instanceof Error?e.message:'No se pudo completar la operación.'}
function OrgError({id,error}:{id:string;error?:string}){
  return error?<small className="field-feedback org-field-error" id={id+'-error'} role="alert">{t(error)}</small>:null;
}
const regimeLabels:Record<string,string>={NRUS:'Nuevo RUS (NRUS)',RER:'Régimen Especial (RER)',RMT:'Régimen MYPE Tributario (RMT)',GENERAL:'Régimen General'};
const configurationLabel=(value:unknown)=>value==='AMAZONIA_CONDICIONAL'?'Amazonía (condicional)':value==='GENERAL'?'General':'—';
const businessId=(key:string)=>key==='tax_regime'?'business-tax-regime':key==='tax_address'?'business-tax-address':'business-'+key;
const branchId=(key:string)=>key==='tax_configuration'?'branch-tax-config':key==='ubigeo_code'?'branch-ubigeo':'branch-'+key;
const regimes:Record<string,string>={
  NRUS:'Nuevo Régimen Único Simplificado (NRUS). Selecciona este valor solo si corresponde al régimen registrado del negocio.',
  RER:'Régimen Especial de Renta (RER). Registra el régimen declarado por la empresa.',
  RMT:'Régimen MYPE Tributario (RMT). Registra el régimen declarado por la empresa.',
  GENERAL:'Régimen General. Registra el régimen declarado por la empresa.'
};
const businessHelp:Partial<Record<keyof Business,string>>={
  trade_name:'Nombre que verá el personal en el menú y en la identificación de los comprobantes.',
  legal_name:'Nombre legal del negocio. Debe coincidir con el registro fiscal.',
  phone:'Celular de 9 dígitos o fijo con código de área. Puedes usar +51.',
  email:'Usa el formato usuario@dominio.com. Es el correo de contacto del negocio; puedes dejarlo vacío.'
};
const branchHelp:Partial<Record<keyof Branch,string>>={
  code:'Identificador interno único dentro del negocio. Ejemplo: S02.',
  establishment_code:'Código del establecimiento registrado para la sucursal; cuatro dígitos. No es el código interno.',
  name:'Nombre que identifica la sucursal en el panel y en las operaciones.',
  phone:'Celular de 9 dígitos o fijo con código de área. Puedes usar +51.'
};

export function BusinessMark({logo,name,className=''}:{logo?:string|null;name?:string;className?:string}){
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[logo]);
  return <span className={'business-mark '+className}>{logo&&!failed?<img src={logo} alt={t(name?'Logo de '+name:'Logotipo')} onError={()=>setFailed(true)}/>:<Symbol name="storefront"/>}</span>
}
async function prepareLogo(file:File):Promise<string>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Selecciona un archivo PNG, JPEG o WebP.');
  if(file.size>10*1024*1024)throw new Error('La imagen original no debe superar 10 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo procesar la imagen.');
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    let value=canvas.toDataURL('image/png');
    if(value.length>520000)value=canvas.toDataURL('image/webp',.82);
    if(value.length>520000)throw new Error('El logotipo es demasiado pesado. Usa una imagen más pequeña.');
    return value;
  }finally{bitmap.close()}
}
export function ReceiptIdentity({business}:{business:Business}){
  return <div className="receipt-identity"><BusinessMark logo={business.logo_url} name={business.trade_name}/><strong>{business.trade_name}</strong><span>{business.legal_name}</span><span>RUC: {business.ruc}</span>{business.tax_address&&<span>{business.tax_address}</span>}</div>
}
export function BusinessPage({onSaved}:{onSaved:(value:Business)=>void}){
  const [saved,setSaved]=useState<Business|null>(null);
  const [draft,setDraft]=useState<Business|null>(null);
  const [logoChanged,setLogoChanged]=useState(false);
  const [busy,setBusy]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [preview,setPreview]=useState(false);
  const [discard,setDiscard]=useState(false);
  const [load,setLoad]=useState(0);
  const fileRef=useRef<HTMLInputElement>(null);
  const validation=useFieldValidation(businessErrors(draft),businessId);
  useEffect(()=>{let active=true;setError('');readApi<Business>('/api/workspace/business').then(d=>{if(active){setSaved(d);setDraft(d);setLogoChanged(false)}}).catch(e=>{if(active)setError(message(e))});return()=>{active=false}},[load]);
  const patch=(key:keyof Business,value:string|null)=>setDraft(d=>d?{...d,[key]:value}:d);
  async function choose(file:File|undefined){
    if(!file)return;setProcessing(true);setError('');setNotice('');
    try{patch('logo_url',await prepareLogo(file));setLogoChanged(true)}
    catch(e){setError(message(e))}finally{setProcessing(false);if(fileRef.current)fileRef.current.value=''}
  }
  function reset(){validation.reset();setDraft(saved);setLogoChanged(false);setError('');setNotice('');setDiscard(false)}
  async function save(e:FormEvent){
    e.preventDefault();if(!draft||busy||processing||!validation.check())return;
    setBusy(true);setError('');setNotice('');
    const {id:_,logo_url,...fields}=draft;
    try{const result=await writeApi<Business>('/api/admin/business','PUT',{...fields,...(logoChanged?{logo_url}:{})});setSaved(result);setDraft(result);validation.reset();setLogoChanged(false);setNotice('Configuración guardada correctamente.');onSaved(result)}
    catch(e){setError(message(e))}finally{setBusy(false)}
  }
  const dirty=JSON.stringify(draft)!==JSON.stringify(saved);
  useBeforeUnload(dirty&&!busy);
  if(!draft)return <><Title title={t("Negocio")} text={t("Configura la identidad y datos fiscales del negocio.")}/>{error?<div role="alert" className="alert">{t(error)}<ArticoButton onClick={()=>setLoad(x=>x+1)}>{t("Reintentar")}</ArticoButton></div>:<div className="loading-state">{t("Cargando configuración…")}</div>}</>;
  const fields:[keyof Business,string,number,string,boolean][]=[['trade_name','Nombre comercial',150,'text',true],['legal_name','Razón social',200,'text',true],['phone','Teléfono (opcional)',15,'tel',false],['email','Correo electrónico (opcional)',150,'email',false]];
  const input=(key:keyof Business,label:string,max:number,type:string,required:boolean)=><FormField id={businessId(key)} label={label} help={businessHelp[key]} required={required} error={validation.visible(key)} key={key}><input {...validation.bind(key)} value={draft[key]||''} onChange={e=>patch(key,e.target.value)} required={required} type={type} autoComplete={type==='tel'?'tel':type==='email'?'email':undefined} placeholder={type==='email'?'usuario@dominio.com':type==='tel'?'987654321':undefined} maxLength={max} disabled={busy}/></FormField>;
  return <FormPage title="Negocio" description="Datos fiscales de la empresa emisora para boletas, facturas y reportes.">
    {notice&&<Feedback tone="success" title="Datos de organización guardados" detail={notice}/>}
    {error&&<Feedback tone="error" title="Revisa los datos del negocio" detail={error}/>}
    <form className="artico-panel standard-form-surface org-business-form" onSubmit={save} noValidate>
      <div className="org-logo-row"><BusinessMark logo={draft.logo_url} name={draft.trade_name}/><div className="org-logo-details">
        <span className="artico-field-label org-logo-title"><strong>{t("Logotipo para comprobantes")}</strong><FieldHelp title={t("Logotipo")}>{t("El archivo se optimiza y se guarda con la configuración del negocio. El nombre y la imagen identifican el negocio en la sesión y en la vista previa de comprobantes.")}</FieldHelp></span><p>{t("PNG, JPG o WebP. Se optimiza al guardar.")}</p>
        <div className="org-inline"><ArticoButton compact icon="upload" disabled={busy||processing} onClick={()=>fileRef.current?.click()}>{t(processing?'Procesando…':'Cargar logotipo')}</ArticoButton>
          {draft.logo_url&&<ArticoButton compact variant="danger" icon="delete" disabled={busy||processing} onClick={()=>{patch('logo_url',null);setLogoChanged(true)}}>{t("Quitar")}</ArticoButton>}
          <ArticoButton compact icon="visibility" onClick={()=>setPreview(v=>!v)}>{t(preview?'Ocultar vista previa':'Vista previa')}</ArticoButton>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={t("Archivo de logotipo")} onChange={e=>void choose(e.target.files?.[0])}/>
        </div>
      </div></div>
      {preview&&<section className="org-preview"><div className="org-preview-caption"><strong>{t("Vista previa de identificación del comprobante")}</strong><small>{t("No es una venta ni un documento emitido.")}</small></div><div className="receipt-preview"><ReceiptIdentity business={draft}/><div className="receipt-divider"/><small>{t("BOLETA / FACTURA · VISTA PREVIA")}</small></div></section>}
      <div className="standard-form-grid">
        {fields.slice(0,2).map(f=>input(...f))}
        <FormField id="business-ruc" required label={t("RUC (11 dígitos)")} help="Ingresa los 11 dígitos del RUC registrado. El sistema valida el formato, no consulta ni certifica el registro de SUNAT." error={validation.visible("ruc")} hint={/^\d{11}$/.test(draft.ruc)?"Formato válido (11 dígitos)":"Debe contener 11 dígitos."}><input {...validation.bind("ruc")} value={draft.ruc} required maxLength={11} pattern="[0-9]{11}" inputMode="numeric" onChange={e=>patch('ruc',e.target.value)} disabled={busy}/></FormField>
        <FormField id="business-tax-regime" required label={t("Régimen tributario")} help={<>{t(regimes[draft.tax_regime]||'Selecciona el régimen registrado.')} {t("Este dato no calcula impuestos ni confirma requisitos tributarios.")}</>} error={validation.visible("tax_regime")}><select {...validation.bind("tax_regime")} required value={draft.tax_regime} onChange={e=>patch('tax_regime',e.target.value)} disabled={busy}><option value="NRUS">{t("Nuevo RUS (NRUS)")}</option><option value="RER">{t("Régimen Especial (RER)")}</option><option value="RMT">{t("Régimen MYPE Tributario (RMT)")}</option><option value="GENERAL">{t("Régimen General")}</option></select></FormField>
        {fields.slice(2).map(f=>input(...f))}
        <FormField id="business-tax-address" label={t("Domicilio fiscal")} help="Dirección fiscal registrada del negocio; no tiene que ser la dirección de todas las sucursales." full error={validation.visible("tax_address")}><input {...validation.bind("tax_address")} value={draft.tax_address||''} onChange={e=>patch('tax_address',e.target.value)} maxLength={500} disabled={busy}/></FormField>
      </div>
      <FormActions onCancel={()=>setDiscard(true)} cancelLabel="Descartar cambios" submitLabel="Guardar configuración" busy={busy} disabled={processing||!dirty}/>
    </form>
    <OperationDialog operation="discard" open={discard} onCancel={()=>setDiscard(false)} onConfirm={reset}/>
  </FormPage>;
}
const blankBranch=()=>({id:'',code:'',name:'',address:'',phone:'',status:'ACTIVA',ubigeo_code:'',establishment_code:'',tax_configuration:'GENERAL',district:null,province:null,department:null});
export function BranchesPage({onChanged,path,navigate}:{onChanged:()=>void;path:string;navigate:(target:string,replace?:boolean)=>void}){
  const formScreen=path!=="/sucursales";const [readyPath,setReadyPath]=useState("");const [formLoadError,setFormLoadError]=useState("");
  const [rows,setRows]=useState<Branch[]>([]);const [geo,setGeo]=useState<Geo>({departments:[],provinces:[],districts:[]});
  const [businessRegime,setBusinessRegime]=useState('');
  const [loading,setLoading]=useState(true);const [query,setQuery]=useState('');const [status,setStatus]=useState('');
  const [draft,setDraft]=useState<Branch|null>(null);const [discardBranch,setDiscardBranch]=useState(false);const originalBranch=useRef('');const [dep,setDep]=useState('');const [province,setProvince]=useState('');
  const [confirm,setConfirm]=useState<Branch|null>(null);const [deleteTarget,setDeleteTarget]=useState<Branch|null>(null);const [deleteProblem,setDeleteProblem]=useState('');const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [modalError,setModalError]=useState('');const [notice,setNotice]=useState('');
  const [reload,setReload]=useState(0);
  const errors=branchErrors(draft,dep);
  if(draft&&!errors.code&&rows.some(r=>r.id!==draft.id&&r.code.toUpperCase()===draft.code.trim().toUpperCase()))errors.code="Ya existe una sucursal con ese código.";
  const validation=useFieldValidation(errors,key=>key==='ubigeo_code'?(province?'branch-district':dep?'branch-province':'branch-department'):branchId(key));
  useEffect(()=>{let active=true;setLoading(true);setError('');Promise.all([readApi<Branch[]>('/api/admin/branches'),readApi<Geo>('/api/admin/geography'),readApi<Business>('/api/workspace/business')]).then(([r,g,b])=>{if(active){setRows(r);setGeo(g);setBusinessRegime(b.tax_regime)}}).catch(e=>{if(active)setError(message(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[reload]);
  const initialize=(branch:Branch|null)=>{validation.reset();setModalError('');setNotice('');const form=branch||blankBranch();originalBranch.current=JSON.stringify(form);setDraft({...form});setDep(form.ubigeo_code?.slice(0,2)||'');setProvince(form.ubigeo_code?.slice(0,4)||'')};
  const open=(branch:Branch|null)=>navigate(createPath('/sucursales',branch?.id));
  useEffect(()=>{
    setReadyPath('');setFormLoadError('');setDiscardBranch(false);
    const route=crudRoute('/sucursales',path);
    if(route.kind==='list'){setDraft(null);return}
    if(loading||error)return;
    if(route.kind==='new'){initialize(null);setReadyPath(path)}
    else if(route.kind==='edit'){const branch=rows.find(row=>row.id===route.id);if(branch){initialize(branch);setReadyPath(path)}else setFormLoadError('No se encontró la sucursal.')}
  },[path,loading,reload]);
  const dirty=Boolean(draft&&(JSON.stringify(draft)!==originalBranch.current||dep!==(draft.ubigeo_code?.slice(0,2)||'')||province!==(draft.ubigeo_code?.slice(0,4)||'')));
  useBeforeUnload(formScreen&&dirty&&!busy);
  const leaveBranch=()=>{setDraft(null);navigate('/sucursales',true)};
  const closeBranch=()=>{if(busy)return;if(dirty)setDiscardBranch(true);else leaveBranch()};
  const patch=(key:keyof Branch,value:string)=>setDraft(d=>d?{...d,[key]:value}:d);
  const upsert=(result:Branch)=>{setRows(old=>[...old.filter(r=>r.id!==result.id),result].sort((a,b)=>a.code.localeCompare(b.code)));onChanged()};
  async function save(e:FormEvent){
    e.preventDefault();if(!draft||busy||!validation.check())return;setBusy(true);setModalError('');
    const {id,code,name,address,phone,ubigeo_code,establishment_code,tax_configuration}=draft;
    try{const result=await writeApi<Branch>('/api/admin/branches'+(id?'/'+id:''),id?'PUT':'POST',{code,name,address,phone,ubigeo_code,establishment_code,tax_configuration});upsert(result);leaveBranch();setNotice(id?'Sucursal actualizada correctamente.':'Sucursal registrada correctamente.')}
    catch(e){setModalError(message(e))}finally{setBusy(false)}
  }
  async function changeState(branch:Branch){
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{const next=branch.status==='ACTIVA'?'INACTIVA':'ACTIVA';const result=await writeApi<Branch>('/api/admin/branches/'+branch.id+'/status','PATCH',{status:next});upsert(result);setNotice(next==='ACTIVA'?'Sucursal activada.':'Sucursal desactivada.');setConfirm(null)}
    catch(e){setError(message(e));setConfirm(null)}finally{setBusy(false)}
  }
  async function removeBranch(branch:Branch){
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      await writeApi('/api/admin/branches/'+branch.id,'DELETE',{});
      setRows(old=>old.filter(r=>r.id!==branch.id));setNotice('Sucursal eliminada correctamente.');onChanged();
    }catch(e){setDeleteProblem(message(e))}
    finally{setDeleteTarget(null);setBusy(false)}
  }
  const filtered=rows.filter(r=>(!status||r.status===status)&&[r.name,r.code,r.address,r.district,r.ubigeo_code].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase())));
  const fields:[keyof Branch,string,number,boolean][]=[['code','Código',30,true],['establishment_code','Código de establecimiento',4,false],['name','Nombre de sucursal',120,true],['address','Dirección',500,true],['phone','Teléfono (opcional)',15,false]];
  return <>
    {!formScreen&&<>
    <Title title={t("Sucursales")} text={t("Administra establecimientos, ubigeo y estado operativo.")} action={<ArticoButton variant="primary" icon="add_business" disabled={loading||busy} onClick={()=>open(null)}>{t("Nueva sucursal")}</ArticoButton>}/>
    {notice&&<Feedback tone="success" title="Datos de organización guardados" detail={notice}/>}{error&&<div className="alert" role="alert">{t(error)}{!rows.length&&<ArticoButton compact onClick={()=>setReload(x=>x+1)}>{t("Reintentar")}</ArticoButton>}</div>}
    <ResponsiveFilters className="artico-filters org-branch-filters" active={!!(query||status)}><SearchField label="Buscar" placeholder="Código, nombre o ubigeo" value={query} onChange={setQuery}/><StatusFilter value={status} onChange={setStatus} options={[['','Todos'],['ACTIVA','Activo'],['INACTIVA','Inactivo']]}/><span className="org-count">{filtered.length} {t("sucursales")}</span></ResponsiveFilters>
    {loading?<div className="loading-state">{t("Consultando sucursales…")}</div>:<GridTable rows={filtered} cols={[
      {key:'code',label:'Código',render:r=><span className="code-text">{String(r.code)}</span>},
      {key:'name',label:'Nombre y ubigeo',render:r=><div className="org-branch-identity"><strong>{String(r.name)}</strong><small>{[r.department,r.province,r.district].filter(Boolean).join(' / ')||t('Sin ubigeo')}{r.ubigeo_code?' ('+String(r.ubigeo_code)+')':''}</small><small>{String(r.address)}</small></div>},
      {key:'establishment_code',label:'Estab. SUNAT'},
      {key:'tax_configuration',label:'Régimen / configuración tributaria',render:r=><div className="org-branch-identity"><strong>{t(regimeLabels[businessRegime]||'—')}</strong><small>{t(configurationLabel(r.tax_configuration))}</small></div>},
      {key:'status',label:'Estado',render:r=><StatusSwitch value={String(r.status)} label={'Estado de '+String(r.name)} disabled={busy} onToggle={()=>{const b=r as Branch;setConfirm(b)}}/>},
      {key:'actions',label:'Acciones',render:r=><div className="org-row-actions"><ArticoButton compact icon="edit" onClick={()=>open(r as Branch)}>{t("Editar")}</ArticoButton><ArticoButton compact icon="delete" variant="danger" disabled={busy} onClick={()=>{const b=r as Branch;setError('');setNotice('');if(b.status==='ACTIVA')setDeleteProblem('Desactiva la sucursal desde Estado antes de eliminarla.');else setDeleteTarget(b)}}>{t("Eliminar")}</ArticoButton></div>}
    ]}/>}
    </>}
    {formScreen&&(draft&&readyPath===path?<FormPage title={draft.id?'Editar sucursal':'Nueva sucursal'} description="Configura el establecimiento, ubigeo y datos operativos." back busy={busy} onBack={closeBranch}>
      <form onSubmit={save} className="artico-panel standard-form-surface" noValidate>
        {modalError&&<Feedback tone="error" title="Revisa los datos de la sucursal" detail={modalError}/>}
        <div className="standard-form-grid">
          {fields.map(([k,l,max,required],i)=><FormField key={k} full={i>=2} id={branchId(k)} label={l} help={branchHelp[k]} required={required} error={validation.visible(k)}><input {...validation.bind(k)} value={draft[k]||''} onChange={e=>patch(k,e.target.value)} required={required} type={k==='phone'?'tel':'text'} inputMode={k==='phone'?'tel':k==='establishment_code'?'numeric':undefined} placeholder={k==='phone'?'987654321':undefined} maxLength={max} pattern={k==='establishment_code'?'[0-9]{4}':undefined} disabled={busy}/></FormField>)}
          <fieldset className="org-geo org-full"><legend><span className="artico-field-label org-geo-title">{t("Ubigeo (departamento, provincia y distrito)")}<FieldHelp title={t("Ubigeo")}>{t("Código geográfico de seis dígitos. Elige departamento, provincia y distrito de la ubicación de la sucursal; el sistema selecciona el código correspondiente.")}</FieldHelp></span></legend><div className="org-geo-grid">
            <select id="branch-department" onBlur={()=>validation.mark("ubigeo_code")} aria-invalid={Boolean(validation.visible("ubigeo_code")&&!dep)} aria-describedby={validation.visible("ubigeo_code")?"branch-ubigeo-error":undefined} aria-label={t("Departamento")} value={dep} onChange={e=>{setDep(e.target.value);setProvince('');patch('ubigeo_code','')}} disabled={busy}><option value="">{t("Departamento")}</option>{geo.departments.map(d=><option key={d.code} value={d.code}>{d.name}</option>)}</select>
            <select id="branch-province" onBlur={()=>validation.mark("ubigeo_code")} aria-invalid={Boolean(validation.visible("ubigeo_code")&&dep&&!province)} aria-describedby={validation.visible("ubigeo_code")?"branch-ubigeo-error":undefined} aria-label={t("Provincia")} value={province} onChange={e=>{setProvince(e.target.value);patch('ubigeo_code','')}} disabled={!dep||busy}><option value="">{t("Provincia")}</option>{geo.provinces.filter(p=>p.department_code===dep).map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select>
            <select id="branch-district" onBlur={()=>validation.mark("ubigeo_code")} aria-invalid={Boolean(validation.visible("ubigeo_code")&&province)} aria-describedby={validation.visible("ubigeo_code")?"branch-ubigeo-error":undefined} aria-label={t("Distrito")} value={draft.ubigeo_code||''} onChange={e=>patch('ubigeo_code',e.target.value)} disabled={!province||busy}><option value="">{t("Distrito")}</option>{geo.districts.filter(d=>d.province_code===province).map(d=><option key={d.code} value={d.code}>{d.name}</option>)}</select>
          </div>{validation.visible("ubigeo_code")?<OrgError id="branch-ubigeo" error={validation.visible("ubigeo_code")}/>:<small>{t("Opcional. Se muestran solo las localidades registradas en la base.")}</small>}</fieldset>
          <FormField id="branch-tax-regime" label="Régimen tributario del negocio" help="Se hereda del negocio. Se modifica desde Negocio, no desde cada sucursal." full><input id="branch-tax-regime" value={t(regimeLabels[businessRegime]||"—")} readOnly/></FormField>
          <FormField id="branch-tax-config" required label={t("Configuración tributaria")} help="General es la configuración habitual. Amazonía (condicional) registra una configuración especial sujeta a las reglas aplicables; no activa una exoneración por sí sola." full error={validation.visible("tax_configuration")} hint="La selección no concede una exoneración automáticamente."><select {...validation.bind("tax_configuration")} required value={draft.tax_configuration} onChange={e=>patch('tax_configuration',e.target.value)} disabled={busy}><option value="GENERAL">{t("General")}</option><option value="AMAZONIA_CONDICIONAL">{t("Amazonía (condicional)")}</option></select></FormField>
        </div>
        <FormActions onCancel={closeBranch} busy={busy} submitLabel={draft.id?'Guardar cambios':'Crear sucursal'}/>
      </form>
    </FormPage>:<FormPage title={crudRoute('/sucursales',path).kind==='edit'?'Editar sucursal':'Nueva sucursal'} back onBack={leaveBranch}>{error||formLoadError?<div className="alert" role="alert">{t(error||formLoadError)}<ArticoButton onClick={()=>setReload(x=>x+1)}>{t("Reintentar")}</ArticoButton></div>:<div className="loading-state" role="status">{t("Consultando sucursales…")}</div>}</FormPage>)}
    <OperationDialog operation={confirm?.status==="ACTIVA"?"deactivate":"activate"} open={!!confirm} entity="sucursal" message={confirm?<>{t("Sucursal")}: <strong>{confirm.name}</strong>. {t(confirm.status==="ACTIVA"?"Quedará inactiva y se conservará su historial.":"Volverá a estar disponible para nuevas operaciones.")}</>:""} loading={busy} onCancel={()=>setConfirm(null)} onConfirm={()=>{if(confirm)void changeState(confirm)}}/>
    <OperationDialog operation="delete" open={!!deleteTarget} entity="sucursal" message={t("Se eliminará definitivamente la sucursal si no tiene registros asociados. Esta acción no se puede deshacer.")} loading={busy} onCancel={()=>setDeleteTarget(null)} onConfirm={()=>{if(deleteTarget)void removeBranch(deleteTarget)}}/>
    <OperationDialog operation="discard" open={discardBranch} onCancel={()=>setDiscardBranch(false)} onConfirm={()=>{setDiscardBranch(false);leaveBranch()}}/>
    <OperationDialog operation="blocked" entity="sucursal" open={!!deleteProblem} title={t("No se puede eliminar la sucursal")} message={deleteProblem} onCancel={()=>setDeleteProblem('')} onConfirm={()=>setDeleteProblem('')}/>
  </>;
}
