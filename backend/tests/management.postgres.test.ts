import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPrismaClient, disconnectPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';
import { PrismaManagementReadRepository } from '../src/modules/organization/infrastructure/PrismaManagementReadRepository.js';

const url = process.env.RECEIPTS_IT_DATABASE_URL;
const integrated = url ? describe : describe.skip;

integrated('alerta de existencias en PostgreSQL aislado', () => {
  const code = 'QA-AL-' + randomUUID().slice(0, 8);
  let branchId: bigint;
  const ids: bigint[] = [];

  beforeAll(async () => {
    const db = getPrismaClient(url);
    branchId = (await db.branches.findFirstOrThrow({where:{code:'PRINCIPAL'},select:{id:true}})).id;
    const category = (await db.categories.findFirstOrThrow({select:{id:true}})).id;
    for (const [suffix, stock] of [['inferior', 9], ['igual', 10], ['superior', 11]] as const) {
      const product = await db.products.create({
        data:{category_id:category,code:code+'-'+suffix,name:code+' '+suffix,sale_price:'1.00'},
        select:{id:true},
      });
      ids.push(product.id);
      await db.inventories.create({data:{branch_id:branchId,product_id:product.id,quantity_on_hand:stock,minimum_stock:10}});
    }
  }, 20000);

  afterAll(async () => {
    if (ids.length) {
      const db = getPrismaClient(url);
      await db.inventories.deleteMany({where:{product_id:{in:ids}}});
      await db.products.deleteMany({where:{id:{in:ids}}});
    }
    await disconnectPrismaClient();
  });

  it('marca 9/10 y 10/10, y no marca 11/10', async () => {
    const overview = await new PrismaManagementReadRepository(getPrismaClient(url)).overview(String(branchId),String(branchId));
    const data=overview as {alerts?:Array<{type:string;detail:string}>};
    const stock = data.alerts?.filter(row=>row.type==='Stock'&&row.detail.includes(code)).map(row=>row.detail);
    expect(stock).toHaveLength(2);
    expect(stock?.some(x=>x.includes('inferior'))).toBe(true);
    expect(stock?.some(x=>x.includes('igual'))).toBe(true);
    expect(stock?.some(x=>x.includes('superior'))).toBe(false);
  });
});
