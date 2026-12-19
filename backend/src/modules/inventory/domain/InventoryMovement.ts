export const operations = {
  initial:{type:'ENTRADA',reason:'INVENTARIO_INICIAL'},
  count:{type:'AJUSTE',reason:'DIFERENCIA_CONTEO'},
  expired:{type:'SALIDA',reason:'MERMA_VENCIMIENTO'},
  damaged:{type:'SALIDA',reason:'MERMA_ROTURA'},
} as const;
export type Operation = keyof typeof operations;
type MovementType = (typeof operations)[Operation]['type'];
type MovementReason = (typeof operations)[Operation]['reason'];
export class InventoryError extends Error {
  constructor(readonly code: string, readonly statusCode = 422) {
    super(code);
    this.name='InventoryError';
  }
}
const invalid = (): never => {throw new InventoryError('INVENTORY_INVALID_INPUT');};
const invalidQuantity = (): never => {throw new InventoryError('INVENTORY_INVALID_QUANTITY');};
const obj = (value: unknown): Record<string, unknown> => value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : invalid();
const maxId = 9223372036854775807n;
export function inventoryId(value: unknown, allowZero = false): string {
  if (typeof value!=='string'||!(allowZero?/^(0|[1-9]\d{0,18})$/:/^[1-9]\d{0,18}$/).test(value)||BigInt(value)>maxId) return invalid();
  return value;
}
function scale(value: unknown, decimals: number, integerDigits: number, signed = false): bigint {
  if (typeof value!=='string') return invalidQuantity();
  const match=new RegExp('^'+(signed?'(-?)':'()')+'(\\d{1,'+integerDigits+'})(?:\\.(\\d{1,'+decimals+'}))?$').exec(value);
  if (!match) return invalidQuantity();
  return (match[1] ? -1n : 1n)*BigInt(match[2]!+(match[3]??'').padEnd(decimals,'0'));
}
const maxQty=9_999_999n;
export const quantity=(value: unknown)=>scale(value,3,4);
const cost=(value: unknown)=>scale(value,4,10);
const decimal=(n: bigint, places: number)=>{
  const digits=(n<0n?-n:n).toString().padStart(places+1,'0');
  return (n<0n?'-':'')+digits.slice(0,-places)+'.'+digits.slice(-places);
};
export const displayQuantity=(n: bigint)=>decimal(n,3);
const displayCost=(n: bigint)=>decimal(n,4);
function code(value: unknown): string {
  if(typeof value!=='string'||value.trim().length<1||value.trim().length>100)throw new InventoryError('INVENTORY_INVALID_LOT');
  return value.trim();
}
function date(value: unknown): string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000-'))throw new InventoryError('INVENTORY_INVALID_LOT');
  const parsed=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)throw new InventoryError('INVENTORY_INVALID_LOT');
  return value;
}
type InitialLine = {code:string; expirationDate:string; quantity: bigint};
type AdjustmentLine = {batchId:string|null; quantity:bigint};
export type Request = {productId:string} & (
  | {operation:'initial';unitCost:bigint;quantity:bigint|null;lots:InitialLine[]}
  | {operation:'count'|'expired'|'damaged';lines:AdjustmentLine[]}
);
export type Version={move:string;stock:string};
export function movementInput(raw: unknown): Request {
  const input=obj(raw), productId=inventoryId(input.productId);
  const operation=input.operation;
  if(operation==='initial'){
    const unitCost=cost(input.unitCost);
    const values=input.lots??[];
    if(!Array.isArray(values)||values.length>50)return invalid();
    const lines=values.map(row=>{
      const lot=obj(row);
      return {code:code(lot.code),expirationDate:date(lot.expirationDate),quantity:quantity(lot.quantity)};
    });
    return {productId,operation,unitCost,lots:lines,quantity:input.quantity==null?null:quantity(input.quantity)};
  }
  if(operation!=='count'&&operation!=='expired'&&operation!=='damaged')return invalid();
  if(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>50)return invalid();
  return {productId,operation,lines:input.lines.map(row=>{
    const item=obj(row);
    return {batchId:item.batchId==null?null:inventoryId(item.batchId),quantity:quantity(item.quantity)};
  })};
}
export function expectedVersion(raw: unknown): Version {
  const expected=obj(obj(raw).expected);
  return {move:inventoryId(expected.move,true),stock:displayQuantity(quantity(expected.stock))};
}
export type InventoryLot = {id:string;code:string;expirationDate:string;quantity:string};
export type Snapshot = {id:string|null;productId:string;code:string;name:string;category?:string;unitOfMeasure:string;tracked:boolean;active:boolean;
  stock:string;minimum:string;averageCost:string;today:string;lots:InventoryLot[];version:Version};
