import {Feedback} from '../ui/Feedback';
import {apiFetch, useWriteSuspended} from '../../network/browserConnection';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {authHeader,notifySessionExpired} from '../../auth/session';
import {formatCount,t,useLocale} from '../../i18n';
import {FormField} from '../ui/FormComponents';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {OperationDialog} from '../ui/OperationDialog';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {ArticoButton,StatusBadge} from './Controls';
import {Title} from './Management';
import './role-access.css';

type Profile={id:string;name:string;description:string|null;status:string;userCount:number;grants:string[];editableGrants:string[];editableProfile:boolean;revision:string};
type View={writable:boolean;roles:Profile[];permissions:{name:string;description:string|null}[]};
type Draft={description:string;grants:string[]};
const api='/api/admin/role-access';
const copy = {
 es: {
  title:'Roles y permisos', intro:'Configura la descripción y las autorizaciones de los perfiles del minimarket.',
  scope:'Las autorizaciones se aplican al perfil en todas las sucursales de este negocio. No otorgan acceso fuera de las operaciones de su rol.',
  readonly:'Esta instalación comparte los roles entre negocios. La edición está bloqueada para no afectar a otra empresa.',
  literal:'El nombre y el estado del perfil no se cambian en este módulo.',
  section:'Autorizaciones del perfil', description:'Descripción del perfil', permissions:'Permisos del perfil', assigned:'Asignado',
  absent:'No asignado', locked:'Protegido', unavailable:'No disponible', readOnlyShort:'Solo lectura',
  grantPending:'Se asignará al guardar', revokePending:'Se retirará al guardar', pending:'Hay cambios sin guardar. Revisa y confirma para aplicarlos.',
  legend:'Los permisos protegidos se conservan. No se pueden activar permisos que no están disponibles para el perfil.',
  noSave:'Edita una autorización o la descripción para revisar y guardar los cambios.',
  review:'Revisar cambios', confirm:'Guardar permisos',
  summary:'El cambio se aplica a todas las cuentas del perfil. Si cambian sus permisos, es posible que deban volver a iniciar sesión.', yes:'Nuevos permisos', no:'Permisos retirados',
  editDescription:'También se guardará la descripción del perfil.', noGrants:'No cambia ningún permiso.',
  none:'No se encontraron perfiles.', saved:'Perfil actualizado.', load:'Consultando perfiles…', bad:'No se pudo completar la operación de perfiles.',
  reload:'Consultar otra vez', reloadConflict:'Recargar los datos guardados', roleGroup:'Perfiles disponibles',
  missing:'No se encontró el perfil solicitado.', invalid:'Revisa los datos del perfil.',
  invalidDescription:'Ingresa una descripción de hasta 500 caracteres.', forbidden:'No tienes autorización para administrar perfiles.',
  conflict:'Otro proceso modificó este perfil. Recarga la versión guardada antes de intentarlo otra vez.',
  protected:'No se puede cambiar un permiso protegido o no aplicable al rol.',
  readRequired:'Conserva el permiso de consulta para mantener el permiso de modificación.',
  openShift:'Cierra los turnos de los cajeros de este perfil antes de retirar permisos de venta o caja.',
  postgres:'La administración de perfiles requiere PostgreSQL.',
 } as const,
 en: {
  title:'Roles & permissions', intro:'Configure profile descriptions and permissions for the minimarket.',
  scope:'Permissions apply to the profile in every branch of this business. They do not grant access outside the role’s duties.',
  readonly:'This installation shares roles across businesses. Editing is disabled to avoid affecting another business.',
  literal:'The profile name and status cannot be changed here.',
  section:'Profile authorizations', description:'Profile description', permissions:'Profile permissions', assigned:'Assigned',
  absent:'Not assigned', locked:'Protected', unavailable:'Not available', readOnlyShort:'Read only',
  grantPending:'Will be assigned on save', revokePending:'Will be removed on save', pending:'There are unsaved changes. Review and confirm to apply them.',
  legend:'Protected permissions are kept. Permissions that are unavailable for this profile cannot be enabled.',
  noSave:'Change a permission or the description to review and save changes.',
  review:'Review changes', confirm:'Save permissions',
  summary:'The change applies to all accounts with this profile. Users may need to sign in again if permissions change.', yes:'Permissions to grant', no:'Permissions to remove',
  editDescription:'The profile description will also be saved.', noGrants:'No permissions will change.',
  none:'No profiles found.', saved:'Profile updated.', load:'Loading profiles…', bad:'Could not complete the profile operation.',
  reload:'Check again', reloadConflict:'Reload saved data', roleGroup:'Available profiles',
  missing:'The requested profile was not found.', invalid:'Review the profile details.',
  invalidDescription:'Enter up to 500 characters for the description.', forbidden:'You are not authorized to manage profiles.',
  conflict:'Another process changed this profile. Reload the saved version before trying again.',
  protected:'This permission is protected or does not apply to the role.',
  readRequired:'Keep read access if write access should remain enabled.',
  openShift:'Close cashiers’ shifts for this profile before removing sales or cash permissions.',
  postgres:'Profile management requires PostgreSQL.',
 } as const,
};
const errors = {
 ROLE_ACCESS_BAD_ID:'invalid', ROLE_ACCESS_BAD_FORM:'invalid', ROLE_ACCESS_BAD_DESCRIPTION:'invalidDescription',
 ROLE_ACCESS_FORBIDDEN:'forbidden', ROLE_ACCESS_NOT_FOUND:'missing', ROLE_ACCESS_STALE:'conflict',
 ROLE_ACCESS_PROTECTED_GRANT:'protected', ROLE_ACCESS_READ_REQUIRED:'readRequired', ROLE_ACCESS_OPEN_SHIFT:'openShift',
 ROLE_ACCESS_MULTIBUSINESS:'readonly', ROLE_ACCESS_LOCKED_PROFILE:'protected', ROLE_ACCESS_REQUIRES_POSTGRES:'postgres',
} as const;
type ErrorKind=keyof typeof errors;
const permissionLabels: Record<string,[string,string]> = {
 'catalog:read':['Consultar catálogo','View catalog'], 'catalog:write':['Administrar catálogo','Manage catalog'],
  'catalog:categories:write':['Gestionar categorías','Manage categories'],
 'organization:manage':['Administrar negocio y sucursales','Manage business and branches'], 'users:manage':['Administrar usuarios y accesos','Manage users and access'],
 'dashboard:view':['Consultar panel y reportes','View dashboard and reports'], 'inventory:read':['Consultar inventario y transferencias','View inventory and transfers'],
 'inventory:write':['Gestionar movimientos de inventario y transferencias','Manage inventory movements and transfers'], 'procurement:manage':['Gestionar proveedores y recepciones','Manage suppliers and receipts'],
 'sales:manage':['Gestionar clientes y ventas según el rol','Manage customers and sales within the role'],
 'cash:manage':['Abrir y cerrar turnos de caja','Open and close cash shifts'],
};
const permissionSections=[
 {label:['Catálogo y existencias','Catalog and stock'],keys:['catalog:read','catalog:write','catalog:categories:write','inventory:read','inventory:write']},
 {label:['Abastecimiento, ventas y caja','Procurement, sales and cash'],keys:['procurement:manage','sales:manage','cash:manage']},
 {label:['Administración y reportes','Administration and reports'],keys:['organization:manage','users:manage','dashboard:view']},
] as const;
function permissionGroups(permissions:View['permissions'],locale:'es'|'en'){
 const index=locale==='es'?0:1;
 const byName=new Map(permissions.map(permission=>[permission.name,permission]));
 const groups:{title:string;permissions:View['permissions']}[]=permissionSections.map(section=>({
  title:section.label[index],permissions:section.keys.flatMap(key=>{const item=byName.get(key);byName.delete(key);return item?[item]:[];}),
 }));
 if(byName.size)groups.push({title:index===0?'Otros permisos':'Other permissions',permissions:[...byName.values()]});
 return groups.filter(group=>group.permissions.length);
}

