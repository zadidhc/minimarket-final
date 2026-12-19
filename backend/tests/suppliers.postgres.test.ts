import {randomInt} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {SupplierService} from '../src/modules/procurement/application/use-cases/SupplierService.js';
import {StockReceiptService} from '../src/modules/procurement/application/use-cases/StockReceiptService.js';
import {PrismaSupplierRepository} from '../src/modules/procurement/infrastructure/persistence/PrismaSupplierRepository.js';
import {PrismaStockReceiptRepository} from '../src/modules/procurement/infrastructure/persistence/PrismaStockReceiptRepository.js';
import {PrismaTransactionManager} from '../src/shared/infrastructure/prisma/PrismaTransactionManager.js';
import {disconnectPrismaClient,getPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';
import {ROLES,type AuthUser} from '../src/modules/auth/domain/User.js';

const url=process.env.RECEIPTS_IT_DATABASE_URL;
const uniqueRuc=()=>('20'+randomInt(100_000_000,999_999_999));
/** Uses an initialized disposable PostgreSQL DB (same fixture contract as receipt integration tests). */
describe.skipIf(!url)('RF-09 proveedores con PostgreSQL y Recepción',()=>{
  it('persiste, busca, rechaza duplicados concurrentes y conserva identificación cuando hay historia',async()=>{
    const db=getPrismaClient(url);
    const service=new SupplierService(new PrismaSupplierRepository(db));
    const receipts=new StockReceiptService(new PrismaStockReceiptRepository(db),new PrismaTransactionManager(db));
    const first=uniqueRuc(),next=uniqueRuc();
    const record={ruc:first,legalName:'SUP-IT Prueba %',representativeName:'Representante IT',phone:'987654321',email:'pruebas@example.invalid',address:'Dirección IT'};
    let id:string|undefined,receiptId:string|undefined,extraBusinessId:bigint|undefined;
    try {
      const actorDb=await db.users.findFirstOrThrow({where:{username:'almacenero'},select:{id:true,branch_id:true}});
      const actor:AuthUser={id:String(actorDb.id),branchId:String(actorDb.branch_id),username:'almacenero',fullName:'Almacenero',
        role:ROLES.ALMACENERO,branchName:'',permissions:['procurement:manage']};
      await service.assertScope(actor.branchId);
      const results=await Promise.allSettled([service.create(record),service.create(record)]);
      const accepted=results.find(r=>r.status==='fulfilled');
      expect(accepted).toBeDefined();
      id=accepted!.value.id;
      expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
      expect(results.find(r=>r.status==='rejected')).toMatchObject({reason:{statusCode:409}});
      expect(await service.list({q:first,page:1,pageSize:10})).toMatchObject({items:[{id,ruc:first,phone:'987654321'}],total:1});
      expect((await service.list({q:'SUP-IT Prueba %',page:1,pageSize:10})).items.find(p=>p.id===id)).toBeTruthy();
      expect(await service.update(id,{...record,ruc:next,phone:null})).toMatchObject({id,ruc:next,phone:null});
      expect(await db.suppliers.findUnique({where:{id:BigInt(id)}})).toMatchObject({ruc:next,legal_representative_name:record.representativeName});
      const options=await receipts.options(actor);
      expect(options.suppliers).toContainEqual({id,ruc:next,legalName:record.legalName});
      const product=options.products.find(p=>!p.tracksExpiration&&p.status==='ACTIVO')!;
      receiptId=(await receipts.create(actor,{supplierId:id,items:[{productId:product.id,quantity:1,unitCost:2}]})).id;
      await expect(service.update(id,{...record,ruc:first})).rejects.toMatchObject({statusCode:409});
      expect(await service.update(id,{...record,ruc:next,email:'nuevo@example.invalid'})).toMatchObject({id,ruc:next,hasReceipts:true,email:'nuevo@example.invalid'});
      expect(await receipts.get(actor,receiptId)).toMatchObject({supplierId:id,supplierRuc:next,status:'PENDIENTE'});
      const extra=await db.businesses.create({data:{trade_name:'Segundo negocio IT',legal_name:'Segundo negocio IT',ruc:uniqueRuc(),tax_regime:'GENERAL'}});
      extraBusinessId=extra.id;
      await expect(service.assertScope(actor.branchId)).rejects.toMatchObject({statusCode:403});
    } finally {
      if(extraBusinessId)await db.businesses.delete({where:{id:extraBusinessId}});
      if(receiptId){
        await db.stock_receipt_items.deleteMany({where:{stock_receipt_id:BigInt(receiptId)}});
        await db.stock_receipts.delete({where:{id:BigInt(receiptId)}});
      }
      if(id)await db.suppliers.delete({where:{id:BigInt(id)}});
      await disconnectPrismaClient();
    }
  });
});
