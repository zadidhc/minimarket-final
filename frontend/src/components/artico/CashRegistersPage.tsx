import {Feedback} from '../ui/Feedback';
import {apiFetch, useWriteSuspended} from '../../network/browserConnection';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authHeader, notifySessionExpired } from '../../auth/session';
import { formatNumber, t, useLocale } from '../../i18n';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { FormActions, FormField, FormPage } from '../ui/FormComponents';
import { OperationDialog } from '../ui/OperationDialog';
import { useBeforeUnload } from '../ui/useBeforeUnload';
import { ArticoButton, StatusBadge } from './Controls';
import { GridTable } from './Management';
import './cash-registers.css';

type Status = 'ACTIVA' | 'INACTIVA';
type Register = { id: string; branchId: string; branch: string; code: string; name: string; status: Status; openShift: boolean; hasHistory: boolean; assignedCount: number };
type Branch = { id: string; code: string; name: string; status: Status };
type Cashier = { id: string; name: string; assigned: boolean; eligible: boolean };
type FormValues = Pick<Register, 'branchId' | 'code' | 'name' | 'status'>;
type Overview = { registers: Register[]; branches: Branch[]; series: Array<Record<string, unknown>> };
type Assignments = { register: Register; cashiers: Cashier[] };
type FieldErrors = Partial<Record<keyof FormValues, string>>;
type Mode = { kind: 'form'; register: Register | null } | { kind: 'assignments'; register: Register };

class RegisterApiError extends Error {
  constructor(message: string, readonly field?: string) { super(message); }
}

async function request<T>(suffix = '', options?: { method: 'POST' | 'PUT'; body: object }, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch('/api/admin/cash-registers' + suffix, {
    headers: options ? { ...authHeader(), 'Content-Type': 'application/json' } : authHeader(),
    ...(options ? { method: options.method, body: JSON.stringify(options.body) } : {}),
    signal,
  });
  if (response.status === 401) notifySessionExpired();
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw new RegisterApiError(payload?.error ?? 'No se pudo completar la operación de caja.', payload?.field);
  }
  return payload as T;
}

const registerPath = (id: string) => '/' + encodeURIComponent(id);
const seriesColumns = [
  { key: 'branch', label: 'Sucursal' }, { key: 'receipt_type', label: 'Tipo' }, { key: 'series', label: 'Serie' },
  { key: 'last_number', label: 'Último número' },
  { key: 'is_active', label: 'Estado', render: (row: Record<string, unknown>) => <StatusBadge value={row.is_active ? 'ACTIVA' : 'INACTIVA'}/> },
];

