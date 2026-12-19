import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { authHeader, notifySessionExpired, type SessionUser } from '../../auth/session';
import { t } from '../../i18n';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ArticoButton, FieldHelp, StatusSwitch, SearchField, StatusFilter, ResponsiveFilters } from './Controls';
import { GridTable, readApi, Title } from './Management';
import { Symbol, roleLabel } from './ArticoShell';
import './users.css';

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
  const response = await fetch(url, {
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
  if (!name || name.length > 60) errors.name = 'Ingresa de 1 a 60 caracteres.';
  if (!lastName || lastName.length > 100) errors.lastName = 'Ingresa de 1 a 100 caracteres.';
  if (phone && !/^[+0-9 ()-]{6,15}$/.test(phone)) errors.phone = 'Usa de 6 a 15 caracteres: números, +, espacios, paréntesis o guiones.';
  if (!draft.branchId) errors.branchId = 'Selecciona una sucursal activa.';
  if (!draft.roleId) errors.roleId = 'Selecciona un rol activo.';
  if ((!editing || draft.password) && draft.password.length < 8) errors.password = 'La contraseña debe tener al menos 8 caracteres.';
  if (draft.password !== draft.confirmPassword) errors.confirmPassword = 'Escribe la misma contraseña en ambos campos.';
  if (!draft.password && draft.confirmPassword) errors.confirmPassword = 'Deja este campo vacío si no vas a cambiar la contraseña.';
  return errors;
}

function Label({ id, text, required, help }: { id: string; text: string; required?: boolean; help?: string }) {
  return <span className="artico-field-label">
    <label htmlFor={id}>{t(text)}{required && <span aria-hidden="true"> *</span>}</label>
    {help && <FieldHelp title={text}>{help}</FieldHelp>}
  </span>;
}

export function Users({ currentUser, branchId, onBranchChange }: { currentUser: SessionUser; branchId:string; onBranchChange:(id:string)=>void }) {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [options, setOptions] = useState<Options>({ branches: [], roles: [] });
  const [localFilters, setFilters] = useState<Filters>({ q: '', branchId: '', role: '', status: '' });
  const filters={...localFilters,branchId};
  const [draft, setDraft] = useState<Draft | null>(null);
  const [touched, setTouched] = useState<Set<keyof Draft>>(() => new Set());
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<UserRow | null>(null);
  const [discard, setDiscard] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialDraft = useRef('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const dirty = Boolean(draft && JSON.stringify(draft) !== initialDraft.current);
  const editing = Boolean(draft?.id);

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
  useEffect(() => { void load(debouncedQuery, filters.branchId, filters.role, filters.status); }, [debouncedQuery, filters.branchId, filters.role, filters.status]);
  useEffect(() => {
    let active = true;
    readApi<Options>('/api/admin/users/options')
      .then(result => { if (active) setOptions(result); })
      .catch(error => { if (active) setOptionsError(error instanceof Error ? error.message : 'No se pudieron consultar las opciones de usuarios.'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (draft && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => dialog.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled])')?.focus());
    } else if (!draft && dialog.open) dialog.close();
  }, [draft]);
  useEffect(() => {
    const dialog = dialogRef.current;
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  const currentErrors = useMemo(() => draft ? validate(draft, editing) : {}, [draft, editing]);
  const fieldError = (key: keyof Draft) => submitted || touched.has(key) ? currentErrors[key] : undefined;
  const markTouched = (key: keyof Draft) => setTouched(previous => new Set(previous).add(key));
  const update = (key: keyof Draft, next: string) => {
    if (!draft) return;
    const changed = { ...draft, [key]: next };
    setDraft(changed);
  };
  const open = (user?: UserRow) => {
    const next = user ? {
      ...emptyDraft(), id: user.id, username: user.username, name: user.name, lastName: user.lastName,
      phone: user.phone || '', branchId: user.branchId, roleId: user.roleId,
    } : emptyDraft();
    initialDraft.current = JSON.stringify(next);
    setDraft(next);
    setTouched(new Set());
    setSubmitted(false);
    setProblem('');
    setNotice('');
  };
  const requestClose = () => {
    if (saving) return;
    if (dirty) setDiscard(true);
    else setDraft(null);
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    const found = validate(draft, editing);
    setSubmitted(true);
    if (Object.keys(found).length) {
      const fieldOrder: Array<keyof Draft> = ['username', 'name', 'lastName', 'phone', 'branchId', 'roleId', 'password', 'confirmPassword'];
      const fieldIds: Record<keyof Draft, string> = {
        id: 'user-username',
        username: 'user-username',
        name: 'user-name',
        lastName: 'user-lastname',
        phone: 'user-phone',
        branchId: 'user-branch',
        roleId: 'user-role',
        password: 'user-password',
        confirmPassword: 'user-confirm-password',
      };
      const firstInvalid = fieldOrder.find(field => found[field]);
      if (firstInvalid) requestAnimationFrame(() => document.getElementById(fieldIds[firstInvalid])?.focus());
      return;
    }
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
      setDraft(null);
      setNotice(draft.id ? 'Usuario actualizado correctamente.' : 'Usuario creado correctamente.');
      await load(debouncedQuery, filters.branchId, filters.role, filters.status);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'No se pudo guardar el usuario.');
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
        <ArticoButton compact variant={user.status === 'ACTIVO' ? 'danger' : 'secondary'} icon={user.status === 'ACTIVO' ? 'person_off' : 'person_check'} disabled={saving} onClick={() => setConfirm(user)}>{t(user.status === 'ACTIVO' ? 'Desactivar' : 'Activar')}</ArticoButton>
      </div>;
    } },
  ];

  return <section className="users-page">
    <Title title="Usuarios" text="Administra las cuentas, sucursales y roles del personal."
      action={<ArticoButton variant="primary" icon="person_add" disabled={loading || !options.branches.length || !options.roles.length} onClick={() => open()}>{t('Nuevo usuario')}</ArticoButton>} />
    {notice && <div className="notice" role="status"><Symbol name="check_circle"/>{t(notice)}</div>}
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
          <p>@{user.username}</p><p>{user.branch} · {t(roleLabel(user.role))}</p>
          <small>{t('Registrado por')}: {user.createdBy || '—'}</small>
          <div className="users-mobile-actions"><StatusSwitch value={user.status} label={t('Estado de ' + user.username)} disabled={saving} onToggle={() => setConfirm(user)}/><ArticoButton compact icon="edit" onClick={() => open(user)}>{t('Editar')}</ArticoButton><ArticoButton compact variant={user.status === 'ACTIVO' ? 'danger' : 'secondary'} icon={user.status === 'ACTIVO' ? 'person_off' : 'person_check'} disabled={saving} onClick={() => setConfirm(user)}>{t(user.status === 'ACTIVO' ? 'Desactivar' : 'Activar')}</ArticoButton></div>
        </li>)}
      </ul>
    </>}
    <dialog ref={dialogRef} className="users-dialog" aria-labelledby="users-dialog-title"
      onCancel={event => { event.preventDefault(); requestClose(); }}
      onClick={event => { if (event.target === dialogRef.current) requestClose(); }}>
      {draft && <>
        <header className="users-dialog-header"><div><h2 id="users-dialog-title">{t(editing ? 'Editar usuario' : 'Nuevo usuario')}</h2><p>{t('Asigna una sucursal y un rol activo del negocio.')}</p></div><button type="button" className="artico-icon-button" aria-label={t('Cerrar diálogo')} disabled={saving} onClick={requestClose}><Symbol name="close"/></button></header>
        <form className="users-dialog-body" onSubmit={save} noValidate>
          {problem && <div className="alert" role="alert">{t(problem)}</div>}
          <div className="users-form-grid">
            <div className="users-field users-full">
              <Label id="user-username" text="Usuario" required={!editing} help="3 a 30 caracteres: letras, números, punto, guion o guion bajo. Se guardará en minúsculas."/>
              <input id="user-username" autoComplete="username" value={draft.username} maxLength={30} disabled={editing || saving}
                aria-invalid={Boolean(fieldError('username'))} aria-describedby={fieldError('username') ? 'user-username-error' : 'user-username-help'}
                onChange={event => update('username', event.target.value)} onBlur={() => markTouched('username')}/>
              <small id="user-username-help">{t('Se normaliza a minúsculas y no puede modificarse después de crear la cuenta.')}</small>
              {fieldError('username') && <small id="user-username-error" className="users-field-error">{t(fieldError('username')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-name" text="Nombres" required/>
              <input id="user-name" autoComplete="given-name" value={draft.name} maxLength={60} disabled={saving}
                aria-invalid={Boolean(fieldError('name'))} aria-describedby={fieldError('name') ? 'user-name-error' : undefined}
                onChange={event => update('name', event.target.value)} onBlur={() => markTouched('name')}/>
              {fieldError('name') && <small id="user-name-error" className="users-field-error">{t(fieldError('name')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-lastname" text="Apellidos" required/>
              <input id="user-lastname" autoComplete="family-name" value={draft.lastName} maxLength={100} disabled={saving}
                aria-invalid={Boolean(fieldError('lastName'))} aria-describedby={fieldError('lastName') ? 'user-lastname-error' : undefined}
                onChange={event => update('lastName', event.target.value)} onBlur={() => markTouched('lastName')}/>
              {fieldError('lastName') && <small id="user-lastname-error" className="users-field-error">{t(fieldError('lastName')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-phone" text="Teléfono"/>
              <input id="user-phone" autoComplete="tel" value={draft.phone} maxLength={15} disabled={saving}
                aria-invalid={Boolean(fieldError('phone'))} aria-describedby={fieldError('phone') ? 'user-phone-error' : undefined}
                onChange={event => update('phone', event.target.value)} onBlur={() => markTouched('phone')}/>
              {fieldError('phone') && <small id="user-phone-error" className="users-field-error">{t(fieldError('phone')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-branch" text="Sucursal" required/>
              <select id="user-branch" value={draft.branchId} disabled={saving} aria-invalid={Boolean(fieldError('branchId'))}
                aria-describedby={fieldError('branchId') ? 'user-branch-error' : undefined}
                onChange={event => update('branchId', event.target.value)} onBlur={() => markTouched('branchId')}>
                <option value="">{t('Selecciona una sucursal')}</option>{options.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              {fieldError('branchId') && <small id="user-branch-error" className="users-field-error">{t(fieldError('branchId')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-role" text="Rol" required/>
              <select id="user-role" value={draft.roleId} disabled={saving} aria-invalid={Boolean(fieldError('roleId'))}
                aria-describedby={fieldError('roleId') ? 'user-role-error' : undefined}
                onChange={event => update('roleId', event.target.value)} onBlur={() => markTouched('roleId')}>
                <option value="">{t('Selecciona un rol')}</option>{options.roles.map(role => <option key={role.id} value={role.id}>{t(roleLabel(role.name))}</option>)}
              </select>
              {fieldError('roleId') && <small id="user-role-error" className="users-field-error">{t(fieldError('roleId')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-password" text={editing ? 'Restablecer contraseña' : 'Contraseña temporal'} required={!editing} help="Mínimo 8 caracteres. La contraseña temporal se debe comunicar al usuario de forma segura."/>
              <input id="user-password" type="password" autoComplete="new-password" value={draft.password} disabled={saving}
                aria-invalid={Boolean(fieldError('password'))} aria-describedby={fieldError('password') ? 'user-password-error' : 'user-password-help'}
                onChange={event => update('password', event.target.value)} onBlur={() => markTouched('password')}/>
              <small id="user-password-help">{t(editing ? 'Déjala vacía para conservar la contraseña actual.' : 'Debe tener al menos 8 caracteres.')}</small>
              {fieldError('password') && <small id="user-password-error" className="users-field-error">{t(fieldError('password')!)}</small>}
            </div>
            <div className="users-field">
              <Label id="user-confirm-password" text="Confirmar contraseña" required={!editing || Boolean(draft.password)}/>
              <input id="user-confirm-password" type="password" autoComplete="new-password" value={draft.confirmPassword} disabled={saving}
                aria-invalid={Boolean(fieldError('confirmPassword'))} aria-describedby={fieldError('confirmPassword') ? 'user-confirm-password-error' : undefined}
                onChange={event => update('confirmPassword', event.target.value)} onBlur={() => markTouched('confirmPassword')}/>
              {fieldError('confirmPassword') && <small id="user-confirm-password-error" className="users-field-error">{t(fieldError('confirmPassword')!)}</small>}
            </div>
          </div>
          <footer className="users-form-footer"><ArticoButton onClick={requestClose} disabled={saving}>{t('Cancelar')}</ArticoButton><ArticoButton type="submit" variant="primary" disabled={saving}>{t(saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear usuario')}</ArticoButton></footer>
        </form>
      </>}
    </dialog>
    <ConfirmDialog open={Boolean(confirm)} title={t(ownAccountPrompt ? 'Cuenta protegida' : confirm?.status === 'ACTIVO' ? '¿Desactivar usuario?' : '¿Activar usuario?')}
      message={ownAccountPrompt ? t('No puedes desactivar tu propia cuenta. El negocio debe mantener al menos un administrador activo.') : confirm ? <>{t('La cuenta de')} «{confirm.username}» {t(confirm.status === 'ACTIVO' ? 'quedará inactiva y se conservará su historial.' : 'podrá volver a iniciar sesión.')}</> : ''}
      confirmLabel={t(ownAccountPrompt ? 'Cerrar' : confirm?.status === 'ACTIVO' ? 'Desactivar' : 'Activar')} cancelLabel={ownAccountPrompt ? null : t('Cancelar')} variant={ownAccountPrompt ? 'warning' : confirm?.status === 'ACTIVO' ? 'danger' : 'default'} loading={saving}
      onCancel={() => setConfirm(null)} onConfirm={() => { if (ownAccountPrompt) setConfirm(null); else if (confirm && confirm.id !== currentUser.id) void changeStatus(confirm); }} />
    <ConfirmDialog open={discard} title={t('¿Descartar cambios?')} message={t('Se descartarán los cambios sin guardar del usuario.')}
      confirmLabel={t('Descartar')} cancelLabel={t('Cancelar')} variant="warning" onCancel={() => setDiscard(false)} onConfirm={() => { setDiscard(false); setDraft(null); }} />
  </section>;
}
