// Pure presentation policy: each form still owns its domain rules.
export function fieldFeedback(id:string,error?:string,hint?:string){
  return error?{id:id+'-error',text:error,kind:'error' as const}:
    hint?{id:id+'-hint',text:hint,kind:'hint' as const}:undefined;
}
export type CrudRoute={kind:'list'|'new'|'other'}|{kind:'edit';id:string};
export function crudRoute(base:string,path:string):CrudRoute{
  if(path===base)return {kind:'list'};
  if(path===base+'/nuevo')return {kind:'new'};
  const prefix=base+'/editar/';
  if(path.startsWith(prefix)){
    const raw=path.slice(prefix.length);
    if(raw&&!raw.includes('/')){
      try{const id=decodeURIComponent(raw);if(id&&!id.includes('/'))return {kind:'edit',id}}catch{/* invalid path */}
    }
  }
  return {kind:'other'};
}
export const createPath=(base:string,id?:string)=>id?base+'/editar/'+encodeURIComponent(id):base+'/nuevo';

/** Read-only records use the same page convention as creation and editing. */
export function detailRouteId(base:string,path:string):string|null{
 const prefix=base+'/detalle/';
 if(!path.startsWith(prefix))return null;
 const id=path.slice(prefix.length);
 return /^\d+$/.test(id)?id:null;
}
export const detailPath=(base:string,id:string)=>base+'/detalle/'+encodeURIComponent(id);
