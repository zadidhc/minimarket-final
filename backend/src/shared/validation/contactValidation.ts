export const PHONE_FORMAT_MESSAGE='Ingresa un celular de 9 dígitos o un fijo con código de área. Ej.: 987654321, 062123456 o +51987654321.';
export const EMAIL_FORMAT_MESSAGE='Ingresa un correo válido. Ejemplo: usuario@dominio.com.';
/** Demo's Peru contact policy; optional blank, mobile or area-qualified landline. */
export function isValidPhone(value:string):boolean{
  const raw=value.trim();
  if(!raw)return true;
  if(raw.length>15||!/^[+\d -]+$/.test(raw))return false;
  const normalized=raw.replace(/[ -]/g,'');
  return /^(?:9\d{8}|0[1-9]\d{7}|\+51(?:9\d{8}|[1-8]\d{7}))$/.test(normalized);
}
export function isValidEmail(value:string):boolean{
  const raw=value.trim();
  if(!raw)return true;
  if(raw.length>150)return false;
  const [local,domain,...extra]=raw.split('@');
  if(extra.length||!local||!domain||local.length>64)return false;
  if(!/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local))return false;
  const labels=domain.split('.');
  return labels.length>=2&&labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))&&/^[a-z]{2,63}$/i.test(labels.at(-1)!);
}
