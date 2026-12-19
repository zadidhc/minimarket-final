import {t,useLocale,localDateLocale} from '../../i18n';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {ArticoButton,StatusSwitch,FieldHelp,SearchField,StatusFilter,ResponsiveFilters} from './Controls';
import {Symbol} from './ArticoShell';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {GridTable,Title,readApi} from './Management';

type Row=Record<string,unknown>;
export type Business={id:string;trade_name:string;legal_name:string;ruc:string;logo_url:string|null;phone:string|null;email:string|null;tax_address:string|null;tax_regime:string};
type Branch={id:string;code:string;name:string;address:string;phone:string|null;status:string;ubigeo_code:string|null;establishment_code:string|null;tax_configuration:string;district:string|null;province:string|null;department:string|null};
type Geo={departments:{code:string;name:string}[];provinces:{code:string;name:string;department_code:string}[];districts:{code:string;name:string;province_code:string}[]};
async function writeApi<T>(url:string,method:string,body:unknown):Promise<T>{
  const response=await fetch(url,{method,headers:{...authHeader(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(response.status===401)notifySessionExpired();
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'No se pudo guardar.');
  return result as T;
}
function message(e:unknown){return e instanceof Error?e.message:'No se pudo completar la operación.'}
function OrgLabel({id,label,help}:{id:string;label:string;help?:ReactNode}){
  return <div className="artico-field-label"><label htmlFor={id}>{t(label)}</label>{help&&<FieldHelp title={label}>{help}</FieldHelp>}</div>;
}
const regimes:Record<string,string>={
  NRUS:'Nuevo Régimen Único Simplificado (NRUS). Selecciona este valor solo si corresponde al régimen registrado del negocio.',
  RER:'Régimen Especial de Renta (RER). Registra el régimen declarado por la empresa.',
  RMT:'Régimen MYPE Tributario (RMT). Registra el régimen declarado por la empresa.',
  GENERAL:'Régimen General. Registra el régimen declarado por la empresa.'
};
const businessHelp:Partial<Record<keyof Business,string>>={
  trade_name:'Nombre que verá el personal en el menú y en la identificación de los comprobantes.',
  legal_name:'Nombre legal del negocio. Debe coincidir con el registro fiscal.',
  phone:'Número de contacto del negocio; se admiten hasta 15 caracteres.',
  email:'Usa el formato usuario@dominio.com. Es el correo de contacto del negocio; puedes dejarlo vacío.'
};
const branchHelp:Partial<Record<keyof Branch,string>>={
  code:'Identificador interno único dentro del negocio. Ejemplo: S02.',
  establishment_code:'Código del establecimiento registrado para la sucursal; cuatro dígitos. No es el código interno.',
  name:'Nombre que identifica la sucursal en el panel y en las operaciones.'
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
  useEffect(()=>{let active=true;setError('');readApi<Business>('/api/workspace/business').then(d=>{if(active){setSaved(d);setDraft(d);setLogoChanged(false)}}).catch(e=>{if(active)setError(message(e))});return()=>{active=false}},[load]);
  const patch=(key:keyof Business,value:string|null)=>setDraft(d=>d?{...d,[key]:value}:d);
  async function choose(file:File|undefined){
    if(!file)return;setProcessing(true);setError('');setNotice('');
    try{patch('logo_url',await prepareLogo(file));setLogoChanged(true)}
    catch(e){setError(message(e))}finally{setProcessing(false);if(fileRef.current)fileRef.current.value=''}
  }
  function reset(){setDraft(saved);setLogoChanged(false);setError('');setNotice('');setDiscard(false)}
  async function save(e:FormEvent){
    e.preventDefault();if(!draft||busy||processing)return;
    setBusy(true);setError('');setNotice('');
    const {id:_,logo_url,...fields}=draft;
    try{const result=await writeApi<Business>('/api/admin/business','PUT',{...fields,...(logoChanged?{logo_url}:{})});setSaved(result);setDraft(result);setLogoChanged(false);setNotice('Configuración guardada correctamente.');onSaved(result)}
    catch(e){setError(message(e))}finally{setBusy(false)}
  }
  if(!draft)return <><Title title={t("Negocio")} text={t("Configura la identidad y datos fiscales del negocio.")}/>{error?<div role="alert" className="alert">{t(error)}<ArticoButton onClick={()=>setLoad(x=>x+1)}>{t("Reintentar")}</ArticoButton></div>:<div className="loading-state">{t("Cargando configuración…")}</div>}</>;
  const dirty=JSON.stringify(draft)!==JSON.stringify(saved);
  const fields:[keyof Business,string,number,string,boolean][]=[['trade_name','Nombre comercial',150,'text',true],['legal_name','Razón social',200,'text',true],['phone','Teléfono',15,'tel',false],['email','Correo electrónico',150,'email',false]];
  const input=(key:keyof Business,label:string,max:number,type:string,required:boolean)=><div className="org-field" key={key}><OrgLabel id={'business-'+key} label={label} help={businessHelp[key]}/><input id={'business-'+key} value={draft[key]||''} onChange={e=>patch(key,e.target.value)} required={required} type={type} maxLength={max} disabled={busy}/></div>;
  return <div className="org-business">
    <Title title={t("Negocio")} text={t("Datos fiscales de la empresa emisora para boletas, facturas y reportes.")}/>
    {notice&&<div className="notice" role="status"><Symbol name="check_circle"/>{t(notice)}</div>}
    {error&&<div className="alert" role="alert">{t(error)}</div>}
    <form className="artico-panel org-business-form" onSubmit={save}>
      <div className="org-logo-row"><BusinessMark logo={draft.logo_url} name={draft.trade_name}/><div className="org-logo-details">
        <span className="artico-field-label org-logo-title"><strong>{t("Logotipo para comprobantes")}</strong><FieldHelp title={t("Logotipo")}>{t("El archivo se optimiza y se guarda con la configuración del negocio. El nombre y la imagen identifican el negocio en la sesión y en la vista previa de comprobantes.")}</FieldHelp></span><p>{t("PNG, JPG o WebP. Se optimiza al guardar.")}</p>
        <div className="org-inline"><ArticoButton compact icon="upload" disabled={busy||processing} onClick={()=>fileRef.current?.click()}>{t(processing?'Procesando…':'Cargar logotipo')}</ArticoButton>
          {draft.logo_url&&<ArticoButton compact variant="danger" icon="delete" disabled={busy||processing} onClick={()=>{patch('logo_url',null);setLogoChanged(true)}}>{t("Quitar")}</ArticoButton>}
          <ArticoButton compact icon="visibility" onClick={()=>setPreview(v=>!v)}>{t(preview?'Ocultar vista previa':'Vista previa')}</ArticoButton>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={t("Archivo de logotipo")} onChange={e=>void choose(e.target.files?.[0])}/>
        </div>
      </div></div>
      {preview&&<section className="org-preview"><div className="org-preview-caption"><strong>{t("Vista previa de identificación del comprobante")}</strong><small>{t("No es una venta ni un documento emitido.")}</small></div><div className="receipt-preview"><ReceiptIdentity business={draft}/><div className="receipt-divider"/><small>{t("BOLETA / FACTURA · VISTA PREVIA")}</small></div></section>}
      <div className="org-form-grid">
        {fields.slice(0,2).map(f=>input(...f))}
        <div className="org-field"><OrgLabel id="business-ruc" label={t("RUC (11 dígitos)")} help="Ingresa los 11 dígitos del RUC registrado. El sistema valida el formato, no consulta ni certifica el registro de SUNAT."/><input id="business-ruc" value={draft.ruc} required maxLength={11} pattern="[0-9]{11}" inputMode="numeric" onChange={e=>patch('ruc',e.target.value.replace(/\D/g,''))} disabled={busy}/>{draft.ruc.length===11?<small className="org-valid"><Symbol name="check_circle"/> {t("Formato válido (11 dígitos)")}</small>:<small>{t("Debe contener 11 dígitos.")}</small>}</div>
        <div className="org-field"><OrgLabel id="business-tax-regime" label={t("Régimen tributario")} help={<>{t(regimes[draft.tax_regime]||'Selecciona el régimen registrado.')} {t("Este dato no calcula impuestos ni confirma requisitos tributarios.")}</>}/><select id="business-tax-regime" required value={draft.tax_regime} onChange={e=>patch('tax_regime',e.target.value)} disabled={busy}><option value="NRUS">{t("Nuevo RUS (NRUS)")}</option><option value="RER">{t("Régimen Especial (RER)")}</option><option value="RMT">{t("Régimen MYPE Tributario (RMT)")}</option><option value="GENERAL">{t("Régimen General")}</option></select></div>
        {fields.slice(2).map(f=>input(...f))}
        <div className="org-field org-full"><OrgLabel id="business-tax-address" label={t("Domicilio fiscal")} help="Dirección fiscal registrada del negocio; no tiene que ser la dirección de todas las sucursales."/><input id="business-tax-address" value={draft.tax_address||''} onChange={e=>patch('tax_address',e.target.value)} maxLength={500} disabled={busy}/></div>
      </div>
      <footer className="org-footer"><ArticoButton disabled={busy||processing||!dirty} onClick={()=>setDiscard(true)}>{t("Descartar cambios")}</ArticoButton><ArticoButton variant="primary" type="submit" disabled={busy||processing||!dirty}>{t(busy?'Guardando…':'Guardar configuración')}</ArticoButton></footer>
    </form>
    <ConfirmDialog open={discard} title={t("¿Descartar cambios?")} message={t("Se restaurarán los últimos datos guardados del negocio.")} confirmLabel={t("Descartar")} onCancel={()=>setDiscard(false)} onConfirm={reset}/>
  </div>;
}
const blankBranch=()=>({id:'',code:'',name:'',address:'',phone:'',status:'ACTIVA',ubigeo_code:'',establishment_code:'',tax_configuration:'GENERAL',district:null,province:null,department:null});
export function BranchesPage({onChanged}:{onChanged:()=>void}){
  const [rows,setRows]=useState<Branch[]>([]);const [geo,setGeo]=useState<Geo>({departments:[],provinces:[],districts:[]});
  const [loading,setLoading]=useState(true);const [query,setQuery]=useState('');const [status,setStatus]=useState('');
  const [draft,setDraft]=useState<Branch|null>(null);const [dep,setDep]=useState('');const [province,setProvince]=useState('');
  const [confirm,setConfirm]=useState<Branch|null>(null);const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [modalError,setModalError]=useState('');const [notice,setNotice]=useState('');
  const dialogRef=useRef<HTMLDialogElement>(null);const [reload,setReload]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);setError('');Promise.all([readApi<Branch[]>('/api/admin/branches'),readApi<Geo>('/api/admin/geography')]).then(([r,g])=>{if(active){setRows(r);setGeo(g)}}).catch(e=>{if(active)setError(message(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[reload]);
  useEffect(()=>{const d=dialogRef.current;if(draft&&!d?.open)d?.showModal();else if(!draft&&d?.open)d.close()},[Boolean(draft)]);
  const open=(branch:Branch|null)=>{setModalError('');setNotice('');setError('');const form=branch||blankBranch();setDraft({...form});setDep(form.ubigeo_code?.slice(0,2)||'');setProvince(form.ubigeo_code?.slice(0,4)||'')};
  const patch=(key:keyof Branch,value:string)=>setDraft(d=>d?{...d,[key]:value}:d);
  const upsert=(result:Branch)=>{setRows(old=>[...old.filter(r=>r.id!==result.id),result].sort((a,b)=>a.code.localeCompare(b.code)));onChanged()};
  async function save(e:FormEvent){
    e.preventDefault();if(!draft||busy)return;setBusy(true);setModalError('');
    const {id,code,name,address,phone,ubigeo_code,establishment_code,tax_configuration}=draft;
    try{const result=await writeApi<Branch>('/api/admin/branches'+(id?'/'+id:''),id?'PUT':'POST',{code,name,address,phone,ubigeo_code,establishment_code,tax_configuration});upsert(result);setDraft(null);setNotice(id?'Sucursal actualizada correctamente.':'Sucursal registrada correctamente.')}
    catch(e){setModalError(message(e))}finally{setBusy(false)}
  }
  async function changeState(branch:Branch){
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{const next=branch.status==='ACTIVA'?'INACTIVA':'ACTIVA';const result=await writeApi<Branch>('/api/admin/branches/'+branch.id+'/status','PATCH',{status:next});upsert(result);setNotice(next==='ACTIVA'?'Sucursal activada.':'Sucursal desactivada.');setConfirm(null)}
    catch(e){setError(message(e));setConfirm(null)}finally{setBusy(false)}
  }
  const filtered=rows.filter(r=>(!status||r.status===status)&&[r.name,r.code,r.address,r.district,r.ubigeo_code].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase())));
  const fields:[keyof Branch,string,number,boolean][]=[['code','Código',30,true],['establishment_code','Código de establecimiento',4,false],['name','Nombre de sucursal',120,true],['address','Dirección',500,true],['phone','Teléfono',15,false]];
  return <>
    <Title title={t("Sucursales")} text={t("Administra establecimientos, ubigeo y estado operativo.")} action={<ArticoButton variant="primary" icon="add_business" disabled={loading||busy} onClick={()=>open(null)}>{t("Nueva sucursal")}</ArticoButton>}/>
    {notice&&<div className="notice" role="status"><Symbol name="check_circle"/>{t(notice)}</div>}{error&&<div className="alert" role="alert">{t(error)}{!rows.length&&<ArticoButton compact onClick={()=>setReload(x=>x+1)}>{t("Reintentar")}</ArticoButton>}</div>}
    <ResponsiveFilters className="artico-filters org-branch-filters" active={!!(query||status)}><SearchField label="Buscar" placeholder="Código, nombre o ubigeo" value={query} onChange={setQuery}/><StatusFilter value={status} onChange={setStatus} options={[['','Todos'],['ACTIVA','Activo'],['INACTIVA','Inactivo']]}/><span className="org-count">{filtered.length} {t("sucursales")}</span></ResponsiveFilters>
    {loading?<div className="loading-state">{t("Consultando sucursales…")}</div>:<GridTable rows={filtered} cols={[
      {key:'code',label:'Código',render:r=><span className="code-text">{String(r.code)}</span>},
      {key:'name',label:'Nombre y ubigeo',render:r=><div className="org-branch-identity"><strong>{String(r.name)}</strong><small>{[r.department,r.province,r.district].filter(Boolean).join(' / ')||t('Sin ubigeo')}{r.ubigeo_code?' ('+String(r.ubigeo_code)+')':''}</small><small>{String(r.address)}</small></div>},
      {key:'establishment_code',label:'Estab. SUNAT'},
      {key:'status',label:'Estado',render:r=><StatusSwitch value={String(r.status)} label={'Estado de '+String(r.name)} disabled={busy} onToggle={()=>{const b=r as Branch;if(b.status==='ACTIVA')setConfirm(b);else void changeState(b)}}/>},
      {key:'actions',label:'Acciones',render:r=><div className="org-row-actions"><ArticoButton compact icon="edit" onClick={()=>open(r as Branch)}>{t("Editar")}</ArticoButton><ArticoButton compact icon={r.status==='ACTIVA'?'archive':'restore_from_trash'} variant={r.status==='ACTIVA'?'danger':'secondary'} disabled={busy} onClick={()=>{const b=r as Branch;if(b.status==='ACTIVA')setConfirm(b);else void changeState(b)}}>{t(r.status==='ACTIVA'?'Desactivar':'Reactivar')}</ArticoButton></div>}
    ]}/>}
    <dialog ref={dialogRef} className="org-dialog" aria-labelledby="branch-title" onCancel={e=>{e.preventDefault();if(!busy)setDraft(null)}}>
    {draft&&<><header className="org-dialog-header"><div><h2 id="branch-title">{t(draft.id?'Editar sucursal':'Nueva sucursal')}</h2><p>{t("Configura el establecimiento, ubigeo y datos operativos.")}</p></div><button type="button" className="artico-icon-button" aria-label={t("Cerrar diálogo")} disabled={busy} onClick={()=>setDraft(null)}><Symbol name="close"/></button></header>
      <form onSubmit={save} className="org-dialog-body">
        {modalError&&<div className="alert" role="alert">{t(modalError)}</div>}
        <div className="org-form-grid">
          {fields.map(([k,l,max,required],i)=><div key={k} className={'org-field '+(i>=2?'org-full':'')}><OrgLabel id={'branch-'+k} label={l} help={branchHelp[k]}/><input id={'branch-'+k} value={draft[k]||''} onChange={e=>patch(k,e.target.value)} required={required} maxLength={max} pattern={k==='establishment_code'?'[0-9]{4}':undefined} disabled={busy}/></div>)}
          <fieldset className="org-geo org-full"><legend><span className="artico-field-label org-geo-title">{t("Ubigeo (departamento, provincia y distrito)")}<FieldHelp title={t("Ubigeo")}>{t("Código geográfico de seis dígitos. Elige departamento, provincia y distrito de la ubicación de la sucursal; el sistema selecciona el código correspondiente.")}</FieldHelp></span></legend><div className="org-geo-grid">
            <select aria-label={t("Departamento")} value={dep} onChange={e=>{setDep(e.target.value);setProvince('');patch('ubigeo_code','')}} disabled={busy}><option value="">{t("Departamento")}</option>{geo.departments.map(d=><option key={d.code} value={d.code}>{d.name}</option>)}</select>
            <select aria-label={t("Provincia")} value={province} onChange={e=>{setProvince(e.target.value);patch('ubigeo_code','')}} disabled={!dep||busy}><option value="">{t("Provincia")}</option>{geo.provinces.filter(p=>p.department_code===dep).map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select>
            <select aria-label={t("Distrito")} value={draft.ubigeo_code||''} onChange={e=>patch('ubigeo_code',e.target.value)} disabled={!province||busy}><option value="">{t("Distrito")}</option>{geo.districts.filter(d=>d.province_code===province).map(d=><option key={d.code} value={d.code}>{d.name}</option>)}</select>
          </div><small>{t("Opcional. Se muestran solo las localidades registradas en la base.")}</small></fieldset>
          <div className="org-field org-full"><OrgLabel id="branch-tax-config" label={t("Configuración tributaria")} help="General es la configuración habitual. Amazonía (condicional) registra una configuración especial sujeta a las reglas aplicables; no activa una exoneración por sí sola."/><select id="branch-tax-config" value={draft.tax_configuration} onChange={e=>patch('tax_configuration',e.target.value)} disabled={busy}><option value="GENERAL">{t("General")}</option><option value="AMAZONIA_CONDICIONAL">{t("Amazonía (condicional)")}</option></select><small>{t("La selección no concede una exoneración automáticamente.")}</small></div>
        </div>
        <footer className="org-footer"><ArticoButton onClick={()=>setDraft(null)} disabled={busy}>{t("Cancelar")}</ArticoButton><ArticoButton type="submit" variant="primary" disabled={busy}>{t(busy?'Guardando…':draft.id?'Guardar cambios':'Crear sucursal')}</ArticoButton></footer>
      </form></>}
    </dialog>
    <ConfirmDialog open={!!confirm} title={t("¿Desactivar sucursal?")} message={confirm?'La sucursal «'+confirm.name+'» quedará inactiva. Se conservará su historial.':''} confirmLabel={t("Desactivar")} variant="danger" loading={busy} onCancel={()=>setConfirm(null)} onConfirm={()=>{if(confirm)void changeState(confirm)}}/>
  </>;
}
