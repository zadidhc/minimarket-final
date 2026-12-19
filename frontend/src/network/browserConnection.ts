import {useSyncExternalStore} from 'react';
import {authHeader,loadSession} from '../auth/session';
import {ConnectivityGate} from './connectivity';

const storage=(()=>{try{return window.sessionStorage}catch{return undefined}})();
export const connection=new ConnectivityGate({
  request:(input,init)=>fetch(input,init),storage,owner:()=>String(loadSession()?.user.id??''),
  auth:authHeader,online:()=>typeof navigator==='undefined'||navigator.onLine,
});
export const apiFetch=(url:string,init?:RequestInit)=>connection.request(url,init);
export const useConnection=()=>useSyncExternalStore(connection.subscribe,connection.snapshot);
export function useWriteSuspended(path:string){
  useConnection();
  return connection.isSuspended(path);
}
