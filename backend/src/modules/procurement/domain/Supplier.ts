export type SupplierInput={
  ruc:string;
  legalName:string;
  representativeName:string;
  phone:string|null;
  email:string|null;
  address:string|null;
};

export type Supplier=SupplierInput & {id:string;hasReceipts:boolean};

export class SupplierError extends Error {
  constructor(message:string,public readonly statusCode=400) {
    super(message);
    this.name='SupplierError';
  }
}

export function supplierId(value:string):string {
  if(!/^[1-9]\d{0,17}$/.test(value))throw new SupplierError('Proveedor no encontrado.',404);
  return value;
}

function clean(value:unknown,max:number,error:string):string|null {
  if(value===undefined||value===null)return null;
  if(typeof value!=='string')throw new SupplierError(error);
  const text=value.trim();
  if(text.length>max||/\u0000/.test(text))throw new SupplierError(error);
  return text||null;
}

/** RF-09 and suppliers DDL: fiscal identity, commercial data and optional contact. */
export function validateSupplier(raw:unknown):SupplierInput {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new SupplierError('Datos del proveedor inválidos.');
  const body=raw as Record<string,unknown>;
  const ruc=clean(body.ruc,11,'Ingresa un RUC de 11 dígitos.');
  if(!ruc||!/^\d{11}$/.test(ruc))throw new SupplierError('Ingresa un RUC de 11 dígitos.');
  const legalName=clean(body.legalName,200,'Ingresa la razón social (hasta 200 caracteres).');
  if(!legalName)throw new SupplierError('Ingresa la razón social (hasta 200 caracteres).');
  const representativeName=clean(body.representativeName,160,'Ingresa el representante legal (hasta 160 caracteres).');
  if(!representativeName)throw new SupplierError('Ingresa el representante legal (hasta 160 caracteres).');
  const phone=clean(body.phone,15,'Ingresa un teléfono válido de hasta 15 caracteres.');
  if(phone&&(!/^\+?[\d ()-]+$/.test(phone)||phone.replace(/\D/g,'').length<7)){
    throw new SupplierError('Ingresa un teléfono válido de hasta 15 caracteres.');
  }
  const email=clean(body.email,150,'Ingresa un correo válido de hasta 150 caracteres.');
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new SupplierError('Ingresa un correo válido de hasta 150 caracteres.');
  const address=clean(body.address,500,'La dirección admite hasta 500 caracteres.');
  return {ruc,legalName,representativeName,phone,email,address};
}
