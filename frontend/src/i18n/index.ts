import {useSyncExternalStore} from 'react';
import messages from './en.json';
import {LocaleStrategyFactory,LocalizationService,isValidExchangeRate,type Locale,type DisplayCurrency} from './LocaleFormattingStrategy';
export type {Locale,DisplayCurrency} from './LocaleFormattingStrategy';
const key='minimarket.locale';
function initial():Locale{try{return localStorage.getItem(key)==='en'?'en':'es'}catch{return 'es'}}
let locale:Locale=initial();
const localization=new LocalizationService(LocaleStrategyFactory.create(locale));
const listeners=new Set<()=>void>();
const currencyKey='minimarket.currencyReference.v1';
type CurrencyPreference={readonly currency:DisplayCurrency;readonly rate:number|null};
function initialCurrency():CurrencyPreference{
  try{
    const saved=JSON.parse(localStorage.getItem(currencyKey)||'null');
    const rate=isValidExchangeRate(saved?.rate)?saved.rate:null;
    return {currency:saved?.currency==='USD'&&rate!==null?'USD':'PEN',rate};
  }catch{return {currency:'PEN',rate:null}}
}
let currencyPreference:CurrencyPreference=initialCurrency();
const currencyListeners=new Set<()=>void>();
const getCurrencyPreference=()=>currencyPreference;
function subscribeCurrency(fn:()=>void){currencyListeners.add(fn);return()=>{currencyListeners.delete(fn)}}
export function useCurrencyPreference(){return useSyncExternalStore(subscribeCurrency,getCurrencyPreference,getCurrencyPreference)}
export const getDisplayCurrency=()=>currencyPreference.currency;
export function setCurrencyPreference(currency:DisplayCurrency,rate:number|null=currencyPreference.rate){
  if(currency==='USD'&&!isValidExchangeRate(rate))return false;
  currencyPreference={currency,rate:isValidExchangeRate(rate)?rate:null};
  try{localStorage.setItem(currencyKey,JSON.stringify(currencyPreference))}catch{/* optional persistence */}
  currencyListeners.forEach(fn=>fn());return true;
}
const dictionary:Record<string,string>=messages;
function apply(){document.documentElement.lang=localization.languageTag}
apply();
export function setLocale(next:Locale){
 if(next===locale)return;
 locale=next;localization.setStrategy(LocaleStrategyFactory.create(next));try{localStorage.setItem(key,next)}catch{/* optional persistence */}
 apply();listeners.forEach(fn=>fn());
}
export function getLocale(){return locale}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
export function useLocale(){return useSyncExternalStore(subscribe,getLocale,getLocale)}
/** Translate interface copy only. Business names, identifiers and user-entered values remain intact. */
export function t(value:string):string {
 if(locale==='es'||!value)return value;
 if(Object.hasOwn(dictionary,value))return dictionary[value]!;
 const patterns:[RegExp,(m:RegExpMatchArray)=>string][]=[
  [/^¡Hola, (.+)!$/,m=>'Hello, '+m[1]+'!'],
  [/^Todas las sucursales \((\d+)\)$/,m=>'All branches ('+m[1]+')'],
  [/^Estado de (.+)$/,m=>'Status of '+m[1]],
  [/^Editar (.+)$/,m=>'Edit '+m[1]],
  [/^Información: (.+)$/,m=>'Information: '+t(m[1]!)],
  [/^Fotografía de (.+)$/,m=>'Photo of '+m[1]],
  [/^Logo de (.+)$/,m=>'Logo of '+m[1]],
  [/^Producto «(.+)» reactivado correctamente\.$/,m=>'Product “'+m[1]+'” reactivated successfully.'],
  [/^Producto «(.+)» desactivado correctamente\.$/,m=>'Product “'+m[1]+'” deactivated successfully.'],
  [/^Producto «(.+)» \((.+)\) (registrado|actualizado) correctamente\.$/,m=>'Product “'+m[1]+'” ('+m[2]+') '+(m[3]==='registrado'?'created':'updated')+' successfully.'],
  [/^La sucursal «(.+)» quedará inactiva\. Se conservará su historial\.$/,m=>'Branch “'+m[1]+'” will become inactive. Its history will be preserved.'],
  [/^No se pudo completar la operación \(HTTP (\d+)\)\.$/,m=>'Could not complete the operation (HTTP '+m[1]+').'],
  [/^Entrada (ENT-\d{4}-\d+) guardada como PENDIENTE\. El stock no cambia hasta confirmarla\.$/,m=>'Entry '+m[1]+' saved as PENDING. Stock does not change until it is confirmed.']
 ];
 for(const [pattern,format] of patterns){const match=value.match(pattern);if(match)return format(match)}
 return value;
}
export const localDateLocale=()=>localization.regionalTag;
const numeric=(value:unknown):number|null=>value==null||value===''?null:Number.isFinite(Number(value))?Number(value):null;
export function formatCurrency(value:unknown,fractionDigits=2):string{const n=numeric(value);return n===null?'—':currencyPreference.currency==='USD'&&currencyPreference.rate!==null?localization.formatReferenceCurrency(n,currencyPreference.rate,fractionDigits):localization.formatCurrency(n,fractionDigits)}
export function formatNumber(value:unknown,options?:Intl.NumberFormatOptions):string{const n=numeric(value);return n===null?'—':localization.formatNumber(n,options)}
export const formatCount=(value:number,singular:string,plural:string):string=>localization.formatCount(value,t(singular),t(plural));
export const formatDate=(value:Date,options?:Intl.DateTimeFormatOptions)=>localization.formatDate(value,options);
export const formatCalendarDate=(value:unknown)=>localization.formatCalendarDate(String(value??''));
export const formatBusinessTimestamp=(value:unknown)=>localization.formatBusinessTimestamp(String(value??''));
