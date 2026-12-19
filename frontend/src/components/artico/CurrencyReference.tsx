import {FormField} from '../ui/FormComponents';
import {useFieldValidation} from './useFieldValidation';
import {useEffect,useId,useRef,useState} from 'react';
import {formatNumber,setCurrencyPreference,t,useCurrencyPreference} from '../../i18n';
import {isValidExchangeRate} from '../../i18n/LocaleFormattingStrategy';

/** Independent display preference; never writes monetary amounts to the database. */
export function CurrencyReference(){
 const preference=useCurrencyPreference();
 const [open,setOpen]=useState(false);
 const [rate,setRate]=useState('');
 const trigger=useRef<HTMLButtonElement>(null);
 const input=useRef<HTMLInputElement>(null);
 const id=useId();
 const validation=useFieldValidation({rate:isValidExchangeRate(Number(rate.trim().replace(',','.')))?undefined:"Ingresa un tipo de cambio válido mayor que cero."},()=>id+"-rate");
 useEffect(()=>{if(open)input.current?.focus()},[open]);
 const close=()=>{setOpen(false);validation.reset();requestAnimationFrame(()=>trigger.current?.focus())};
 const toggle=()=>{
  if(open){close();return}
  setRate(preference.rate===null?'':String(preference.rate));
  validation.reset();setOpen(true);
 };
 return <section className="currency-reference" aria-label={t("Moneda de visualización")}>
  <div className="currency-reference-bar">
   {preference.currency==='USD'&&preference.rate!==null&&
    <p className="currency-reference-note" role="status">
     <strong>{t("USD referencial")}</strong> · 1 USD = {formatNumber(preference.rate,{maximumFractionDigits:6})} PEN
     <small>{t("Conversión informativa; las operaciones y el CSV se mantienen en PEN.")}</small>
    </p>}
   <button className="artico-btn artico-btn--secondary currency-reference-trigger" type="button" ref={trigger} aria-label={t("Moneda de visualización")+': '+preference.currency} aria-expanded={open} aria-controls={open?id:undefined} onClick={toggle}>
    <span className="material-symbols-outlined" aria-hidden="true">currency_exchange</span> {preference.currency}
    <span className="material-symbols-outlined" aria-hidden="true">expand_more</span>
   </button>
  </div>
  {open&&<form className="currency-reference-panel" id={id} noValidate onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();close()}}} onSubmit={event=>{
   event.preventDefault();
   const value=Number(rate.trim().replace(',','.'));
   if(!validation.check())return
   setCurrencyPreference('USD',value);close();
  }}>
   <div className="currency-reference-header"><strong>{t("Tipo de cambio referencial")}</strong><button type="button" className="artico-icon-button" aria-label={t("Cerrar")} onClick={close}><span className="material-symbols-outlined" aria-hidden="true">close</span></button></div>
   <p>{t("Introduce una tasa de referencia manual. No es una cotización en tiempo real.")}</p>
   <FormField id={id+'-rate'} label="Tipo de cambio manual (PEN por 1 USD)" required error={validation.visible('rate')}>
    <input {...validation.bind('rate')} ref={input} inputMode="decimal" type="text" value={rate} onChange={event=>setRate(event.target.value)}/>
   </FormField>
   <div className="currency-reference-actions"><button type="button" className="artico-btn artico-btn--secondary" onClick={()=>{setCurrencyPreference('PEN');close()}}>{t("Ver soles")}</button><button type="submit" className="artico-btn artico-btn--primary">{t("Aplicar USD")}</button></div>
  </form>}
 </section>;
}