export type PlannedLine = {batchId:string|null;newBatch?:{code:string;expirationDate:string};before:string;after:string;movementQuantity:string};
export type Plan = {productId:string;operation:Operation;type:MovementType;reason:MovementReason;before:string;after:string;
  costBefore:string;costAfter:string;movementUnitCost:string;lines:PlannedLine[];expected:Version};
function checkedUnits(q: bigint, unit: string, allowZero = false) {
  if(q<0n||(!allowZero&&q===0n)||(unit==='NIU'&&q%1000n!==0n)) return invalidQuantity();
  return q;
}
export function planMovement(snapshot: Snapshot, input: Request): Plan {
  if(!snapshot.active)throw new InventoryError('INVENTORY_PRODUCT_UNAVAILABLE',409);
  const initial=input.operation==='initial', counted=input.operation==='count';
  const before=quantity(snapshot.stock), currentCost=cost(snapshot.averageCost);
  if(snapshot.tracked&&snapshot.lots.reduce((sum,l)=>sum+quantity(l.quantity),0n)!==before){
    // A physical count must not silently repair or hide preexisting unallocated balances.
    throw new InventoryError('INVENTORY_LOT_BALANCE_MISMATCH',409);
  }
  if(initial&&(before!==0n||snapshot.version.move!=='0'))throw new InventoryError('INVENTORY_ALREADY_INITIALIZED',409);
  if(!initial&&!snapshot.id)throw new InventoryError('INVENTORY_NOT_INITIALIZED',409);
  const keys=new Set<string>();
  let delta=0n;
  const lines:PlannedLine[]=[];
  const append=(batchId:string|null,old:bigint,next:bigint,newBatch?:PlannedLine['newBatch'])=>{
    if(next<0n)throw new InventoryError('INVENTORY_INSUFFICIENT_STOCK',409);
    if(next>maxQty)throw new InventoryError('INVENTORY_STOCK_LIMIT',409);
    const difference=next-old;
    if(difference===0n)return;
    delta+=difference;
    lines.push({batchId,...(newBatch?{newBatch}:{}),before:displayQuantity(old),after:displayQuantity(next),
      movementQuantity:displayQuantity(counted?difference:difference<0n?-difference:difference)});
  };
  if(input.operation==='initial'){
    if(snapshot.tracked){
      if(!input.lots.length||input.quantity!==null)throw new InventoryError('INVENTORY_INVALID_LOT');
      for(const lot of input.lots){
        const key=JSON.stringify([lot.code,lot.expirationDate]);
        if(keys.has(key))throw new InventoryError('INVENTORY_DUPLICATE_LOT');
        keys.add(key);
        const existing=snapshot.lots.find(l=>l.code===lot.code&&l.expirationDate===lot.expirationDate);
        append(existing?.id??null,0n,checkedUnits(lot.quantity,snapshot.unitOfMeasure),existing?undefined:{code:lot.code,expirationDate:lot.expirationDate});
      }
    }else{
      if(input.lots.length||input.quantity===null)throw new InventoryError('INVENTORY_INVALID_LOT');
      append(null,0n,checkedUnits(input.quantity,snapshot.unitOfMeasure));
    }
  }else{
    if(!snapshot.tracked&&input.lines.length!==1)throw new InventoryError('INVENTORY_INVALID_LOT');
    for(const inputLine of input.lines){
      const key=inputLine.batchId??'';
      if(keys.has(key))throw new InventoryError('INVENTORY_DUPLICATE_LOT');
      keys.add(key);
      const lot=key?snapshot.lots.find(l=>l.id===key):undefined;
      if((snapshot.tracked&&!lot)||(!snapshot.tracked&&key))throw new InventoryError('INVENTORY_INVALID_LOT');
      if(input.operation==='expired'&&(!lot||lot.expirationDate>=snapshot.today))throw new InventoryError('INVENTORY_LOT_NOT_EXPIRED',409);
      const old=lot?quantity(lot.quantity):before;
      const entered=checkedUnits(inputLine.quantity,snapshot.unitOfMeasure,counted);
      append(lot?.id??null,old,counted?entered:old-entered);
    }
  }
  const after=before+delta;
  if(after<0n)throw new InventoryError('INVENTORY_INSUFFICIENT_STOCK',409);
  if(after>maxQty)throw new InventoryError('INVENTORY_STOCK_LIMIT',409);
  if(!lines.length)throw new InventoryError('INVENTORY_NO_DIFFERENCE',409);
  const movementCost=input.operation==='initial'?input.unitCost:currentCost;
  return {productId:input.productId,operation:input.operation,...operations[input.operation],before:displayQuantity(before),
    after:displayQuantity(after),costBefore:displayCost(currentCost),costAfter:displayCost(movementCost),
    movementUnitCost:displayCost(movementCost),lines,expected:snapshot.version};
}
