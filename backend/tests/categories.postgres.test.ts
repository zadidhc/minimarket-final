import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CatalogService } from '../src/modules/catalog/application/use-cases/CatalogService.js';
import { PrismaCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/PrismaCatalogRepository.js';
import { disconnectPrismaClient, getPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';

const url = process.env.MINIMARKET_IT_DATABASE_URL;
describe.skipIf(!url)('RF-05 categorías con PostgreSQL inicializado', () => {
  it('serializa duplicados y conserva ID, prefijo y correlativos después del cambio de nombre', async () => {
    const db = getPrismaClient(url);
    const svc = new CatalogService(new PrismaCatalogRepository(db));
    const suffix = randomUUID();
    const rows: bigint[] = [];
    try {
      expect(await svc.categories()).toEqual(expect.arrayContaining([
        expect.objectContaining({name:'Bebidas', codePrefix:'BEB'}),
        expect.objectContaining({name:'Snacks y Dulces', codePrefix:'SNK'}),
      ]));
      const concurrent = await Promise.allSettled([
        svc.createCategory({name:'Panadería '+suffix, description:'Descripción original'}),
        svc.createCategory({name:'PANADERÍA '+suffix, description:'Descripción original'}),
      ]);
      for (const entry of concurrent) if (entry.status === 'fulfilled') rows.push(BigInt(entry.value.id));
      expect(rows).toHaveLength(1);
      expect(concurrent.find(entry=>entry.status==='rejected')).toMatchObject({reason:{statusCode:409}});
      const id=String(rows[0]);
      const product=(name:string)=>svc.create({name,categoryId:id,unitOfMeasure:'NIU',salePrice:1,
        tracksExpiration:false,defaultVatAffectation:'GRAVADO'});
      const first=await product('Pan A '+suffix);
      await svc.updateCategory(id,{name:'Horno '+suffix,description:'Pan fresco'});
      const next=new CatalogService(new PrismaCatalogRepository(db));
      expect(await next.getCategory(id)).toEqual({id,name:'Horno '+suffix,description:'Pan fresco',codePrefix:'PAN'});
      expect(await next.get(first.id)).toMatchObject({id:first.id,categoryId:id,categoryName:'Horno '+suffix,code:first.code});
      const [second,third]=await Promise.all([product('Pan B '+suffix),product('Pan C '+suffix)]);
      const sequence=Number(first.code.slice(4));
      expect([second.code,third.code].map(code=>Number(code.slice(4))).sort((a,b)=>a-b)).toEqual([sequence+1,sequence+2]);
      expect([second.code,third.code].every(code=>code.startsWith('PAN-'))).toBe(true);
      expect(new Set([first.code,second.code,third.code]).size).toBe(3);
      expect(await db.categories.findUniqueOrThrow({where:{id:rows[0]!}})).toMatchObject({code_prefix:'PAN',description:'Pan fresco'});
    } finally {
      if(rows.length){
        await db.products.deleteMany({where:{category_id:{in:rows}}});
        await db.categories.deleteMany({where:{id:{in:rows}}});
      }
      await disconnectPrismaClient();
    }
  });
});
