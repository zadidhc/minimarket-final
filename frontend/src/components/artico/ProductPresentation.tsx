import {useState} from 'react';
import {t,formatCurrency} from '../../i18n';
import {Symbol} from './ArticoShell';
import {hasActivePromotion} from './saleSelectionPolicy';

export type CatalogPresentation={name:string;code:string;barcode?:string|null;imageUrl?:string|null;salePrice:number;promotionalPrice?:number|null;promotionStartAt?:string|null;promotionEndAt?:string|null};
export function ProductPhoto({url,name,preview=false}:{url:string|null|undefined;name:string;preview?:boolean}){
 const [failed,setFailed]=useState(false);
 const link=(url??'').trim();
 const valid=/^https?:\/\/\S+/i.test(link);
 const visible=valid&&!failed;
 return <div className={`product-photo${preview?' product-photo-preview':''}${visible?'':' product-photo-empty'}`}>
  {visible?<img src={link} alt={t(`Fotografía de ${name||'producto'}`)} loading={preview?'eager':'lazy'} onError={()=>setFailed(true)}/>:
   <span className="product-photo-fallback" aria-hidden="true">▧</span>}
  {preview&&!visible&&<span className="product-photo-message" role="status">{t(valid?'No se pudo cargar esta imagen. Comprueba que sea un enlace directo y público.':'Escribe una dirección http:// o https:// de imagen.')}</span>}
 </div>;
}

/** The UI labels identifiers, while leaving the actual catalog values untouched. */
export function ProductIdentifiers({code,barcode}:{code?:string|null;barcode?:string|null}){
  return <>
    {code&&<div className="muted barcode-label">{t('Código interno')}: <span className="code-text">{code}</span></div>}
    {barcode&&<div className="muted barcode-label">{t('Código de barras')}: <span className="code-text">{barcode}</span></div>}
  </>;
}

/** Same product presentation in admin, warehouse and checkout. */
export function ProductIdentity({product:p,showCode=false}:{product:CatalogPresentation;showCode?:boolean}){
 return <div className="product-identity">{p.imageUrl&&<ProductPhoto key={p.imageUrl} url={p.imageUrl} name={p.name}/>}<div className="product-identity-text"><strong className="product-name">{p.name}</strong><ProductIdentifiers code={showCode?p.code:null} barcode={p.barcode}/></div></div>;
}
export function ProductPrice({product:p}:{product:CatalogPresentation}){
 const promo=hasActivePromotion(p);
 return <div className="shared-product-price"><strong className={promo?'old-price':''}>{formatCurrency(p.salePrice)}</strong>{promo&&<div className="offer-price"><Symbol name="sell"/>{formatCurrency(p.promotionalPrice!)}</div>}</div>;
}
export function unitLabel(unit:string){return ({NIU:t('un.'),KGM:'kg',GRM:'g',LTR:'L',MLT:'mL'} as Record<string,string>)[unit]??unit}
