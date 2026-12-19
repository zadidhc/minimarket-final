/** RNF-02: solo base de ensayo descartable. El fallo de QA se inyecta tras escribir y antes del COMMIT. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getPrismaClient, disconnectPrismaClient } from '../../src/shared/infrastructure/prisma/prismaClient.js';
import { PrismaTransactionManager } from '../../src/shared/infrastructure/prisma/PrismaTransactionManager.js';
import type { TransactionPort } from '../../src/shared/application/ports/TransactionPort.js';
import type { AuthUser } from '../../src/modules/auth/domain/User.js';
import { StockReceiptService } from '../../src/modules/procurement/application/use-cases/StockReceiptService.js';
import { PrismaStockReceiptRepository } from '../../src/modules/procurement/infrastructure/persistence/PrismaStockReceiptRepository.js';
import { SaleService } from '../../src/modules/sales/application/use-cases/SaleService.js';
import { PrismaSaleRepository } from '../../src/modules/sales/infrastructure/persistence/PrismaSaleRepository.js';
import { TransferService } from '../../src/modules/transfers/application/TransferService.js';
import { PrismaTransfers } from '../../src/modules/transfers/infrastructure/PrismaTransfers.js';

assert.equal(process.env.MINIMARKET_QA_CONFIRM,'solo-base-aislada');
const url=new URL(process.env.DATABASE_URL??'postgresql://invalid');
assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.pathname==='/minimarket_demo');
const db=getPrismaClient(url.href);
const marker='qa_roll_'+randomUUID().slice(0,8);
type Id={id:string};
let injected=0;
const failure = new Error('QA: fallo antes del commit');
const real=new PrismaTransactionManager(db);
const rollback:TransactionPort={run:work=>real.run(async tx=>{await work(tx);injected++;throw failure})};
const transferDb=new Proxy(db,{
  get(target,property){
    if(property==='$transaction')return rollback.run;
    const v=Reflect.get(target,property);
    return typeof v==='function'?v.bind(target):v;
  },
});
const receiptRepo=new PrismaStockReceiptRepository(db), saleRepo=new PrismaSaleRepository(db);
const receipt=new StockReceiptService(receiptRepo,real), failedReceipt=new StockReceiptService(receiptRepo,rollback);
const sale=new SaleService(saleRepo,real), failedSale=new SaleService(saleRepo,rollback);
const transfer=new TransferService(new PrismaTransfers(db)), failedTransfer=new TransferService(new PrismaTransfers(transferDb));
const only=async<T>(query:Promise<T[]>)=>{const rows=await query;assert.ok(rows[0]);return rows[0]};
try{
 const seed=await only(db.$queryRaw<{business:string;role:string;hash:string}[]>`
  SELECT b.business_id::text AS business,u.role_id::text AS role,u.password_hash AS hash FROM users u JOIN branches b ON b.id=u.branch_id WHERE u.username='admin'`);
 const branch=async(tag:string)=>(await only(db.$queryRaw<Id[]>`
  INSERT INTO branches(business_id,code,name,address) VALUES(${seed.business}::bigint,${marker+tag},${marker+tag},'Banco QA') RETURNING id::text`)).id;
 const origin=await branch('A'), destination=await branch('B');
 const person=(await only(db.$queryRaw<Id[]>`
  INSERT INTO users(branch_id,role_id,username,name,last_name,password_hash) VALUES(${origin}::bigint,${seed.role}::bigint,${marker},'Banco','QA',${seed.hash}) RETURNING id::text`)).id;
 const actor:AuthUser={id:person,branchId:origin,role:'ADMINISTRADOR',username:marker,fullName:'Banco QA',branchName:'Banco QA',permissions:['inventory:read','inventory:write','procurement:manage']};
 const product=(await only(db.$queryRaw<Id[]>`SELECT id::text FROM products WHERE tracks_expiration AND status='ACTIVO' ORDER BY id LIMIT 1`)).id;
 const supplier=(await only(db.$queryRaw<Id[]>`SELECT id::text FROM suppliers ORDER BY id LIMIT 1`)).id;
 const intake=(quantity:string,unitCost:string)=>({supplierId:supplier,items:[{productId:product,quantity,unitCost,batchCode:marker,expirationDate:'2099-12-31'}]});
 const opening=await receipt.create(actor,intake('12','3.00'));await receipt.confirm(actor,opening.id);
 const pending=await receipt.create(actor,intake('3','5.00'));
 const lot=(await only(db.$queryRaw<Id[]>`SELECT id::text FROM batches WHERE batch_code=${marker}`)).id;
 const box=(await only(db.$queryRaw<Id[]>`
   INSERT INTO cash_registers(branch_id,code,name) VALUES(${origin}::bigint,${marker},${marker}) RETURNING id::text`)).id;
 await db.$executeRaw`INSERT INTO cash_shifts(cash_register_id,user_id,opening_cash) VALUES(${box}::bigint,${person}::bigint,15)`;
 const series='B'+randomUUID().replaceAll('-','').slice(0,3).toUpperCase();
 await db.$executeRaw`INSERT INTO receipt_series(branch_id,receipt_type,series) VALUES(${origin}::bigint,'BOLETA',${series})`;
 const order=await sale.save(actor,null,{items:[{productId:product,quantity:'2'}]});
 const pay={receiptType:'BOLETA',itemIds:order.items.map(x=>x.id),
   payments:[{method:'EFECTIVO',amount:Number(order.total).toFixed(2),cashReceived:Number(order.total).toFixed(2)}]};
 const move=await transfer.save(actor,{originBranchId:origin,destinationBranchId:destination,reason:'Reposición QA',items:[{productId:product,batchId:lot,quantity:'4'}]});
 const state=async()=>(await only(db.$queryRaw<{snapshot:unknown}[]>`
  SELECT jsonb_build_object(
    'inventories',(SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM inventories i WHERE branch_id IN (${origin}::bigint,${destination}::bigint)),
    'lots',(SELECT jsonb_agg(to_jsonb(b) ORDER BY b.id) FROM batches b JOIN inventories i ON i.id=b.inventory_id WHERE i.branch_id IN (${origin}::bigint,${destination}::bigint)),
    'movement',(SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM inventory_movements m JOIN inventories i ON i.id=m.inventory_id WHERE i.branch_id IN (${origin}::bigint,${destination}::bigint)),
    'receipt',(SELECT to_jsonb(r) FROM stock_receipts r WHERE id=${pending.id}::bigint),
    'receiptItems',(SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM stock_receipt_items i WHERE stock_receipt_id=${pending.id}::bigint),
    'sale',(SELECT to_jsonb(s) FROM sales s WHERE id=${order.id}::bigint),
    'saleItems',(SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM sale_items i WHERE sale_id=${order.id}::bigint),
    'payments',(SELECT jsonb_agg(to_jsonb(p)) FROM payments p WHERE sale_id=${order.id}::bigint),
    'logical',(SELECT jsonb_agg(to_jsonb(r)) FROM receipts r WHERE sale_id=${order.id}::bigint),
    'documents',(SELECT jsonb_agg(to_jsonb(d)) FROM receipt_documents d JOIN receipts r ON r.id=d.receipt_id WHERE r.sale_id=${order.id}::bigint),
    'series',(SELECT last_number FROM receipt_series WHERE branch_id=${origin}::bigint AND receipt_type='BOLETA'),
    'transfer',(SELECT to_jsonb(t) FROM stock_transfers t WHERE id=${move.id}::bigint),
    'transferItems',(SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM stock_transfer_items i WHERE stock_transfer_id=${move.id}::bigint)
  ) AS snapshot`)).snapshot;
 const run=async(n:number,expectAbort:()=>Promise<unknown>)=>{
   const before=await state();
   for(let i=0;i<n;i++){
    const seen=injected;
    await assert.rejects(expectAbort(),error=>error===failure);
    assert.equal(injected,seen+1,'el caso debe llegar al punto de inyección después de escribir');
    assert.deepEqual(await state(),before,'la reversión conserva datos operativos antes de cada fallo');
   }
 };
 await run(34,()=>failedSale.confirm(actor,order.id,pay));
 await run(33,()=>failedReceipt.confirm(actor,pending.id));
 await run(16,()=>failedTransfer.action(actor,move.id,'dispatch'));
 await transfer.action(actor,move.id,'dispatch');
 await run(17,()=>failedTransfer.action(actor,move.id,'receive'));
 assert.equal(injected,100);
 console.log(JSON.stringify({forcedBeforeCommit:injected,partialChanges:0,sale:34,receipt:33,dispatch:16,receive:17,scope:'una clase de fallo al final de la transacción; no equivale a todos los fallos de red/infraestructura'},null,2));
}finally{await disconnectPrismaClient();}