export function CashRegistersPage({ branchId = '', hasShellBranchFilter = false }: {branchId?: string; hasShellBranchFilter?: boolean}) {
  useLocale();
  const [localBranch, setLocalBranch] = useState('');
  const selected = hasShellBranchFilter ? branchId : localBranch;
  const [data, setData] = useState<Overview | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setProblem('');
    request<Overview>(selected ? '?branchId=' + encodeURIComponent(selected) : '', undefined, abort.signal)
      .then(value => { if (!abort.signal.aborted) setData(value); })
      .catch(error => { if (!abort.signal.aborted) setProblem(error instanceof Error ? error.message : 'No se pudieron consultar las cajas.'); })
      .finally(() => { if (!abort.signal.aborted) setBusy(false); });
    return () => abort.abort();
  }, [selected, reload]);

  const returnToList = (message?: string) => {
    returnFocus.current = true;
    setMode(null);
    if (message) {
      setNotice(message);
      setReload(value => value + 1);
    }
  };
  useEffect(() => {
    if (mode || !returnFocus.current) return;
    returnFocus.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [mode]);

  if (mode?.kind === 'form' && data) {
    return <RegisterForm initial={mode.register} branches={data.branches} defaultBranch={selected} onCancel={() => returnToList()}
      onSaved={created => returnToList(created ? 'Caja registrada correctamente.' : 'Caja actualizada correctamente.')}/>;
  }
  if (mode?.kind === 'assignments') {
    return <RegisterAssignments item={mode.register} onBack={() => returnToList('')} onChanged={() => setReload(value => value + 1)}/>;
  }

  return <section className="cash-register-page">
    <div className="artico-page-title">
      <div><h1 tabIndex={-1} ref={heading}>{t('Cajas')}</h1><p>{t('Administra cajas, asigna cajeros y consulta las series de comprobantes.')}</p></div>
      <ArticoButton variant="primary" icon="add" disabled={!data || busy || Boolean(problem)} onClick={() => { setNotice(''); setMode({kind:'form', register:null}); }}>{t('Nueva caja')}</ArticoButton>
    </div>
    {notice&&<Feedback tone="success" title="Configuración de caja guardada" detail={notice}/>}
    {problem && <Feedback tone="error" title="Consulta de cajas interrumpida" detail={problem}
      actions={<ArticoButton onClick={() => setReload(value => value + 1)}>{t('Reintentar')}</ArticoButton>}/>}
    {!hasShellBranchFilter && data && <div className="artico-filters cash-register-filter">
      <FormField id="cash-register-list-branch" label="Filtrar por sucursal"><select value={localBranch} onChange={event => setLocalBranch(event.target.value)}>
        <option value="">{t('Todas las sucursales')}</option>
        {data.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
      </select></FormField>
    </div>}
    {busy && <p className="loading-state" role="status">{t('Consultando cajas…')}</p>}
    {!busy && !problem && data && <>
      {data.registers.length ? <div className="artico-register-grid">
        {data.registers.map(register => <article className="artico-panel artico-register-card cash-register-card" aria-label={register.name} key={register.id}>
          <div className="artico-register-head">
            <div><h2>{register.name}</h2><p><span className="code-text">{register.code}</span> · {register.branch}</p></div>
            <StatusBadge value={register.status}/>
          </div>
          <div className="artico-register-shift"><span>{t('Turno')}</span><StatusBadge value={register.openShift ? 'ABIERTO' : 'CERRADO'}/></div>
          <p>{t('Cajeros asignados')}: {formatNumber(register.assignedCount)}</p>
          <div className="cash-register-actions">
            <ArticoButton compact icon="edit" aria-label={t('Editar caja')+': '+register.name}
              onClick={() => { setNotice(''); setMode({kind:'form',register}); }}>{t('Editar caja')}</ArticoButton>
            <ArticoButton compact icon="manage_accounts" aria-label={t('Asignar cajeros')+': '+register.name}
              onClick={() => { setNotice(''); setMode({kind:'assignments',register}); }}>{t('Asignar cajeros')}</ArticoButton>
          </div>
        </article>)}
      </div> : <div className="artico-panel artico-empty"><p>{t('No hay cajas para esta consulta.')}</p></div>}
      <section className="artico-panel cash-register-panel" aria-labelledby="cash-register-series">
        <div className="artico-panel-heading"><h2 id="cash-register-series">{t('Series por sucursal')}</h2></div>
        <GridTable cols={seriesColumns} rows={data.series}/>
      </section>
    </>}
  </section>;
}

function RegisterForm({ initial, branches, defaultBranch, onCancel, onSaved }: {
  initial: Register | null; branches: Branch[]; defaultBranch: string; onCancel: () => void; onSaved: (created: boolean) => void;
}) {
  const suspended=useWriteSuspended('/api/admin/cash-registers');
  const activeBranches = branches.filter(branch => branch.status === 'ACTIVA');
  const defaultActive = activeBranches.find(branch => branch.id === defaultBranch)?.id ?? (activeBranches.length === 1 ? activeBranches[0].id : '');
  const start: FormValues = initial ? {branchId:initial.branchId,code:initial.code,name:initial.name,status:initial.status}
    : {branchId:defaultActive,code:'',name:'',status:'ACTIVA'};
  const [value, setValue] = useState(start);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'discard' | 'activate' | 'deactivate' | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(start);
  useBeforeUnload(dirty, onCancel);
  const blockBranch = !!initial && (initial.hasHistory || initial.assignedCount > 0);
  const branchHint = blockBranch
    ? initial.hasHistory ? 'La sucursal no se puede cambiar porque la caja tiene historial de turnos.'
      : 'Retira las asignaciones de la caja antes de cambiarla de sucursal.'
    : undefined;

  const set = (field: keyof FormValues, next: string) => {
    setValue(previous => ({...previous,[field]:next}));
    setErrors(previous => ({...previous,[field]:undefined}));
    setProblem('');
  };
  const focus = (field: string) => requestAnimationFrame(() => document.getElementById('register-'+field)?.focus());
  const save = async () => {
    if (busy||suspended) return;
    setBusy(true);
    setProblem('');
    try {
      await request<Register>(initial ? registerPath(initial.id) : '', {method:initial?'PUT':'POST',body:value});
      onSaved(!initial);
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : 'No se pudo completar la operación de caja.';
      const field = reason instanceof RegisterApiError ? reason.field : undefined;
      if (field === 'branchId' || field === 'name' || field === 'code' || field === 'status') {
        setErrors(previous => ({...previous,[field]:text}));
        focus(field);
      } else setProblem(text);
    } finally {
      setConfirm(null);
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy||suspended) return;
    const next: FieldErrors = {};
    if (!value.branchId) next.branchId = 'Selecciona una sucursal activa.';
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(value.code.trim())) next.code = 'Usa de 1 a 30 letras, números, guiones o guiones bajos para el código de caja.';
    if (!value.name.trim() || value.name.trim().length > 100) next.name = 'Ingresa un nombre de caja de hasta 100 caracteres.';
    const first = Object.keys(next)[0];
    setErrors(next);
    if (first) { focus(first); return; }
    if (initial && initial.status !== value.status) {
      setConfirm(value.status === 'ACTIVA' ? 'activate' : 'deactivate');
      return;
    }
    void save();
  };
  const cancel = () => { if (dirty) setConfirm('discard'); else onCancel(); };

  return <FormPage title={initial ? 'Editar caja' : 'Nueva caja'} description="Registra el código, nombre, sucursal y estado de la caja registradora." back onBack={cancel} busy={busy} className="cash-register-page">
    <form className="artico-panel standard-form-surface" noValidate onSubmit={submit} aria-busy={busy}>
      {problem && <Feedback tone="error" title="Revisa los datos de la caja" detail={problem}/>}
      {initial?.openShift && <p className="cash-register-alert">{t('Cierra el turno abierto antes de cambiar el estado o la sucursal de la caja.')}</p>}
      <div className="standard-form-grid">
        <FormField id="register-branchId" label="Sucursal" required hint={branchHint} error={errors.branchId}>
          <select value={value.branchId} disabled={busy || blockBranch || !!initial?.openShift} onChange={event => set('branchId',event.target.value)}>
            <option value="">{t('Selecciona una sucursal')}</option>
            {branches.filter(branch=>branch.status==='ACTIVA'||branch.id===initial?.branchId).map(branch=><option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
          </select>
        </FormField>
        <FormField id="register-code" label="Código de caja" required error={errors.code}>
          <input value={value.code} disabled={busy} maxLength={30} onChange={event => set('code',event.target.value)}/>
        </FormField>
        <FormField id="register-name" label="Nombre de caja" required error={errors.name}>
          <input value={value.name} disabled={busy} maxLength={100} onChange={event => set('name',event.target.value)}/>
        </FormField>
        <FormField id="register-status" label="Estado de la caja" required error={errors.status}>
          <select value={value.status} disabled={busy || !!initial?.openShift} onChange={event => set('status',event.target.value)}>
            <option value="ACTIVA">{t('ACTIVA')}</option><option value="INACTIVA">{t('INACTIVA')}</option>
          </select>
        </FormField>
      </div>
      <FormActions onCancel={cancel} busy={busy} submitDisabled={suspended} submitLabel={initial ? 'Guardar cambios' : 'Registrar caja'}/>
    </form>
    <OperationDialog operation="discard" open={confirm==='discard'} onCancel={()=>setConfirm(null)} onConfirm={onCancel}/>
    <ConfirmDialog open={confirm==='activate'||confirm==='deactivate'} title={confirm==='activate'?'¿Activar caja?':'¿Desactivar caja?'}
      confirmLabel={confirm==='activate'?'Activar':'Desactivar'} variant={confirm==='activate'?'default':'danger'} loading={busy}
      message={confirm==='activate'?'La caja vuelve a estar disponible para sus cajeros asignados.':'La caja ya no estará disponible para nuevos turnos. Se conservará su historial.'}
      confirmDisabled={suspended} onCancel={()=>setConfirm(null)} onConfirm={()=>void save()}/>
  </FormPage>;
}

function RegisterAssignments({ item, onBack, onChanged }: {item:Register;onBack:()=>void;onChanged:()=>void}) {
  const suspended=useWriteSuspended('/api/admin/cash-registers');
  const [data, setData] = useState<Assignments | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState(0);
  const [planned, setPlanned] = useState<Cashier | null>(null);
  const path = registerPath(item.id)+'/assignments';
  useEffect(()=>{
    const abort = new AbortController();
    request<Assignments>(path,undefined,abort.signal)
      .then(result=>{if(!abort.signal.aborted)setData(result)})
      .catch(reason=>{if(!abort.signal.aborted)setError(reason instanceof Error ? reason.message : 'No se pudieron consultar los cajeros asignados.')});
    return ()=>abort.abort();
  },[path,load]);
  const apply = async () => {
    if (!planned||busy||suspended) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<Assignments>(path+'/'+encodeURIComponent(planned.id),{method:'PUT',body:{assigned:!planned.assigned}});
      setData(result);
      setNotice(planned.assigned ? 'Asignación retirada correctamente.' : 'Cajero asignado correctamente.');
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo completar la operación de caja.');
      setLoad(value=>value+1);
    } finally {
      setPlanned(null);
      setBusy(false);
    }
  };
  return <FormPage title="Asignar cajeros" description="Solo los cajeros autorizados de la sucursal pueden abrir un turno en esta caja." back onBack={onBack} busy={busy} className="cash-register-page">
    <section className="artico-panel cash-register-panel" aria-labelledby="register-assignments-heading">
      <h2 id="register-assignments-heading">{item.name}</h2>
      <p><span className="code-text">{item.code}</span> · {item.branch}</p>
      {notice&&<Feedback tone="success" title="Configuración de caja guardada" detail={notice}/>}
      {error && <Feedback tone="error" title="Revisa la asignación de caja" detail={error}/>}
      {!data && !error && <p role="status">{t('Consultando cajeros…')}</p>}
      {!data && error && <ArticoButton onClick={()=>{setError('');setLoad(value=>value+1)}}>{t('Reintentar')}</ArticoButton>}
      {data?.register.openShift && <p className="cash-register-alert">{t('Cierra el turno abierto antes de modificar las asignaciones de esta caja.')}</p>}
      {data?.register.status === 'INACTIVA' && <p>{t('Activa la caja para añadir nuevas asignaciones.')}</p>}
      {data && (data.cashiers.length ? <ul className="cash-register-assignees">
        {data.cashiers.map(cashier=><li key={cashier.id}>
          <div><strong>{cashier.name}</strong><span>{t(cashier.assigned?'Asignado':'Sin asignar')}{!cashier.eligible?' · '+t('No autorizado actualmente'):''}</span></div>
          <ArticoButton compact icon={cashier.assigned?'person_remove':'person_add'}
            aria-label={t(cashier.assigned?'Retirar asignación':'Asignar caja')+': '+cashier.name}
            disabled={busy||suspended||data.register.openShift || (!cashier.assigned && (!cashier.eligible || data.register.status==='INACTIVA'))}
            onClick={()=>setPlanned(cashier)}>{t(cashier.assigned?'Retirar asignación':'Asignar caja')}</ArticoButton>
        </li>)}
      </ul> : <p>{t('No hay cajeros autorizados en esta sucursal.')}</p>)}
    </section>
    <ConfirmDialog open={!!planned} title={planned?.assigned?'¿Retirar la asignación de caja?':'¿Asignar la caja?'} loading={busy}
      confirmLabel={planned?.assigned?'Retirar asignación':'Asignar caja'}
      message={planned ? <p>{planned.name} · {item.name}</p> : ''}
      confirmDisabled={suspended} onCancel={()=>setPlanned(null)} onConfirm={()=>void apply()}/>
  </FormPage>;
}
