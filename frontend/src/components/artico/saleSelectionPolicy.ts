export type SaleCatalogProduct={id:string;code:string;name:string;unitOfMeasure:string;categoryName:string;barcode?:string|null;imageUrl?:string|null;status:string;salePrice:number;promotionalPrice?:number|null;promotionStartAt?:string|null;promotionEndAt?:string|null};
/** Pricing shared by the catalog and the sale preparation view. */
export function hasActivePromotion(p:Pick<SaleCatalogProduct,'salePrice'|'promotionalPrice'|'promotionStartAt'|'promotionEndAt'>,now=Date.now()):boolean{
 const regular=Number(p.salePrice),promo=Number(p.promotionalPrice);
 const start=Date.parse(p.promotionStartAt??''),end=Date.parse(p.promotionEndAt??'');
 return Number.isFinite(regular)&&regular>0&&promo>0&&promo<=regular&&Math.abs(promo*100-Math.round(promo*100))<1e-6&&start<end&&start<=now&&now<=end;
}
export function effectivePriceCents(p:SaleCatalogProduct,now=Date.now()):number|null{
  if(p.status!=='ACTIVO')return null;
  const regular=Number(p.salePrice);
  if(!Number.isFinite(regular)||regular<=0||regular>9999.99||Math.abs(regular*100-Math.round(regular*100))>1e-6)return null;
  return Math.round((hasActivePromotion(p,now)?Number(p.promotionalPrice):regular)*100);
}
const CART_QUANTITY_MAX=9999.999;
const MILLI_PER_UNIT=1000;
export const CART_QUANTITY_MAX_MILLI=9_999_999;

/** A product added from the catalog and a cart increment follow the same quantity rule. */
export function cartIncreaseBlockReason(milli:number|null):'invalid'|'limit'|null{
  if(milli===null)return 'invalid';
  return milli+MILLI_PER_UNIT>CART_QUANTITY_MAX_MILLI?'limit':null;
}
export function quantityMilli(text:string,unit:string):number|null{
  const clean=text.trim().replace(',','.');
  if(!/^\d{1,4}(\.\d{1,3})?$/.test(clean))return null;
  const amount=Number(clean);
  if(!Number.isFinite(amount)||amount<=0||amount>CART_QUANTITY_MAX||(unit==='NIU'&&!Number.isInteger(amount)))return null;
  return Math.round(amount*MILLI_PER_UNIT);
}
export function lineCents(priceCents:number,milli:number):number{
  return Math.floor((priceCents*milli+500)/1000);
}

/** The first line for a measured product may be fractional if less than one full unit is vendible. */
export function catalogAddMilli(product:SaleCatalogProduct,stock:string|undefined,current:number):number{
 const available=stock===undefined?NaN:Math.round(Number(stock)*MILLI_PER_UNIT);
 if(product.unitOfMeasure==='NIU'||current>0||!Number.isFinite(available)||available<=0||available>=MILLI_PER_UNIT)return MILLI_PER_UNIT;
 const price=effectivePriceCents(product);
 return price!==null&&lineCents(price,available)>0?available:MILLI_PER_UNIT;
}

export type CartItem={product:SaleCatalogProduct;quantity:string;cents:number;regularCents:number};
type CartState={items:CartItem[];removed:{item:CartItem;index:number}|null};
type CartAction={type:'add';product:SaleCatalogProduct;milli?:number}|{type:'quantity';id:string;value:string}|{type:'step';id:string;delta:1|-1}|{type:'remove';id:string}|{type:'undo'|'dismiss'|'clear'}|{type:'restore';items:CartItem[]};
export const initialCart:CartState={items:[],removed:null};
const quantityText=(milli:number)=>String(milli/1000);
export function cartReducer(state:CartState,action:CartAction):CartState{
 switch(action.type){
  case 'add': {
   const p=action.product,cents=effectivePriceCents(p);
   if(cents===null)return state;
   const current=state.items.find(i=>i.product.id===p.id);
   const currentMilli=current?quantityMilli(current.quantity,p.unitOfMeasure):0;
   if(currentMilli===null||cartIncreaseBlockReason(currentMilli))return state;
   const added=action.milli??MILLI_PER_UNIT;
   if(!Number.isSafeInteger(added)||added<1||added>MILLI_PER_UNIT||(added!==MILLI_PER_UNIT&&(p.unitOfMeasure==='NIU'||currentMilli>0||lineCents(cents,added)<1)))return state;
   const item:CartItem={product:p,quantity:quantityText(currentMilli+added),cents,regularCents:Math.round(Number(p.salePrice)*100)};
   return {...state,removed:state.removed?.item.product.id===p.id?null:state.removed,items:current?state.items.map(i=>i.product.id===p.id?item:i):[...state.items,item]};
  }
  case 'quantity':return {...state,items:state.items.map(i=>i.product.id===action.id?{...i,quantity:action.value}:i)};
  case 'step':return {...state,items:state.items.map(i=>{
   if(i.product.id!==action.id)return i;
   const milli=quantityMilli(i.quantity,i.product.unitOfMeasure);
   if(milli===null||(action.delta===1&&cartIncreaseBlockReason(milli)))return i;
   const next=milli+MILLI_PER_UNIT*action.delta;
   return next>0?{...i,quantity:quantityText(next)}:i;
  })};
  case 'remove': {
   const index=state.items.findIndex(i=>i.product.id===action.id);
   if(index<0)return state;
   return {items:state.items.filter(i=>i.product.id!==action.id),removed:{item:state.items[index]!,index}};
  }
  case 'undo': {
   if(!state.removed)return state;
   const {item,index}=state.removed;
   if(state.items.some(i=>i.product.id===item.product.id))return {...state,removed:null};
   const items=[...state.items];items.splice(index,0,item);
   return {items,removed:null};
  }
  case 'dismiss':return {...state,removed:null};
  case 'clear':return initialCart;
  case 'restore':return {items:action.items,removed:null};
 }
}
export function cartSummary(items:CartItem[]){
 let valid=true,gross=0,total=0;
 for(const i of items){
  const milli=quantityMilli(i.quantity,i.product.unitOfMeasure);
  if(milli===null){valid=false;continue}
  gross+=lineCents(i.regularCents,milli);
  total+=lineCents(i.cents,milli);
 }
 return {valid,gross,total,discount:gross-total};
}
