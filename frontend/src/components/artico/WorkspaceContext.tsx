import {useId} from 'react';
import {t} from '../../i18n';
import './workspace-context.css';

export type WorkspaceContextValue=
  | {kind:'filter';value:string;branches:{id:string;code:string;name:string}[];onChange:(id:string)=>void}
  | {kind:'global';scope:'catalog'|'business'|'branches'}
  | {kind:'assigned';name?:string};

export function WorkspaceContext({context}:{context:WorkspaceContextValue}){
  const id=useId();
  const label=t(context.kind==='global'?'Alcance:':'Sucursal:');
  return <div className="workspace-context" data-context={context.kind}>
    <span className="material-symbols-outlined workspace-context__icon" aria-hidden="true">location_on</span>
    {context.kind==='filter'?<>
      <label className="workspace-context__label" htmlFor={id}>{label}</label>
      <select id={id} className="workspace-context__control" aria-label={t('Filtrar sucursal')} value={context.value} onChange={e=>context.onChange(e.target.value)}>
        <option value="">{t('Todas las sucursales')} ({context.branches.length})</option>
        {context.branches.map(branch=><option key={branch.id} value={branch.id}>{branch.code} — {branch.name}</option>)}
      </select>
    </>:<>
      <span className="workspace-context__label">{label}</span>
      <strong className="workspace-context__control workspace-context__value">
        {context.kind==='assigned'?context.name||t('Sin sucursal asignada'):t(context.scope==='catalog'?'Catálogo global':context.scope==='branches'?'Todas las sucursales':'Todo el negocio')}
      </strong>
    </>}
  </div>;
}
