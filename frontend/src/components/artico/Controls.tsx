import {t,useLocale,localDateLocale} from '../../i18n';
import {useEffect,useId,useRef,useState,type ButtonHTMLAttributes,type ReactNode} from 'react';
import { Symbol } from './ArticoShell';

type Variant = 'primary' | 'secondary' | 'danger' | 'success';
type ArticoButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  icon?: string;
  compact?: boolean;
};

/** Variants follow the Mínimo Ártico design tokens; behavior remains with the caller. */
export function ArticoButton({
  variant = 'secondary', icon, compact = false, className = '', children, type='button', ...props
}: ArticoButtonProps) {
  return <button {...props} type={type} className={`artico-btn artico-btn--${variant}${compact?' artico-btn--compact':''} ${className}`.trim()}>
    {icon&&<Symbol name={icon}/>}
    {children}
  </button>;
}

export function StatusBadge({value}:{value:string}){
  const status=value.toUpperCase();
  const active=['ACTIVO','ACTIVA','COMPLETADA','ABIERTO','RECIBIDA','ACEPTADO'].includes(status);
  const neutral=['INACTIVO','INACTIVA','CERRADO','CANCELADA','ANULADA'].includes(status);
  const error=['VENCIDO','RECHAZADO','ERROR'].includes(status);
  const flavor=active?'good':neutral?'neutral':error?'bad':'warn';
  const icon=active?'check_circle':neutral?'pause_circle':error?'error':status==='POR VENCER'?'schedule':'warning';
  return <span className={'artico-status '+flavor}><Symbol name={icon}/><span>{t(status)}</span></span>;
}


/** Controlled activation switch from the Stitch users prototype. */
export function StatusSwitch({value,label,onToggle,disabled=false}:{
  value:string;label:string;onToggle:()=>void;disabled?:boolean;
}){
  const active=['ACTIVO','ACTIVA'].includes(value.toUpperCase());
  return <span className="artico-switch-group">
    <button type="button" role="switch" aria-checked={active} aria-label={t(label)}
      title={t(active?'Desactivar':'Reactivar')} disabled={disabled} onClick={onToggle} className="artico-switch">
      <span className="artico-switch-track" aria-hidden="true"><span className="artico-switch-thumb"/></span>
    </button>
    <StatusBadge value={value}/>
  </span>;
}

/** Accessible contextual help. Click/tap or keyboard; closes on outside click or Escape. */
export function FieldHelp({title,children}:{title:string;children:ReactNode}){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLSpanElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const id=useId();
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false)};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus()}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape,true)};
  },[open]);
  return <span ref={root} className="artico-info-wrap">
    <button type="button" className="artico-info-trigger" ref={trigger} aria-label={t('Información:')+' '+t(title)} aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(v=>!v)}>
      <Symbol name="info"/>
    </button>
    {open&&<span id={id} className="artico-info-popover" role="region" aria-label={t(title)}>
      <span className="artico-info-heading"><strong>{t(title)}</strong><button className="artico-info-close" type="button" aria-label={t("Cerrar información")} onClick={()=>{setOpen(false);trigger.current?.focus()}}><Symbol name="close"/></button></span>
      <span className="artico-info-copy">{typeof children==='string'?t(children):children}</span>
    </span>}
  </span>;
}

/** Same labelled search in every list. Each module owns its search logic. */
export function SearchField({label,placeholder,value,onChange,id}:{
  label:string;placeholder:string;value:string;onChange:(value:string)=>void;id?:string
}){
  const generated=useId();const fieldId=id||generated;
  return <div className="filter-group artico-search-field"><label htmlFor={fieldId}>{t(label)}</label>
    <div className="artico-search-input"><Symbol name="search"/><input id={fieldId} type="search" value={value} placeholder={t(placeholder)} onChange={e=>onChange(e.target.value)}/></div>
  </div>
}

/** The selection is explicit, including for keyboard and assistive technology. */
export function StatusFilter({value,onChange,options}:{value:string;onChange:(value:string)=>void;options:readonly (readonly [string,string])[]}){
  const id=useId();
  return <div className="org-filter-group artico-status-filter"><span id={id}>{t('Estado')}</span><div className="org-segment" role="group" aria-labelledby={id}>
    {options.map(([key,label])=><button key={key} type="button" className={value===key?'selected':''} aria-pressed={value===key} onClick={()=>onChange(key)}>{t(label)}</button>)}
  </div></div>
}

/** At mobile/tablet size the same controlled filters move into a native bottom sheet. */
export function ResponsiveFilters({children,className='artico-filters',label='Filtros',active=false}:{
  children:ReactNode;className?:string;label?:string;active?:boolean
}){
  const [small,setSmall]=useState(()=>matchMedia('(max-width: 820px)').matches);
  const [open,setOpen]=useState(false);const dialog=useRef<HTMLDialogElement>(null);const titleId=useId();
  useEffect(()=>{const media=matchMedia('(max-width: 820px)');const update=()=>{setSmall(media.matches);setOpen(false)};media.addEventListener('change',update);return()=>media.removeEventListener('change',update)},[]);
  useEffect(()=>{const d=dialog.current;if(!d)return;if(open&&small&&!d.open)d.showModal();else if(!open&&d.open){d.close()}},[open,small]);
  if(!small)return <section className={className} aria-label={t(label)}>{children}</section>;
  return <div className="artico-filter-mobile"><ArticoButton className="artico-filter-trigger" icon="tune" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>{t(label)}{active&&<span className="artico-filter-active" aria-label={t('Filtros activos')}>•</span>}</ArticoButton>
    <dialog ref={dialog} className="artico-filter-sheet" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();setOpen(false)}} onClick={e=>{if(e.target===dialog.current)setOpen(false)}}>
      <header><h2 id={titleId}>{t(label)}</h2><button type="button" className="artico-icon-button" aria-label={t('Cerrar diálogo')} onClick={()=>setOpen(false)}><Symbol name="close"/></button></header>
      <div className={className}>{children}</div>
      <footer><ArticoButton variant="primary" onClick={()=>setOpen(false)}>{t('Ver resultados')}</ArticoButton></footer>
    </dialog>
  </div>
}
