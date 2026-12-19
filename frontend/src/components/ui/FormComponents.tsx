import {connection,useConnection} from '../../network/browserConnection';
import {cloneElement,isValidElement,useEffect,useRef,type ReactElement,type ReactNode} from 'react';
import {t} from '../../i18n';
import {ArticoButton,FieldHelp} from '../artico/Controls';
import {fieldFeedback} from './formPolicy';

type ControlAttributes={id:string;required:boolean;'aria-invalid':boolean;'aria-describedby'?:string};
type FieldProps={
  id:string;label:string;required?:boolean;help?:ReactNode;hint?:string;error?:string;full?:boolean;
  className?:string;children:ReactNode|((attributes:ControlAttributes)=>ReactNode);
};
/** One field structure: label, mandatory marker, optional contextual help and only one inline feedback message.
 * For grouped controls, the render callback explicitly associates the primary input with the description. */
export function FormField({id,label,required=false,help,hint,error,full=false,className='',children}:FieldProps){
  const feedback=fieldFeedback(id,error,hint);
  const attrs:ControlAttributes={id,required,'aria-invalid':Boolean(error),'aria-describedby':feedback?.id};
  const control=typeof children==='function'?children(attrs):
    isValidElement(children)&&typeof children.type==='string'&&['input','select','textarea'].includes(children.type)
      ?cloneElement(children as ReactElement<ControlAttributes>,attrs):children;
  return <div className={'standard-field'+(full?' standard-field-full':'')+(error?' standard-field-invalid':'')+(className?' '+className:'')}>
    <div className="artico-field-label"><label htmlFor={id}>{t(label)}{required&&<span className="required" aria-hidden="true"> *</span>}</label>{help&&<FieldHelp title={label}>{help}</FieldHelp>}</div>
    {control}
    {feedback&&<small className={feedback.kind==='error'?'standard-feedback standard-feedback-error':'standard-feedback standard-feedback-hint'} id={feedback.id} role={feedback.kind==='error'?'alert':undefined}>{t(feedback.text)}</small>}
  </div>;
}
export function FormPage({title,description,back,onBack,backLabel='Volver al listado',busy=false,children,className=''}:{
  title:string;description?:string;back?:boolean;onBack?:()=>void;backLabel?:string;busy?:boolean;children:ReactNode;className?:string;
}){
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{const frame=requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));return()=>cancelAnimationFrame(frame)},[title]);
  return <section className={'standard-form-page '+className}>
    {back&&<ArticoButton icon="arrow_back" className="standard-form-back" disabled={busy} onClick={onBack}>{t(backLabel)}</ArticoButton>}
    <header className="standard-form-heading"><h1 ref={heading} tabIndex={-1}>{t(title)}</h1>{description&&<p>{t(description)}</p>}</header>
    {children}
  </section>;
}
export function FormActions({onCancel,cancelLabel='Cancelar',submitLabel='Guardar cambios',busy=false,disabled=false,submitDisabled=false,readOnlySubmit=false,children,className=''}:{
  onCancel?:()=>void;cancelLabel?:string;submitLabel?:string;busy?:boolean;disabled?:boolean;submitDisabled?:boolean;readOnlySubmit?:boolean;children?:ReactNode;className?:string;
}){
  const route=typeof window==='undefined'?'':window.location.pathname.split('/')[1];
  const paths:Record<string,string>={productos:'/api/products',categorias:'/api/categories',inventario:'/api/workspace/inventory',
    usuarios:'/api/admin/users',sucursales:'/api/admin/branches',negocio:'/api/admin/business',cajas:'/api/admin/cash-registers',roles:'/api/admin/role-access',
    clientes:'/api/customers',proveedores:'/api/suppliers',entradas:'/api/stock-receipts',transferencias:'/api/stock-transfers',ventas:'/api/sales','turnos-caja':'/api/cash-shifts'};
  const {online}=useConnection();
  const suspended=readOnlySubmit?!online:connection.isSuspended(paths[route??'']??'/api/other');
  return <div className={'standard-form-actions '+className}>
    {children??<>
      {onCancel&&<ArticoButton onClick={onCancel} disabled={busy||disabled}>{t(cancelLabel)}</ArticoButton>}
      <ArticoButton variant="primary" type="submit" aria-busy={busy} disabled={busy||disabled||submitDisabled||suspended}>{t(busy?'Guardando…':submitLabel)}</ArticoButton>
    </>}
  </div>;
}
