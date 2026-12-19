import type {AuthUser} from '../../auth/domain/User.js';
import {expectedVersion,inventoryId,movementInput,planMovement,type Plan,type Request,type Snapshot,type Version} from '../domain/InventoryMovement.js';

export type InventoryControlScope={branchId:string;actorId:string};
export type CatalogItem={id:string;code:string;name:string};
export type HistoryItem={id:string;occurredAt:string;actor:string;type:string;reason:string;quantity:string;unitCost:string;batchCode:string|null;expirationDate:string|null};
export type InventoryControlDetails = {snapshot:Snapshot;history:HistoryItem[];next:string|null};
export interface InventoryControlPort {
  catalog(scope:InventoryControlScope,q:string):Promise<CatalogItem[]>;
  snapshot(scope:InventoryControlScope,id:string):Promise<Snapshot>;
  detail(scope:InventoryControlScope,id:string,cursor:string|null):Promise<InventoryControlDetails>;
  apply(scope:InventoryControlScope,input:Request,expected:Version):Promise<{plan:Plan;movementIds:string[]}>;
}
const scope=(user:AuthUser):InventoryControlScope=>({branchId:inventoryId(user.branchId),actorId:inventoryId(user.id)});
export class InventoryControlService {
  constructor(private readonly port:InventoryControlPort){}
  async catalog(user:AuthUser,q:string){return this.port.catalog(scope(user),q.trim().slice(0,80));}
  async detail(user:AuthUser,id:string,before?:string){return this.port.detail(scope(user),inventoryId(id),before?inventoryId(before):null);}
  async preview(user:AuthUser,raw:unknown){
    const input=movementInput(raw);
    return planMovement(await this.port.snapshot(scope(user),input.productId),input);
  }
  async apply(user:AuthUser,raw:unknown){return this.port.apply(scope(user),movementInput(raw),expectedVersion(raw));}
}
