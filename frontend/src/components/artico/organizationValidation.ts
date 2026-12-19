import {isValidPhone,isValidEmail,PHONE_FORMAT_MESSAGE,EMAIL_FORMAT_MESSAGE} from './contactValidation.ts';
type FormValues=Record<string,string|null|undefined>;
type Errors=Record<string,string>;
const text=(form:FormValues,key:string)=>(form[key]??'').trim();
function field(errors:Errors,form:FormValues,key:string,requiredMessage:string|null,max:number,format?:RegExp,formatMessage?:string){
  const value=text(form,key);
  if(!value){if(requiredMessage)errors[key]=requiredMessage;return}
  if(value.length>max)errors[key]='Se superó la longitud máxima permitida.';
  else if(format&&!format.test(value))errors[key]=formatMessage!;
}
const phone=(errors:Errors,form:FormValues)=>{if(!isValidPhone(text(form,'phone')))errors.phone=PHONE_FORMAT_MESSAGE;};
export function businessErrors(form:FormValues|null):Errors{
  const e:Errors={};if(!form)return e;
  field(e,form,'trade_name','Completa el nombre comercial.',150);
  field(e,form,'legal_name','Completa la razón social.',200);
  field(e,form,'ruc','Completa el RUC.',11,/^\d{11}$/,'El RUC debe contener 11 dígitos.');
  if(!['NRUS','RER','RMT','GENERAL'].includes(text(form,'tax_regime')))e.tax_regime='Selecciona un régimen tributario válido.';
  phone(e,form);
  if(!isValidEmail(text(form,'email')))e.email=EMAIL_FORMAT_MESSAGE;
  field(e,form,'tax_address',null,500);
  return e;
}
export function branchErrors(form:FormValues|null,department=''):Errors{
  const e:Errors={};if(!form)return e;
  field(e,form,'code','Completa el código.',30,/^[A-Za-z0-9_-]+$/,'Usa letras, números, guiones o guiones bajos en el código.');
  field(e,form,'establishment_code',null,4,/^\d{4}$/,'El código de establecimiento debe tener 4 dígitos.');
  field(e,form,'name','Completa el nombre de la sucursal.',120);
  field(e,form,'address','Completa la dirección.',500);
  phone(e,form);
  field(e,form,'ubigeo_code',department?'Completa el ubigeo o deja la ubicación vacía.':null,6,/^\d{6}$/,'El ubigeo debe tener 6 dígitos.');
  if(!['GENERAL','AMAZONIA_CONDICIONAL'].includes(text(form,'tax_configuration')))e.tax_configuration='Selecciona una configuración tributaria válida.';
  return e;
}
