import {Feedback} from '../ui/Feedback';
import {apiFetch} from '../../network/browserConnection';
import {isValidPhone,PHONE_FORMAT_MESSAGE} from './contactValidation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { authHeader, notifySessionExpired, type SessionUser } from '../../auth/session';
import { t } from '../../i18n';
import { OperationDialog } from '../ui/OperationDialog';
import { ArticoButton, StatusSwitch, SearchField, StatusFilter, ResponsiveFilters } from './Controls';
import { GridTable, readApi, Title } from './Management';
import { Symbol, roleLabel } from './ArticoShell';
import './users.css';
import {FormPage,FormField,FormActions} from '../ui/FormComponents';
import {crudRoute,createPath} from '../ui/formPolicy';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {useFieldValidation} from './useFieldValidation';

type UserRow = Record<string, unknown> & {
  id: string;
  username: string;
  name: string;
  lastName: string;
  phone: string | null;
  status: 'ACTIVO' | 'INACTIVO';
  branchId: string;
  branch: string;
  roleId: string;
  role: string;
  createdBy: string;
};
type Option = { id: string; name: string };
type Options = { branches: Option[]; roles: Option[] };
type Draft = {
  id?: string;
  username: string;
  name: string;
  lastName: string;
  phone: string;
  branchId: string;
  roleId: string;
  password: string;
  confirmPassword: string;
};
type Filters = { q: string; branchId: string; role: string; status: string };
type FieldErrors = Partial<Record<keyof Draft, string>>;
const emptyDraft = (): Draft => ({
  username: '', name: '', lastName: '', phone: '', branchId: '', roleId: '', password: '', confirmPassword: '',
});
const value = (row: Record<string, unknown>, ...keys: string[]) => {
  for (const key of keys) if (row[key] != null) return String(row[key]);
  return '';
};

