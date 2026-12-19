import {useState} from 'react';

/** Shared feedback: validate on blur, update already visited fields as they change,
 * and reveal every invalid field on submit. Validation rules stay outside the hook. */
export function useFieldValidation(errors:Partial<Record<string,string>>, idFor:(key:string)=>string){
  const [touched,setTouched]=useState<Set<string>>(()=>new Set());
  const [submitted,setSubmitted]=useState(false);
  const mark=(key:string)=>setTouched(old=>old.has(key)?old:new Set([...old,key]));
  const visible=(key:string)=>submitted||touched.has(key)?errors[key]:undefined;
  const bind=(key:string)=>({id:idFor(key),onBlur:()=>mark(key),'aria-invalid':Boolean(visible(key)),'aria-describedby':visible(key)?idFor(key)+'-error':undefined});
  const check=()=>{
    setSubmitted(true);
    const first=Object.keys(errors).find(key=>errors[key]);
    if(!first)return true;
    requestAnimationFrame(()=>document.getElementById(idFor(first))?.focus());
    return false;
  };
  const reset=()=>{setTouched(new Set());setSubmitted(false)};
  return {mark,visible,bind,check,reset};
}
