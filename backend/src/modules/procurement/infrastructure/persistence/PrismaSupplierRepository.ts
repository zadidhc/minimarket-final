import type {PrismaClient} from '../../../../generated/prisma/client.js';
import type {SupplierFilters,SupplierRepository,SupplierUpdate} from '../../application/ports/SupplierRepository.js';
import type {Supplier,SupplierInput} from '../../domain/Supplier.js';

const select={
  id:true,ruc:true,legal_name:true,legal_representative_name:true,phone:true,email:true,address:true,
  _count:{select:{stock_receipts:true}},
} as const;
type Row={
  id:bigint;ruc:string;legal_name:string;legal_representative_name:string;phone:string|null;email:string|null;address:string|null;
  _count:{stock_receipts:number};
};
const map=(row:Row):Supplier=>({
  id:row.id.toString(),ruc:row.ruc,legalName:row.legal_name,representativeName:row.legal_representative_name,
  phone:row.phone,email:row.email,address:row.address,hasReceipts:row._count.stock_receipts>0,
});
const data=(input:SupplierInput)=>({
  ruc:input.ruc,legal_name:input.legalName,legal_representative_name:input.representativeName,
  phone:input.phone,email:input.email,address:input.address,
});
const unique=(error:unknown)=>Boolean(error&&typeof error==='object'&&'code' in error&&error.code==='P2002');

export class PrismaSupplierRepository implements SupplierRepository {
  constructor(private readonly db:PrismaClient) {}

  async isSingleBusinessForBranch(branchId:string):Promise<boolean> {
    const [row]=await this.db.$queryRaw<Array<{allowed:boolean}>>`
      SELECT (SELECT COUNT(*) FROM businesses)=1
        AND EXISTS(SELECT 1 FROM branches b JOIN businesses x ON x.id=b.business_id
          WHERE b.id=${BigInt(branchId)}) AS allowed`;
    return row?.allowed===true;
  }

  async list({q,page,pageSize}:SupplierFilters) {
    const literal=q.replace(/[\\%_]/g,char=>'\\'+char);
    const match={contains:literal,mode:'insensitive' as const};
    const where=q?{OR:[{ruc:match},{legal_name:match},{legal_representative_name:match}]}:{};
    const [items,total]=await this.db.$transaction([
      this.db.suppliers.findMany({where,select,orderBy:[{legal_name:'asc'},{id:'asc'}],skip:(page-1)*pageSize,take:pageSize}),
      this.db.suppliers.count({where}),
    ]);
    return {items:items.map(map),total};
  }

  async get(id:string) {
    const row=await this.db.suppliers.findUnique({where:{id:BigInt(id)},select});
    return row?map(row):null;
  }

  async create(input:SupplierInput) {
    try {
      return map(await this.db.suppliers.create({data:data(input),select}));
    } catch(error) {
      if(unique(error))return 'duplicate' as const;
      throw error;
    }
  }

  async update(id:string,input:SupplierInput):Promise<SupplierUpdate> {
    try {
      return await this.db.$transaction(async tx=>{
        const key=BigInt(id);
        // Synchronize with FK key-share locks from receipt creation before checking historical use.
        const [current]=await tx.$queryRaw<Array<{ruc:string}>>`
          SELECT ruc FROM suppliers WHERE id=${key} FOR UPDATE`;
        if(!current)return 'missing';
        if(current.ruc!==input.ruc&&await tx.stock_receipts.count({where:{supplier_id:key}})>0){
          return 'linked-ruc';
        }
        return map(await tx.suppliers.update({where:{id:key},data:data(input),select}));
      });
    } catch(error) {
      if(unique(error))return 'duplicate';
      throw error;
    }
  }
}
