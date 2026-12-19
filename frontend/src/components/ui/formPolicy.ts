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