async function writeApi<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await apiFetch(url, {
    method,
    headers: { ...authHeader(), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 401) notifySessionExpired();
  const result = await response.json() as { error?: string } & T;
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result as T;
}

function normalizeUser(row: Record<string, unknown>): UserRow {
  const branch = row.branch;
  const role = row.role;
  return {
    id: value(row, 'id'),
    username: value(row, 'username'),
    name: value(row, 'name'),
    lastName: value(row, 'lastName'),
    phone: row.phone == null ? null : String(row.phone),
    status: value(row, 'status') === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO',
    branchId: value(row, 'branchId'),
    branch: typeof branch === 'object' && branch !== null ? value(branch as Record<string, unknown>, 'name') : String(branch || ''),
    roleId: value(row, 'roleId'),
    role: typeof role === 'object' && role !== null ? value(role as Record<string, unknown>, 'name') : String(role || ''),
    createdBy: value(row, 'createdBy'),
  };
}

function validate(draft: Draft, editing: boolean): FieldErrors {
  const errors: FieldErrors = {};
  const username = draft.username.trim().toLowerCase();
  const name = draft.name.trim();
  const lastName = draft.lastName.trim();
  const phone = draft.phone.trim();
  if (!editing && !/^[a-z0-9._-]{3,30}$/.test(username)) errors.username = 'Usa de 3 a 30 letras, números, puntos, guiones o guiones bajos.';
  if (!name) errors.name = 'Completa los nombres.'; else if(name.length > 60) errors.name='Ingresa de 1 a 60 caracteres.';
  if (!lastName) errors.lastName = 'Completa los apellidos.'; else if(lastName.length > 100) errors.lastName='Ingresa de 1 a 100 caracteres.';
  if (!isValidPhone(phone)) errors.phone = PHONE_FORMAT_MESSAGE;
  if (!draft.branchId) errors.branchId = 'Selecciona una sucursal activa.';
  if (!draft.roleId) errors.roleId = 'Selecciona un rol activo.';
  if ((!editing || draft.password) && draft.password.length < 8) errors.password = 'La contraseña debe tener al menos 8 caracteres.';
  if (!editing && !draft.confirmPassword) errors.confirmPassword='Confirma la contraseña.';
  else if (draft.password !== draft.confirmPassword) errors.confirmPassword = 'Escribe la misma contraseña en ambos campos.';
  if (!draft.password && draft.confirmPassword) errors.confirmPassword = 'Deja este campo vacío si no vas a cambiar la contraseña.';
  return errors;
}

const fieldIds: Record<keyof Draft,string>={id:'user-username',username:'user-username',name:'user-name',lastName:'user-lastname',phone:'user-phone',branchId:'user-branch',roleId:'user-role',password:'user-password',confirmPassword:'user-confirm-password'};
export function Users({ currentUser, branchId, onBranchChange,path,navigate }: { currentUser: SessionUser; branchId:string; onBranchChange:(id:string)=>void;path:string;navigate:(target:string,replace?:boolean)=>void }) {
  const formScreen=path!=='/usuarios';
  const [readyPath,setReadyPath]=useState('');
  const [formLoadError,setFormLoadError]=useState('');
  const [formRetry,setFormRetry]=useState(0);
  const [duplicateUsername,setDuplicateUsername]=useState('');
  const [rows, setRows] = useState<UserRow[]>([]);
  const [options, setOptions] = useState<Options>({ branches: [], roles: [] });
  const [localFilters, setFilters] = useState<Filters>({ q: '', branchId: '', role: '', status: '' });
  const filters={...localFilters,branchId};
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<UserRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deleteProblem, setDeleteProblem] = useState('');
  const [discard, setDiscard] = useState(false);
  const initialDraft = useRef('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const dirty = Boolean(draft && JSON.stringify(draft) !== initialDraft.current);
  const editing = Boolean(draft?.id);
  useBeforeUnload(formScreen&&dirty&&!saving);

  const load = async (query = debouncedQuery, branchId = filters.branchId, role = filters.role, status = filters.status) => {
    setLoading(true);
    setProblem('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (branchId) params.set('branchId', branchId);
      if (role) params.set('role', role);
      if (status) params.set('status', status);
      const usersResult = await readApi<UserRow[] | { items: UserRow[] }>('/api/admin/users' + (params.size ? '?' + params.toString() : ''));
      const users = Array.isArray(usersResult) ? usersResult : usersResult.items;
      setRows(users.map(row => normalizeUser(row)));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'No se pudo consultar usuarios.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(filters.q), 300);
    return () => window.clearTimeout(timer);
  }, [filters.q]);
  useEffect(() => { if(!formScreen)void load(debouncedQuery, filters.branchId, filters.role, filters.status); }, [formScreen,debouncedQuery, filters.branchId, filters.role, filters.status]);
  useEffect(() => {
    let active = true;
    readApi<Options>('/api/admin/users/options')
      .then(result => { if (active) setOptions(result); })
      .catch(error => { if (active) setOptionsError(error instanceof Error ? error.message : 'No se pudieron consultar las opciones de usuarios.'); });
    return () => { active = false; };
  }, []);
  const currentErrors = useMemo(() => {
    if(!draft)return {};
    const errors=validate(draft,editing);
    if(duplicateUsername&&duplicateUsername===draft.username.trim().toLowerCase())errors.username='Ese usuario ya existe.';
    if(options.branches.length&&!options.branches.some(b=>b.id===draft.branchId))errors.branchId='Selecciona una sucursal activa.';
    if(options.roles.length&&!options.roles.some(r=>r.id===draft.roleId))errors.roleId='Selecciona un rol activo.';
    return errors;
  },[draft,editing,duplicateUsername,options]);
  const validation=useFieldValidation(currentErrors,key=>fieldIds[key as keyof Draft]);
  const fieldError=validation.visible;
  const update = (key: keyof Draft, next: string) => {
    if (!draft) return;
    if(key==='username')setDuplicateUsername('');
    const changed = { ...draft, [key]: next };
    setDraft(changed);
  };
  const initialize = (user?: UserRow) => {
    const next = user ? {
      ...emptyDraft(), id: user.id, username: user.username, name: user.name, lastName: user.lastName,
      phone: user.phone || '', branchId: user.branchId, roleId: user.roleId,
    } : emptyDraft();
    initialDraft.current = JSON.stringify(next);
    setDuplicateUsername('');
    setDraft(next);
    validation.reset();
    setProblem('');
    setNotice('');
  };
  const open=(user?:UserRow)=>navigate(createPath('/usuarios',user?.id));
  useEffect(()=>{
    const route=crudRoute('/usuarios',path);
    setReadyPath('');setFormLoadError('');setDiscard(false);
    if(route.kind==='list'){setDraft(null);return}
    let active=true;
    if(route.kind==='new'){initialize();setReadyPath(path)}
    else if(route.kind==='edit'){
      readApi<UserRow[]|{items:UserRow[]}>('/api/admin/users').then(result=>{
        if(!active)return;
        const user=(Array.isArray(result)?result:result.items).map(normalizeUser).find(row=>row.id===route.id);
        if(!user)throw new Error('No se encontró el usuario.');
        initialize(user);setReadyPath(path);
      }).catch(error=>{if(active)setFormLoadError(error instanceof Error?error.message:'No se pudo consultar usuarios.')});
    }
    return()=>{active=false};
  },[path,formRetry]);
  const leaveForm=()=>{setDraft(null);navigate('/usuarios',true)};
  const requestClose = () => {
    if (saving) return;
    if (dirty) setDiscard(true);
    else leaveForm();
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving || !validation.check() || optionsError || !options.branches.length || !options.roles.length) return;
    setSaving(true);
    setProblem('');
    setNotice('');
    try {
      const body = {
        ...(!editing ? { username: draft.username.trim().toLowerCase() } : {}),
        name: draft.name.trim(),
        lastName: draft.lastName.trim(),
        phone: draft.phone.trim() || null,
        branchId: draft.branchId,
        roleId: draft.roleId,
        ...(draft.password ? { password: draft.password, confirmPassword: draft.confirmPassword } : {}),
      };
      await writeApi<UserRow>('/api/admin/users' + (draft.id ? '/' + encodeURIComponent(draft.id) : ''), draft.id ? 'PUT' : 'POST', body);
      leaveForm();
      setNotice(draft.id ? 'Usuario actualizado correctamente.' : 'Usuario creado correctamente.');
    } catch (error) {
      const msg=error instanceof Error?error.message:'No se pudo guardar el usuario.';
      if(!editing&&msg==='Ese usuario ya existe.'){
        setDuplicateUsername(draft.username.trim().toLowerCase());validation.mark('username');
        requestAnimationFrame(()=>document.getElementById(fieldIds.username)?.focus());
      }else setProblem(msg);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(user: UserRow) {
    const next = user.status === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
    setSaving(true);
    setProblem('');
    setNotice('');
    try {
      await writeApi<UserRow>('/api/admin/users/' + encodeURIComponent(user.id) + '/status', 'PATCH', { status: next });
      setRows(current => current.map(row => row.id === user.id ? { ...row, status: next } : row));
      setNotice(next === 'ACTIVO' ? 'Usuario activado correctamente.' : 'Usuario desactivado; se conservará su historial.');
      setConfirm(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'No se pudo cambiar el estado del usuario.');
      setConfirm(null);
    } finally {
      setSaving(false);
    }
  }

  const requestDelete = (user: UserRow) => {
    setDeleteProblem(user.id === currentUser.id ? 'No puedes eliminar tu propia cuenta.' : user.status === 'ACTIVO' ? 'Desactiva el usuario antes de eliminarlo.' : '');
    setDeleteTarget(user);
  };
  const closeDelete = () => { setDeleteTarget(null); setDeleteProblem(''); };
  async function removeUser(user: UserRow) {
    if (saving || user.id === currentUser.id || user.status !== 'INACTIVO') return;
    setSaving(true);
    setProblem('');
    setNotice('');
    try {
      await writeApi<{ id: string }>('/api/admin/users/' + encodeURIComponent(user.id), 'DELETE');
      setRows(current => current.filter(row => row.id !== user.id));
      setNotice('Usuario eliminado correctamente.');
      closeDelete();
    } catch (error) {
      setDeleteProblem(error instanceof Error ? error.message : 'No se pudo eliminar el usuario.');
    } finally {
      setSaving(false);
    }
  }

  const ownAccountPrompt = confirm?.id === currentUser.id;

  const columns = [
    { key: 'username', label: 'Usuario', render: (row: Record<string,unknown>) => <span className="code-text">{String(row.username)}</span> },
    { key: 'name', label: 'Nombre', render: (row: Record<string, unknown>) => <strong>{String(row.name)} {String(row.lastName)}</strong> },
    { key: 'branch', label: 'Sucursal' },
    { key: 'role', label: 'Rol', render: (row: Record<string, unknown>) => t(roleLabel(String(row.role))) },
    { key: 'status', label: 'Estado', render: (row: Record<string, unknown>) => {
      const user = row as UserRow;
      return <StatusSwitch value={user.status} label={t('Estado de ' + user.username)} disabled={saving} onToggle={() => setConfirm(user)} />;
    } },
    { key: 'createdBy', label: 'Registrado por' },
    { key: 'actions', label: 'Acciones', render: (row: Record<string, unknown>) => {
      const user = row as UserRow;
      return <div className="users-row-actions">
        <ArticoButton compact icon="edit" onClick={() => open(user)}>{t('Editar')}</ArticoButton>
        <ArticoButton compact variant="danger" icon="delete" disabled={saving} onClick={() => requestDelete(user)}>{t('Eliminar')}</ArticoButton>
      </div>;
    } },
  ];

  return <section className="users-page">
    {!formScreen&&<>
    <Title title="Usuarios" text="Administra las cuentas, sucursales y roles del personal."
      action={<ArticoButton variant="primary" icon="person_add" disabled={loading || !options.branches.length || !options.roles.length} onClick={() => open()}>{t('Nuevo usuario')}</ArticoButton>} />
    {notice && <Feedback tone="success" title="Registro de usuarios actualizado" detail={notice}/>}
    {(problem || optionsError) && <div className="alert" role="alert">{t(problem || optionsError)}{problem && !rows.length && <ArticoButton compact onClick={() => void load()}>{t('Reintentar')}</ArticoButton>}</div>}
    <ResponsiveFilters className="artico-filters users-filters" active={Boolean(filters.q || filters.branchId || filters.role || filters.status)}>
      <SearchField label="Buscar" value={filters.q} onChange={q=>setFilters({...filters,q})} placeholder="Usuario o nombre"/>
      <label>{t('Sucursal')}<select value={filters.branchId} onChange={event => onBranchChange(event.target.value)}><option value="">{t('Todas')}</option>{options.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
      <label>{t('Rol')}<select value={filters.role} onChange={event => setFilters({ ...filters, role: event.target.value })}><option value="">{t('Todos')}</option>{options.roles.map(role => <option key={role.id} value={role.name}>{t(roleLabel(role.name))}</option>)}</select></label>
      <StatusFilter value={filters.status} onChange={status=>setFilters({...filters,status})} options={[["","Todos"],["ACTIVO","Activo"],["INACTIVO","Inactivo"]]}/>
    </ResponsiveFilters>
    {loading ? <div className="loading-state" role="status">{t('Consultando usuarios…')}</div> : <>
      <div className="users-desktop-table"><GridTable rows={rows} cols={columns} empty="No hay usuarios que coincidan con los filtros."/></div>
      <ul className="users-mobile-list" aria-label={t('Usuarios')}>
        {rows.map(user => <li key={user.id} className="users-mobile-card">
          <div className="users-mobile-head"><strong>{user.name} {user.lastName}</strong></div>
          <p className="users-mobile-username">@{user.username}</p><p>{user.branch} · {t(roleLabel(user.role))}</p>
          <small>{t('Registrado por')}: {user.createdBy || '—'}</small>
          <div className="users-mobile-actions"><StatusSwitch value={user.status} label={t('Estado de ' + user.username)} disabled={saving} onToggle={() => setConfirm(user)}/><ArticoButton compact icon="edit" onClick={() => open(user)}>{t('Editar')}</ArticoButton><ArticoButton compact variant="danger" icon="delete" disabled={saving} onClick={() => requestDelete(user)}>{t('Eliminar')}</ArticoButton></div>
        </li>)}
      </ul>
    </>}
    </>}
    {formScreen&&(readyPath===path&&draft?<FormPage title={editing?'Editar usuario':'Nuevo usuario'} description="Asigna una sucursal y un rol activo del negocio." back onBack={requestClose} busy={saving}>
      <form className="artico-panel standard-form-surface" onSubmit={save} noValidate>
        {(problem||optionsError)&&<Feedback tone="error" title="Revisa los datos del usuario" detail={problem||optionsError}/>}
        <div className="standard-form-grid">
          <FormField id={fieldIds.username} label="Usuario" required={!editing} error={fieldError("username")} full hint="Se normaliza a minúsculas y no puede modificarse después de crear la cuenta." help="3 a 30 caracteres: letras, números, punto, guion o guion bajo. Se guardará en minúsculas.">
            <input {...validation.bind("username")} value={draft.username} onChange={event=>update("username",event.target.value)} autoComplete="username" maxLength={30} disabled={editing||saving}/>
          </FormField>
          <FormField id={fieldIds.name} label="Nombres" required={true} error={fieldError("name")} >
            <input {...validation.bind("name")} value={draft.name} onChange={event=>update("name",event.target.value)} autoComplete="given-name" maxLength={60} disabled={saving}/>
          </FormField>
          <FormField id={fieldIds.lastName} label="Apellidos" required={true} error={fieldError("lastName")} >
            <input {...validation.bind("lastName")} value={draft.lastName} onChange={event=>update("lastName",event.target.value)} autoComplete="family-name" maxLength={100} disabled={saving}/>
          </FormField>
          <FormField id={fieldIds.phone} label="Teléfono (opcional)" required={false} error={fieldError("phone")} >
            <input {...validation.bind("phone")} value={draft.phone} onChange={event=>update("phone",event.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="987654321" maxLength={15} disabled={saving}/>
          </FormField>
          <FormField id={fieldIds.branchId} label="Sucursal" required={true} error={fieldError("branchId")} >
            <select {...validation.bind("branchId")} value={draft.branchId} onChange={event=>update("branchId",event.target.value)} disabled={saving}><option value="">{t("Selecciona una sucursal")}</option>{options.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
          </FormField>
          <FormField id={fieldIds.roleId} label="Rol" required={true} error={fieldError("roleId")} >
            <select {...validation.bind("roleId")} value={draft.roleId} onChange={event=>update("roleId",event.target.value)} disabled={saving}><option value="">{t("Selecciona un rol")}</option>{options.roles.map(r=><option key={r.id} value={r.id}>{t(roleLabel(r.name))}</option>)}</select>
          </FormField>
          <FormField id={fieldIds.password} label={editing?'Restablecer contraseña':'Contraseña temporal'} required={!editing} error={fieldError("password")} hint={editing?'Déjala vacía para conservar la contraseña actual.':'Debe tener al menos 8 caracteres.'}>
            <input {...validation.bind("password")} value={draft.password} onChange={event=>update("password",event.target.value)} type="password" autoComplete="new-password" disabled={saving}/>
          </FormField>
          <FormField id={fieldIds.confirmPassword} label="Confirmar contraseña" required={!editing||Boolean(draft.password)} error={fieldError("confirmPassword")} >
            <input {...validation.bind("confirmPassword")} value={draft.confirmPassword} onChange={event=>update("confirmPassword",event.target.value)} type="password" autoComplete="new-password" disabled={saving}/>
          </FormField>
        </div>
        <FormActions onCancel={requestClose} busy={saving} submitDisabled={Boolean(optionsError)||!options.branches.length||!options.roles.length} submitLabel={editing?'Guardar cambios':'Crear usuario'}/>
      </form>
    </FormPage>:<FormPage title={crudRoute('/usuarios',path).kind==='edit'?'Editar usuario':'Nuevo usuario'} back onBack={leaveForm}>
      {formLoadError?<div className="alert" role="alert">{t(formLoadError)}<ArticoButton onClick={()=>setFormRetry(v=>v+1)}>{t('Reintentar')}</ArticoButton></div>:<div className="loading-state" role="status">{t('Consultando usuarios…')}</div>}
    </FormPage>)}
    <OperationDialog operation={ownAccountPrompt ? "blocked" : confirm?.status === "ACTIVO" ? "deactivate" : "activate"} open={Boolean(confirm)} entity="usuario" title={ownAccountPrompt?t('Cuenta protegida'):undefined}
      message={ownAccountPrompt ? t('No puedes desactivar tu propia cuenta. El negocio debe mantener al menos un administrador activo.') : confirm ? <>{t('La cuenta de')} «{confirm.username}» {t(confirm.status === 'ACTIVO' ? 'quedará inactiva y se conservará su historial.' : 'podrá volver a iniciar sesión.')}</> : ''}
      loading={saving}
      onCancel={() => setConfirm(null)} onConfirm={() => { if (ownAccountPrompt) setConfirm(null); else if (confirm && confirm.id !== currentUser.id) void changeStatus(confirm); }} />
    <OperationDialog operation={deleteProblem ? "blocked" : "delete"} open={Boolean(deleteTarget)} entity="usuario" title={deleteProblem?t('No se puede eliminar el usuario'):undefined}
      message={deleteProblem ? t(deleteProblem) : deleteTarget ? <>{t('Se eliminará permanentemente la cuenta de')} «{deleteTarget.username}». {t('Esta acción no se puede deshacer.')}</> : ''}
      loading={saving}
      onCancel={closeDelete} onConfirm={() => { if (deleteProblem) closeDelete(); else if (deleteTarget) void removeUser(deleteTarget); }} />
    <OperationDialog operation="discard" open={discard} onCancel={() => setDiscard(false)} onConfirm={() => { setDiscard(false); leaveForm(); }} />
  </section>;
}