class RequestError extends Error {
 constructor(readonly code:string,readonly status:number){super(code);}
}
async function request<T>(url:string,init?:RequestInit){
 const res=await apiFetch(url,{...init,cache:'no-store',headers:{...authHeader(),...(init?.body?{'Content-Type':'application/json'}:{})}});
 if(res.status===401)notifySessionExpired();
 const body=await res.json().catch(()=>null);
 if(!res.ok||!body)throw new RequestError(typeof body?.error==='string'?body.error:'',res.status);
 return body as T;
}
function errorCode(error:unknown){return error instanceof RequestError ? Object.hasOwn(errors,error.code)?error.code:error.status===403?'ROLE_ACCESS_FORBIDDEN':'' : '';}
const draftFor=(p:Profile):Draft=>({description:p.description??'',grants:[...p.grants]});
const changed=(next:Draft,current:Profile)=>next.description.trim()!==(current.description??'').trim()||[...next.grants].sort().join('\u0000')!==current.grants.join('\u0000');


export function RoleAccessPage(){
 const suspended=useWriteSuspended(api);
 const locale=useLocale(), l=copy[locale];
 const [view,setView]=useState<View|null>(null),[selected,setSelected]=useState(''),[draft,setDraft]=useState<Draft|null>(null);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState(false);
 const [reload,setReload]=useState(0),[nextProfile,setNextProfile]=useState<string|null>(null),[confirm,setConfirm]=useState(false);
 const banner=useRef<HTMLDivElement>(null), heading=useRef<HTMLHeadingElement>(null), submitting=useRef(false);
 const chosen=useRef('');
 const profile=view?.roles.find(p=>p.id===selected);
 const dirty=!!profile&&!!draft&&changed(draft,profile);
 const canEdit=!!view?.writable&&!!profile&&profile.editableProfile;
 useBeforeUnload(dirty&&!saving,()=>{if(profile)setDraft(draftFor(profile));});
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setError(null);
  request<View>(api,{signal:controller.signal}).then(data=>{
   if(controller.signal.aborted)return;
   const p=data.roles.find(x=>x.id===chosen.current)??data.roles[0];
   setView(data);setSelected(p?.id??'');setDraft(p?draftFor(p):null);
  }).catch(reason=>{if(!controller.signal.aborted){setView(null);setError(errorCode(reason));}})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[reload]);
 const label=(key:string)=>permissionLabels[key]?.[locale==='es'?0:1]??key;
 const displayFailure=error===null?'':Object.hasOwn(errors,error)?l[errors[error as ErrorKind]]:l.bad;
 const select=(id:string)=>{
  const p=view?.roles.find(x=>x.id===id);if(!p)return;
  chosen.current=id;setSelected(id);setDraft(draftFor(p));setError(null);setNotice(false);
  requestAnimationFrame(()=>heading.current?.focus());
 };
 function revise(e:FormEvent){e.preventDefault();if(dirty&&canEdit&&!saving&&!suspended)setConfirm(true);}
 async function save(){
  if(!profile||!draft||!canEdit||suspended||submitting.current)return;
  submitting.current=true;setSaving(true);setError(null);setNotice(false);
  try{
   const p=await request<Profile>(api+'/'+profile.id,{method:'PUT',body:JSON.stringify({...draft,revision:profile.revision})});
   setView(data=>data?{...data,roles:data.roles.map(x=>x.id===p.id?p:x)}:data);
   setDraft(draftFor(p));setNotice(true);
  }catch(reason){setError(errorCode(reason));requestAnimationFrame(()=>banner.current?.focus());}
  finally{submitting.current=false;setSaving(false);setConfirm(false);}
 }
 const grants=new Set(draft?.grants??[]);
 const savedGrants=new Set(profile?.grants??[]);
 const added=draft?.grants.filter(key=>!profile?.grants.includes(key))??[], revoked=profile?.grants.filter(key=>!grants.has(key))??[];
 return <>
  <Title title={l.title} text={l.intro}/>
  <p>{l.scope}</p>
  {loading?<p role="status">{l.load}</p>:null}
  {error!==null&&<Feedback tone="error" title="Revisa los permisos" detail={displayFailure} tabIndex={-1} ref={banner}/>}
  {!loading&&!view?<ArticoButton onClick={()=>setReload(i=>i+1)}>{l.reload}</ArticoButton>:null}
  {view&&!view.writable&&<Feedback tone="info" announce={false} title="Consulta de solo lectura" detail={l.readonly}/>}
  {notice&&<Feedback tone="success" title="Permisos actualizados" detail={l.saved}/>}
  {view&&!view.roles.length&&<p role="status">{l.none}</p>}
  {view&&profile&&draft&&<div className="artico-roles role-access-workspace">
   <div role="group" aria-label={l.roleGroup}>
    {view.roles.map(role=><button key={role.id} type="button" className={'artico-role-card'+(selected===role.id?' selected':'')}
       aria-pressed={selected===role.id} aria-controls="role-permissions" disabled={saving||loading} onClick={()=>{if(selected!==role.id){if(dirty)setNextProfile(role.id);else select(role.id);}}}>
      <div><strong>{t(role.name)}</strong><small>{formatCount(role.userCount,'{count} usuario','{count} usuarios')} · {formatCount(role.grants.length,'{count} permiso','{count} permisos')}</small></div>
      <StatusBadge value={role.status}/>
     </button>)}
   </div>
   <form className="artico-panel standard-form-surface role-access-form" id="role-permissions" onSubmit={revise} aria-busy={saving||loading}>
    <div><h2 tabIndex={-1} ref={heading}>{l.section}: {t(profile.name)}</h2><p>{l.literal}</p></div>
    <FormField id="role-profile-description" label={l.description}><input value={draft.description} maxLength={500} readOnly={!canEdit} disabled={saving||loading} onChange={e=>setDraft({...draft,description:e.target.value})}/></FormField>
    <fieldset className="role-access-permissions" aria-describedby="role-access-legend">
     <legend>{l.permissions}</legend>
     <p id="role-access-legend" className="role-access-legend">{l.legend}</p>
     {permissionGroups(view.permissions,locale).map(group=><section className="role-access-permission-group" key={group.title} aria-label={group.title}>
      <h3>{group.title}</h3>
      <ul>
       {group.permissions.map(p=>{
        const eligible=profile.editableGrants.includes(p.name);
        const editable=canEdit&&eligible;
        const assigned=grants.has(p.name), saved=savedGrants.has(p.name);
        const id='role-grant-'+p.name;
        const state=editable
          ? assigned===saved ? (assigned?l.assigned:l.absent) : (assigned?l.grantPending:l.revokePending)
          : eligible||!profile.editableProfile ? l.readOnlyShort : assigned?l.locked:l.unavailable;
        const tone=editable&&assigned!==saved?'pending':editable&&assigned?'assigned':!editable&&assigned?'locked':'neutral';
        return <li className="role-access-permission" key={p.name}>
         <div className="role-access-permission-name">
          {editable?<label className="role-access-permission-control" htmlFor={id}>
           <input id={id} type="checkbox" aria-describedby={id+'-state'} checked={assigned} disabled={saving||loading||suspended}
            onChange={e=>setDraft({...draft,grants:e.target.checked?[...draft.grants,p.name]:draft.grants.filter(x=>x!==p.name)})}/>
           <span><strong>{label(p.name)}</strong><code aria-hidden="true">{p.name}</code></span>
          </label>:<div><strong>{label(p.name)}</strong><code>{p.name}</code></div>}
         </div>
         <span className={'role-access-state '+tone} id={id+'-state'}>
          {state}{!editable&&<small>{assigned?l.assigned:l.absent}</small>}
         </span>
        </li>;
       })}
      </ul>
     </section>)}
    </fieldset>
    {canEdit&&<p className={'role-access-save-hint'+(dirty?' dirty':'')} role="status">{dirty?l.pending:l.noSave}</p>}
    {canEdit&&<div className="standard-form-actions">
      {error==='ROLE_ACCESS_STALE'&&<ArticoButton disabled={saving||loading} onClick={()=>{setNotice(false);setReload(i=>i+1);}}>{l.reloadConflict}</ArticoButton>}
      <ArticoButton variant="primary" type="submit" disabled={!dirty||saving||loading||suspended||error==='ROLE_ACCESS_STALE'}>{l.review}</ArticoButton>
     </div>}
   </form>
  </div>}
  <ConfirmDialog open={confirm} title={l.review} message={<>
    <p>{l.summary}</p>
    {added.length>0&&<p>{l.yes}: {added.map(label).join(', ')}.</p>}
    {revoked.length>0&&<p>{l.no}: {revoked.map(label).join(', ')}.</p>}
    {!added.length&&!revoked.length&&<p>{l.noGrants}</p>}
    {draft&&profile&&draft.description.trim()!==(profile.description??'').trim()&&<p>{l.editDescription}</p>}
   </>} confirmLabel={l.confirm} loading={saving} confirmDisabled={suspended} onCancel={()=>setConfirm(false)} onConfirm={()=>void save()}/>
  <OperationDialog open={nextProfile!==null} operation="discard" onCancel={()=>setNextProfile(null)} onConfirm={()=>{if(nextProfile)select(nextProfile);setNextProfile(null);}}/>
 </>;
}
