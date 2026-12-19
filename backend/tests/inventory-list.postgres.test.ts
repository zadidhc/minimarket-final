import {randomUUID} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {PrismaManagementReadRepository} from '../src/modules/organization/infrastructure/PrismaManagementReadRepository.js';
import {PrismaInventoryControl} from '../src/modules/inventory/infrastructure/PrismaInventoryControl.js';
import {disconnectPrismaClient,getPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';

const url=process.env.INVENTORY_IT_DATABASE_URL??process.env.RECEIPTS_IT_DATABASE_URL;
describe.skipIf(!url)('RF-06 consulta de existencias paginada',()=>{
  it('encuentra el producto posterior a 500, lo abre directo y mantiene separados los saldos por sucursal',async()=>{
    const db=getPrismaClient(url);
    const fixture='RF06-'+randomUUID().slice(0,8);
    const subject='ZZZZ '+fixture+' literal %_';
    const repo=new PrismaManagementReadRepository(db);
    const detail=new PrismaInventoryControl(db);
    let otherId:string|undefined;
    let products:string[]=[];
    try{
      const [actor]=await db.$queryRaw<{id:string;branchId:string;businessId:string}[]>`
        SELECT u.id::text,u.branch_id::text AS "branchId",b.business_id::text AS "businessId"
        FROM users u JOIN branches b ON b.id=u.branch_id WHERE u.username='almacenero'`;
      const [other]=await db.$queryRaw<{id:string}[]>`
        INSERT INTO branches(business_id,code,name,address) VALUES(${actor!.businessId}::bigint,${fixture},${fixture},'Prueba')
        RETURNING id::text`;
      otherId=other!.id;
      const created=await db.$queryRaw<{id:string}[]>`
        INSERT INTO products(category_id,code,name,sale_price)
        SELECT c.id,${fixture}||'-'||g.n,
          CASE WHEN g.n=511 THEN ${subject} ELSE 'AAAA '||${fixture}||'-'||lpad(g.n::text,3,'0') END,1
        FROM (SELECT id FROM categories ORDER BY id LIMIT 1) c CROSS JOIN generate_series(1,511) g(n)
        RETURNING id::text`;
      products=created.map(row=>row.id);
      const [product]=await db.$queryRaw<{id:string}[]>`SELECT id::text FROM products WHERE code=${fixture+'-511'}`;
      const productId=product!.id;
      await db.$executeRaw`INSERT INTO inventories(branch_id,product_id,quantity_on_hand,minimum_stock,average_unit_cost)
        VALUES(${actor!.branchId}::bigint,${productId}::bigint,7,7,2.5),(${otherId}::bigint,${productId}::bigint,11,4,3.5)`;
      expect(await repo.inventoryAvailability(actor!.branchId,[productId])).toEqual([{id:productId,stock:'7.000',low:true}]);
      expect(await repo.inventoryAvailability(otherId,[productId])).toEqual([{id:productId,stock:'11.000',low:false}]);
      expect((await repo.inventory(actor!.branchId)).some(item=>item.id===productId)).toBe(false);
      const late=await repo.inventoryPage(actor!.branchId,{q:fixture,page:21,pageSize:25});
      expect(late).toMatchObject({total:511});
      expect(late.items).toHaveLength(11);
      expect(late.items.at(-1)).toMatchObject({id:productId,name:subject,quantity:'7.000',minimum:'7.000'});
      expect(await repo.inventoryPage(actor!.branchId,{q:fixture,page:22,pageSize:25})).toEqual({items:[],total:511});
      expect(await repo.inventoryPage(actor!.branchId,{q:'literal %_',page:1,pageSize:25}))
        .toMatchObject({items:[{id:productId}],total:1});
      expect(await repo.inventoryPage(otherId,{q:fixture+'-511',page:1,pageSize:25}))
        .toMatchObject({items:[{id:productId,quantity:'11.000',minimum:'4.000'}],total:1});
      expect(await detail.detail(actor!,productId,null)).toMatchObject({
        snapshot:{productId,name:subject,category:expect.any(String),stock:'7.000',minimum:'7.000'},history:[],next:null,
      });
    }finally{
      if(products.length){
        await db.$executeRaw`DELETE FROM inventories WHERE product_id=ANY(${products}::text[]::bigint[])`;
        await db.$executeRaw`DELETE FROM products WHERE id=ANY(${products}::text[]::bigint[])`;
      }
      if(otherId)await db.$executeRaw`DELETE FROM branches WHERE id=${otherId}::bigint`;
      await disconnectPrismaClient();
    }
  });
});
