import {useSyncExternalStore} from 'react';
import messages from './en.json';
export type Locale='es'|'en';
const key='minimarket.locale';
function initial():Locale{try{return localStorage.getItem(key)==='en'?'en':'es'}catch{return 'es'}}
let locale:Locale=initial();
const listeners=new Set<()=>void>();
const dictionary:Record<string,string>=messages;
function apply(){document.documentElement.lang=locale==='en'?'en':'es-PE'}
apply();
export function setLocale(next:Locale){
 if(next===locale)return;
 locale=next;try{localStorage.setItem(key,next)}catch{/* optional persistence */}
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
  [/^No se pudo completar la operación \(HTTP (\d+)\)\.$/,m=>'Could not complete the operation (HTTP '+m[1]+').']
 ];
 for(const [pattern,format] of patterns){const match=value.match(pattern);if(match)return format(match)}
 return value;
}
export const localDateLocale=()=>locale==='en'?'en-PE':'es-PE';
