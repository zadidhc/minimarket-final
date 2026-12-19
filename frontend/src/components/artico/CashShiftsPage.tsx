import {Feedback} from '../ui/Feedback';
import {apiFetch, connection, useConnection} from '../../network/browserConnection';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authHeader, notifySessionExpired } from '../../auth/session';
import { formatBusinessTimestamp, formatNumber, localDateLocale, t, useLocale } from '../../i18n';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Title } from './Management';
import { ArticoButton } from './Controls';
import './CashShiftsPage.css';

type Shift = {
  id: string;
  registerId: string;
  branchId: string;
  registerName: string;
  status: 'ABIERTO' | 'CERRADO';
  openedAt: string;
  closedAt: string | null;
  openingCash: string;
  countedCash: string | null;
  expectedCash: string;
  pendingSales: number;
  difference: string | null;
};
type Register = { id: string; code: string; name: string; occupied: boolean };
type State = { shift: Shift | null; lastClosedShift: Shift | null; registers: Register[] };
type Review = {amount:string;id:string;registerName:string} & (
  {kind:'open'} | {kind:'close';expectedCash:string;difference:string}
);

class CashApiError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

async function cashApi<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch('/api/cash-shifts/' + path, {
    headers: body ? { ...authHeader(), 'Content-Type': 'application/json' } : authHeader(),
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    signal,
  });
  if (response.status === 401) notifySessionExpired();
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw new CashApiError(payload?.error ?? 'No se pudo consultar el turno de caja.', payload?.code);
  }
  return payload as T;
}

