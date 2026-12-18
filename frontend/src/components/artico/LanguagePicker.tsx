import {useEffect,useId,useRef,useState} from 'react';
import {getLocale,setLocale,t,useLocale,type Locale} from '../../i18n';
const options=[{id:'es',label:'ES · Español',short:'ES'},{id:'en',label:'EN · English',short:'EN'}] as const;
const Icon=({name}:{name:string})=><span aria-hidden="true" className="material-symbols-outlined">{name}</span>;
export function LanguagePicker(){
 const locale=useLocale();const [open,setOpen]=useState(false);
 const id=useId();const root=useRef<HTMLDivElement>(null);const trigger=useRef<HTMLButtonElement>(null);const items=useRef<(HTMLButtonElement|null)[]>([]);
 const current=options.find(x=>x.id===locale)!;
 useEffect(()=>{
  if(!open)return;items.current[options.findIndex(x=>x.id===getLocale())]?.focus();
  const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};
  document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);
 },[open]);
 const close=()=>{setOpen(false);trigger.current?.focus()};
 const choose=(value:Locale)=>{setLocale(value);close()};
 return <><div className="artico-lang-picker" ref={root} onKeyDown={e=>{
  if(e.key==='Escape'&&open){e.preventDefault();close()}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();if(!open){setOpen(true);return}
   const i=items.current.findIndex(n=>n===document.activeElement);const next=e.key==='Home'?0:e.key==='End'?options.length-1:(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;
   items.current[next]?.focus();
  }
 }}>
  <button type="button" className="artico-lang-trigger" ref={trigger} aria-label={current.label+' — '+t('Seleccionar idioma')} aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(v=>!v)}>
   <Icon name="language"/><span className="lang-full">{current.label}</span><span className="lang-short" aria-hidden="true">{current.short}</span><Icon name="keyboard_arrow_down"/>
  </button>
  {open&&<div className="artico-lang-menu" id={id} role="listbox" aria-label={t('Opciones de idioma')}>
   {options.map((option,i)=><button key={option.id} type="button" role="option" aria-selected={locale===option.id} ref={el=>{items.current[i]=el}} onClick={()=>choose(option.id)}><span lang={option.id}>{option.label}</span>{locale===option.id&&<Icon name="check"/>}</button>)}
  </div>}
 </div><div className="artico-lang-mobile" role="group" aria-label={t("Seleccionar idioma")}>
 {options.map(option=><button key={option.id} type="button" lang={option.id} aria-label={option.label} aria-pressed={locale===option.id} onClick={()=>setLocale(option.id)}>{option.short}</button>)}
 </div></>
}
