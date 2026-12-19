import {useEffect,useRef,useState,type ReactNode} from 'react';

/** Expose a focusable, named scroll region only while its table is wider than its viewport. */
export function EntryScrollTable({labelledBy,children}:{labelledBy:string;children:ReactNode}){
  const region=useRef<HTMLDivElement>(null);
  const [scrollable,setScrollable]=useState(false);
  useEffect(()=>{
    const node=region.current;
    if(!node)return;
    const measure=()=>setScrollable(node.scrollWidth>node.clientWidth);
    measure();
    if(typeof ResizeObserver==='undefined'){
      window.addEventListener('resize',measure);
      return ()=>window.removeEventListener('resize',measure);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    const table=node.querySelector('table');
    if(table)observer.observe(table);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={region} className="artico-table entry-table entry-flat" role={scrollable?'region':undefined}
    aria-labelledby={scrollable?labelledBy:undefined} tabIndex={scrollable?0:undefined}>
    {children}
  </div>;
}
