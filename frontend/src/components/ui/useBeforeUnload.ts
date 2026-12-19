import {createContext,useContext,useLayoutEffect,useRef,useEffect,type RefObject} from 'react';

/** Registration is shared across forms so navigation from the shell never silently discards a draft. */
export type DirtyForm={discard:()=>void};
export const DirtyFormContext=createContext<RefObject<DirtyForm|null>|null>(null);
export function useBeforeUnload(dirty:boolean,onDiscard?:()=>void){
  const registry=useContext(DirtyFormContext);
  const discardRef=useRef(onDiscard);
  discardRef.current=onDiscard;
  useLayoutEffect(()=>{
    if(!dirty||!registry)return;
    const entry={discard:()=>discardRef.current?.()};
    registry.current=entry;
    return()=>{if(registry.current===entry)registry.current=null};
  },[dirty,registry]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
}