function inputAmount(value: string): string | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(normalized)) return null;
  return Number(normalized).toFixed(2);
}
const cents = (value: string) => BigInt(value.replace('.',''));
const decimalDifference = (left: string,right: string) => {
  const difference=cents(left)-cents(right);
  const absolute=difference<0n?-difference:difference;
  return (difference<0n?'-':'')+(absolute/100n)+'.'+String(absolute%100n).padStart(2,'0');
};
const currency = (value: string | null) => value === null ? '—' : new Intl.NumberFormat(localDateLocale(), {
  style: 'currency', currency: 'PEN', currencyDisplay: 'symbol', minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(Number(value));

/** The expected amount already comes from PostgreSQL. Subtract the opening fund to show
 *  only the applied cash from completed sales; never infer electronic payments or change. */
const netCash = (shift: Shift) => decimalDifference(shift.expectedCash,shift.openingCash);

function CashCount({shift,counted,difference,history=false}:{
  shift:Shift;counted:string|null;difference:string|null;history?:boolean;
}){
  const values=[
    {title:'Efectivo inicial',value:shift.openingCash},
    {title:'Efectivo neto de ventas',value:netCash(shift)},
    {title:'Efectivo esperado',value:shift.expectedCash,kind:'expected'},
    {title:'Efectivo contado',value:counted},
    {title:'Diferencia',value:difference,kind:difference===null?undefined:difference==='0.00'?'balanced':'different'},
  ];
  return <dl className={'cash-shifts-totals cash-shifts-count'+(history?' cash-shifts-count-history':'')}>
    {values.map(({title,value,kind})=><div key={title} data-balance={kind}><dt>{t(title)}</dt><dd>{currency(value)}</dd></div>)}
  </dl>;
}

export function CashShiftsPage({ navigate }: { navigate: (path: string) => void }) {
  useLocale();
  const {revision,guards}=useConnection();
  const suspended=connection.isSuspended('/api/cash-shifts');
  const [state, setState] = useState<State | null>(null);
  const [registerId, setRegisterId] = useState('');
  const [value, setValue] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [success, setSuccess] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const active = state?.shift;
  const free = state?.registers.filter(register => !register.occupied) ?? [];
  const last = state?.lastClosedShift;
  const amount = inputAmount(value);
  const difference = active && amount ? decimalDifference(amount,active.expectedCash) : null;
  const hasDifference=difference!==null&&difference!=='0.00';

  const guardActive=guards.some(guard=>guard.module==='cash-shifts');
  const wasGuarded=useRef(guardActive);
  useEffect(()=>{
    if(suspended&&!saving)setReview(null);
    if(wasGuarded.current&&!guardActive)setActionError('');
    wasGuarded.current=guardActive;
  },[suspended,saving,guardActive]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    cashApi<State>('current', undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setState(result);
      const available = result.registers.filter(register => !register.occupied);
      setRegisterId(previous => available.some(register => register.id === previous) ? previous : available.length === 1 ? available[0].id : '');
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError('No se pudo consultar el turno de caja.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [refresh,revision]);

  const prepare = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError('');
    setSuccess('');
    if (loading || loadError || saving || suspended) return;
    if (!amount) {
      setFieldError('Ingresa un importe válido en soles, no negativo y con hasta dos decimales.');
      amountRef.current?.focus();
      return;
    }
    if (active) {
      if (active.pendingSales || difference !== '0.00') return;
      setReview({kind:'close',amount,id:active.id,registerName:active.registerName,expectedCash:active.expectedCash,difference});
    } else {
      const register = free.find(candidate => candidate.id === registerId);
      if (register) setReview({ kind: 'open', amount, id: register.id, registerName: register.name });
    }
  };

  const confirm = async () => {
    if (!review || saving || suspended) return;
    setSaving(true);
    setActionError('');
    try {
      if (review.kind === 'open') {
        await cashApi<{shift: Shift}>('open', { registerId: review.id, openingCash: review.amount });
        setSuccess('Turno abierto correctamente.');
      } else {
        await cashApi<{shift: Shift}>(encodeURIComponent(review.id) + '/close', { countedCash: review.amount });
        setSuccess('Turno cerrado correctamente.');
      }
      setValue('');
      setFieldError('');
      setRefresh(current => current + 1);
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch (problem) {
      setActionError(problem instanceof CashApiError ? problem.message : 'No se pudo confirmar el cambio de turno.');
      setRefresh(current => current + 1);
    } finally {
      setSaving(false);
      setReview(null);
    }
  };

  return <section className="cash-shifts" aria-label={t('Turno de caja')}>
    <Title title="Turno de caja" text="Abre tu turno o revisa el efectivo de la caja antes de cerrarlo."/>
    {success&&<Feedback tone="success" title={success==='Turno abierto correctamente.'?'Turno abierto':'Turno cerrado'} detail={success}/>}
    {actionError&&<Feedback tone="error" title="Revisa el resultado del turno" detail={actionError}/>}
    {loadError&&<Feedback tone="error" title="No se pudo consultar el arqueo" detail={loadError}
      actions={<button type="button" className="artico-primary" disabled={loading} onClick={() => setRefresh(value => value + 1)}>{t('Reintentar')}</button>}/>}
    {!state && loading && <p role="status">{t('Consultando turno de caja…')}</p>}
    {state && <div className="cash-shifts-grid" aria-busy={loading}>
      <section className="artico-panel cash-shifts-panel" aria-labelledby="cash-shift-current">
        <h2 tabIndex={-1} ref={headingRef} id="cash-shift-current">{t(active ? 'Turno abierto' : 'Sin turno abierto')}</h2>
        {active ? <>
          <p className="cash-shifts-register">{active.registerName}</p>
          <dl className="cash-shifts-totals">
            <div><dt>{t('Fecha de apertura')}</dt><dd>{formatBusinessTimestamp(active.openedAt)}</dd></div>
            <div><dt>{t('Ventas pendientes')}</dt><dd>{formatNumber(active.pendingSales)}</dd></div>
          </dl>
          <div className="cash-shifts-actions">
            <ArticoButton variant="secondary" icon="point_of_sale" onClick={() => navigate('/ventas/nueva')}>{t('Ir al punto de venta')}</ArticoButton>
            <ArticoButton variant="secondary" icon="refresh" disabled={loading || saving} onClick={() => setRefresh(value => value + 1)}>{t('Actualizar arqueo')}</ArticoButton>
          </div>
        </> : <p>{t('Necesitas un turno abierto para registrar ventas.')}</p>}
        {last && <details className="cash-shifts-history">
          <summary>{t('Último turno cerrado')}</summary>
          <p>{last.registerName} · {formatBusinessTimestamp(last.closedAt)}</p>
          <CashCount shift={last} counted={last.countedCash} difference={last.difference} history/>
        </details>}
      </section>
      <section className="artico-panel cash-shifts-panel" aria-labelledby="cash-shift-operation">
        <h2 id="cash-shift-operation">{t(active ? 'Cerrar turno de caja' : 'Abrir turno de caja')}</h2>
        {!active && state.registers.length === 0 ? <Feedback tone="warning" title="Sin caja asignada"
            detail="No tienes una caja activa asignada. Contacta con administración."/> :
          !active && free.length === 0 ? <Feedback tone="warning" title="Cajas ocupadas"
            detail="Todas tus cajas asignadas tienen un turno abierto. Actualiza el estado para volver a consultar."/> :
          <form className="cash-shifts-form" onSubmit={prepare}>
            {!active && <div className="cash-shifts-field">
              <label htmlFor="cash-register-select">{t('Caja asignada')}</label>
              <select id="cash-register-select" required value={registerId} onChange={e => setRegisterId(e.target.value)}>
                <option value="">{t('Selecciona una caja')}</option>
                {state.registers.map(register => <option key={register.id} value={register.id} disabled={register.occupied}>
                  {register.code} · {register.name}{register.occupied ? ' · ' + t('Ocupada') : ''}
                </option>)}
              </select>
            </div>}
            <div className="cash-shifts-field">
              <label htmlFor="cash-shift-amount">{t(active ? 'Efectivo contado (PEN)' : 'Efectivo inicial (PEN)')}</label>
              <input id="cash-shift-amount" ref={amountRef} inputMode="decimal" autoComplete="off" maxLength={11} value={value}
                aria-invalid={Boolean(fieldError)} aria-describedby={['cash-amount-hint',fieldError&&'cash-amount-error',hasDifference&&'cash-count-difference'].filter(Boolean).join(' ')}
                onChange={event => { setValue(event.target.value); setFieldError(''); setActionError(''); }}/>
              <small id="cash-amount-hint">{t('Usa soles y hasta dos decimales.')}</small>
              {fieldError && <p id="cash-amount-error" role="alert">{t(fieldError)}</p>}
            </div>
            {active && <section className="cash-shifts-reconciliation" aria-labelledby="cash-reconciliation-title">
              <h3 id="cash-reconciliation-title">{t('Resumen del arqueo')}</h3>
              <p>{t('El efectivo esperado suma el fondo inicial y lo aplicado en efectivo a ventas completadas. No incluye pagos electrónicos ni vuelto.')}</p>
              <CashCount shift={active} counted={amount} difference={difference}/>
              {difference==='0.00'&&!active.pendingSales&&!loading&&!loadError&&<p role="status" className="cash-shifts-balanced">{t('El efectivo contado coincide con lo esperado.')}</p>}
            </section>}
            {Boolean(active?.pendingSales)&&<Feedback tone="warning" title="Ventas pendientes" detail="Completa o cancela las ventas pendientes antes de cerrar el turno."/>}
            {hasDifference&&<Feedback id="cash-count-difference" tone="error" announce="polite" title="No se puede cerrar el turno"
              detail={t('Hay una diferencia de {amount} entre el efectivo esperado y el contado. Revisa el arqueo antes de continuar.').replace('{amount}',currency(difference.replace(/^-/,'')))}/>}
            <ArticoButton className="cash-shifts-submit" variant="primary" icon={active?'lock':'lock_open'} type="submit" disabled={loading || saving || suspended || Boolean(loadError) || Boolean(active?.pendingSales) || hasDifference}>
              {t(active ? 'Revisar cierre' : 'Revisar apertura')}
            </ArticoButton>
          </form>}
        {!active && !free.length && <ArticoButton variant="secondary" icon="refresh" disabled={loading || saving} onClick={() => setRefresh(value => value + 1)}>{t('Actualizar estado')}</ArticoButton>}
      </section>
    </div>}
    <ConfirmDialog open={review !== null} onCancel={() => setReview(null)} onConfirm={() => void confirm()} loading={saving}
      title={review?.kind === 'close' ? 'Confirmar cierre de turno' : 'Confirmar apertura de turno'}
      message={review ? <div className="cash-shifts-dialog-summary"><p>{review.registerName}</p>
        <dl>
          {review.kind==='close'&&<div><dt>{t('Efectivo esperado')}</dt><dd>{currency(review.expectedCash)}</dd></div>}
          <div><dt>{t(review.kind==='close'?'Efectivo contado':'Efectivo inicial')}</dt><dd>{currency(review.amount)}</dd></div>
          {review.kind==='close'&&<div><dt>{t('Diferencia')}</dt><dd>{currency(review.difference)}</dd></div>}
        </dl>
      </div> : ''}
      confirmLabel={review?.kind === 'close' ? 'Cerrar turno' : 'Abrir turno'}/>
  </section>;
}
