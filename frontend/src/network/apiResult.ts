const invalidResult='La respuesta del servidor no se pudo leer. Consulta el estado antes de repetir la operación.';
const internalFailure='El servidor no pudo completar la solicitud. Consulta el estado y, si persiste, avisa al administrador.';
const accessDenied='Tu rol no permite esta operación. Consulta al administrador.';
const conflict='La información cambió o ya existe un registro equivalente. Actualiza la vista antes de continuar.';
const expired='Tu sesión expiró. Vuelve a iniciar sesión.';

/** Accept domain details from the API, never substitute raw proxy pages or parser exceptions. */
export async function apiResult<T>(response:Response, fallback:string):Promise<T>{
 if(response.status===401)throw new Error(expired);
 if(response.status>=500)throw new Error(internalFailure);
 if(response.status===204)return undefined as T;
 const json=response.headers.get('content-type')?.includes('json');
 let data:unknown;
 let valid=false;
 if(json){
  try{data=await response.json();valid=true}catch{/* Do not expose native parser diagnostics. */}
 }
 if(!response.ok){
  const detail=valid&&data&&typeof data==='object'&&'error' in data&&typeof data.error==='string'?data.error.trim():'';
  throw new Error(detail||(response.status===403?accessDenied:response.status===409?conflict:fallback));
 }
 if(!valid)throw new Error(invalidResult);
 return data as T;
}
