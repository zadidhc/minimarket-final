import {isValidPhone,isValidEmail,PHONE_FORMAT_MESSAGE,EMAIL_FORMAT_MESSAGE} from '../../../shared/validation/contactValidation.js';
import type { AuthUser } from '../../auth/domain/User.js';
import { OrganizationError } from '../domain/OrganizationError.js';

export type BusinessInput={trade_name:string;legal_name:string;ruc:string;phone:string|null;email:string|null;tax_address:string|null;tax_regime:string;logo_url?:string|null};
export type BranchInput={code:string;name:string;address:string;phone:string|null;ubigeo_code:string|null;establishment_code:string|null;tax_configuration:string};
export type Row=Record<string,unknown>;
export interface OrganizationRepository {
  business(actor:AuthUser):Promise<Row>;
  updateBusiness(actor:AuthUser,data:BusinessInput):Promise<Row>;
  branches(actor:AuthUser):Promise<Row[]>;
  geography(actor:AuthUser):Promise<Row>;
  saveBranch(actor:AuthUser,id:string|null,data:BranchInput):Promise<Row>;
  setBranchStatus(actor:AuthUser,id:string,status:string):Promise<Row>;
  deleteBranch(actor:AuthUser,id:string):Promise<{id:string}>;
}
const invalid=(message:string):never=>{throw new OrganizationError('invalid',message)};
function object(raw:unknown):Row{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid('Datos de formulario inválidos.');
  return raw as Row;
}
function field(r:Row,key:string,label:string,max:number,required=false):string {
  const raw=r[key];if(raw==null&&!required)return '';
  if(typeof raw!=='string')return invalid(label+' inválido.');
  const v=raw.trim();if(required&&!v)return invalid('Completa '+label+'.');
  if(v.length>max)return invalid(label+' supera '+max+' caracteres.');
  return v;
}
const phone=(r:Row)=>{const v=field(r,'phone','el teléfono',15);if(!isValidPhone(v))invalid(PHONE_FORMAT_MESSAGE);return v||null};
export function validateLogo(value:unknown):string|null {
  if(value===null)return null;
  if(typeof value!=='string'||value.length>525000)return invalid('El logotipo debe pesar como máximo 384 KB.');
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)return invalid('Usa una imagen PNG, JPEG o WebP.');
  const bytes=Buffer.from(match[2]!,'base64');if(bytes.length>384*1024||bytes.length<12||bytes.toString('base64')!==match[2])return invalid('Imagen inválida o demasiado grande.');
  const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const webp=bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  if(!((match[1]==='png'&&png)||(match[1]==='jpeg'&&jpeg)||(match[1]==='webp'&&webp)))return invalid('El contenido del archivo no coincide con una imagen admitida.');
  return value;
}
export function validateBusiness(raw:unknown):BusinessInput {
  const r=object(raw);const ruc=field(r,'ruc','el RUC',11,true);if(!/^\d{11}$/.test(ruc))invalid('El RUC debe contener 11 dígitos.');
  const regime=field(r,'tax_regime','el régimen tributario',10,true);if(!['NRUS','RER','RMT','GENERAL'].includes(regime))invalid('Selecciona un régimen tributario válido.');
  const email=field(r,'email','el correo',150);if(!isValidEmail(email))invalid(EMAIL_FORMAT_MESSAGE);
  return {trade_name:field(r,'trade_name','el nombre comercial',150,true),legal_name:field(r,'legal_name','la razón social',200,true),ruc,phone:phone(r),email:email||null,tax_address:field(r,'tax_address','el domicilio fiscal',500)||null,tax_regime:regime,...(Object.hasOwn(r,'logo_url')?{logo_url:validateLogo(r.logo_url)}:{})};
}
export function validateBranch(raw:unknown):BranchInput {
  const r=object(raw);
  const ubigeo=field(r,'ubigeo_code','el ubigeo',6);if(ubigeo&&!/^\d{6}$/.test(ubigeo))invalid('El ubigeo debe tener 6 dígitos.');
  const establishment=field(r,'establishment_code','el establecimiento',4);if(establishment&&!/^\d{4}$/.test(establishment))invalid('El código de establecimiento debe tener 4 dígitos.');
  const tax=field(r,'tax_configuration','la configuración tributaria',40,true);if(!['GENERAL','AMAZONIA_CONDICIONAL'].includes(tax))invalid('Configuración tributaria inválida.');
  const code=field(r,'code','el código',30,true).toUpperCase();if(!/^[A-Z0-9_-]+$/.test(code))invalid('Usa letras, números, guiones o guiones bajos en el código.');
  return {code,name:field(r,'name','el nombre',120,true),address:field(r,'address','la dirección',500,true),phone:phone(r),ubigeo_code:ubigeo||null,establishment_code:establishment||null,tax_configuration:tax};
}
const validId=(id:string)=>{if(!/^\d{1,19}$/.test(id)||BigInt(id)<1n||BigInt(id)>9223372036854775807n)invalid('Sucursal inválida.');return id};
export class OrganizationService {
  constructor(private readonly repo:OrganizationRepository){}
  business(actor:AuthUser){return this.repo.business(actor)}
  updateBusiness(actor:AuthUser,raw:unknown){return this.repo.updateBusiness(actor,validateBusiness(raw))}
  branches(actor:AuthUser){return this.repo.branches(actor)}
  geography(actor:AuthUser){return this.repo.geography(actor)}
  saveBranch(actor:AuthUser,id:string|null,raw:unknown){return this.repo.saveBranch(actor,id===null?null:validId(id),validateBranch(raw))}
  deleteBranch(actor:AuthUser,id:string){return this.repo.deleteBranch(actor,validId(id))}
  setBranchStatus(actor:AuthUser,id:string,raw:unknown){const status=object(raw).status;if(status!=='ACTIVA'&&status!=='INACTIVA')return invalid('Estado inválido.');return this.repo.setBranchStatus(actor,validId(id),status)}
}
