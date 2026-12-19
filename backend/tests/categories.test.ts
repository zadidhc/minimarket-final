import { describe, expect, it } from 'vitest';
import { validateCategory, validateCategoryId } from '../src/modules/catalog/domain/Category.js';
import { CatalogService } from '../src/modules/catalog/application/use-cases/CatalogService.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';

describe('RF-05 gestión de categorías', () => {
  it('normaliza texto, admite descripción opcional y valida límites e identificadores', () => {
    expect(validateCategory({ name: '  Cafe\u0301 ', description: '  descripción  ' })).toEqual({ name: 'Café', description: 'descripción' });
    expect(validateCategory({ name: 'Café', description: '' })).toEqual({ name: 'Café', description: null });
    for (const input of [null, [], { name: true }, { name: ' ' }, { name: 'a'.repeat(101) }, { name: 'Café', description: 5 }, { name: 'Café', description: '\u0000' }, { name: 'Café', description: 'a'.repeat(501) }]) {
      expect(() => validateCategory(input)).toThrow();
    }
    for (const id of ['0', '-1', 'x', '9223372036854775808', '1'.repeat(50)]) expect(() => validateCategoryId(id)).toThrow();
  });

  it('renombra sin reclasificar productos ni cambiar su código o el prefijo de los nuevos', async () => {
    const svc = new CatalogService(new MemoryCatalogRepository());
    const category = await svc.createCategory({ name: 'Panadería', description: 'Panes' });
    const create = (name:string) => svc.create({ name, categoryId: category.id, unitOfMeasure:'NIU', salePrice:1,
      tracksExpiration:false, defaultVatAffectation:'GRAVADO' });
    const first = await create('Pan A');
    await expect(svc.createCategory({ name: 'panadería' })).rejects.toMatchObject({ statusCode:409 });
    await expect(svc.updateCategory(category.id, { name: 'Bebidas' })).rejects.toMatchObject({ statusCode:409 });
    await expect(svc.updateCategory('9999', { name: 'No existe' })).rejects.toMatchObject({ statusCode:404 });
    expect(await svc.updateCategory(category.id, { name:'Horno', description:'Pan recién hecho' }))
      .toEqual({ id:category.id, name:'Horno', description:'Pan recién hecho', codePrefix:'PAN' });
    expect(await svc.get(first.id)).toMatchObject({ id:first.id, categoryId:category.id, categoryName:'Horno', code:'PAN-001' });
    expect(await create('Pan B')).toMatchObject({ categoryId:category.id, categoryName:'Horno', code:'PAN-002' });
  });
});
