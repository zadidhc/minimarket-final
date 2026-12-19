export function productImageUrl(value?:string|null):string|null {
 if(!value||!/^https?:\/\//i.test(value.trim()))return null;
 try {
  const url=new URL(value.trim());
  return (url.protocol==='https:'||url.protocol==='http:')&&!url.username&&!url.password?url.href:null;
 } catch { return null }
}

export function stockTone(availability?:{stock:string;low:boolean}) {
 if(!availability?.stock.trim()||!Number.isFinite(Number(availability.stock)))return 'unknown';
 return Number(availability.stock)<=0?'none':availability.low?'low':'available';
}
