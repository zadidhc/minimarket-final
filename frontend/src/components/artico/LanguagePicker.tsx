import {useEffect,useId,useRef,useState} from 'react';
import {getLocale,setLocale,t,useLocale,type Locale} from '../../i18n';
const options=[{id:'es',label:'ES · Español',short:'ES'},{id:'en',label:'EN · English',short:'EN'}] as const;
const Icon=({name}:{name:'language'|'keyboard_arrow_down'|'check'})=><svg
 className="artico-lang-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
 strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
  {name==='language'?<><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><ellipse cx="12" cy="12" rx="4" ry="9"/></>
    :name==='keyboard_arrow_down'?<path d="m7 10 5 5 5-5"/>:<path d="m6 12 4 4 8-8"/>}
 </svg>;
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
 return <div className="artico-lang-picker" ref={root} onBlur={e=>{
  if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);
 }} onKeyDown={e=>{
  if(e.key==='Escape'&&open){e.preventDefault();close()}
  // The trigger is the only tab stop in the picker. Shift+Tab returns to it;
  // forward Tab follows the page order and the blur handler dismisses the list.
  if(e.key==='Tab'&&e.shiftKey&&open&&e.target!==trigger.current){e.preventDefault();close();return}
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
   {options.map((option,i)=><button key={option.id} type="button" role="option" tabIndex={-1} aria-selected={locale===option.id} ref={el=>{items.current[i]=el}} onClick={()=>choose(option.id)}><span lang={option.id}>{option.label}</span>{locale===option.id&&<Icon name="check"/>}</button>)}
  </div>}
 </div>
}
