import { describe, expect, it } from 'vitest';
import { CatalogService } from '../src/modules/catalog/application/use-cases/CatalogService.js';
import {
  DomainError,
  formatProductCode,
  resolveCategoryCodePrefix,
  validateProduct,
  type ProductInput,
} from '../src/modules/catalog/domain/Product.js';
import { MemoryCatalogRepository } from '../src/modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';

function makeInput(overrides: Partial<ProductInput> = {}): ProductInput {
  return {
    categoryId: '1',
    name: 'Agua de Prueba 500 ml',
    description: 'Producto de prueba automatizada',
    barcode: null,
    unitOfMeasure: 'NIU',
    salePrice: 3.5,
    promotionalPrice: null,
    promotionStartAt: null,
    promotionEndAt: null,
    imageUrl: null,
    tracksExpiration: false,
    defaultVatAffectation: 'GRAVADO',
    ...overrides,
  };
}

describe('Dominio de catálogo', () => {
  it('resuelve prefijos oficiales de categorías y formatea códigos correlativos', () => {
    expect(resolveCategoryCodePrefix('Abarrotes')).toBe('ABA');
    expect(resolveCategoryCodePrefix('Bebidas')).toBe('BEB');
    expect(resolveCategoryCodePrefix('Lácteos')).toBe('LAC');
    expect(resolveCategoryCodePrefix('Snacks y Dulces')).toBe('SNK');
    expect(resolveCategoryCodePrefix('Limpieza y Hogar')).toBe('LIM');
    expect(resolveCategoryCodePrefix('Panadería')).toBe('PAN');
    expect(formatProductCode('BEB', 1)).toBe('BEB-001');
    expect(formatProductCode('ABA', 12)).toBe('ABA-012');
  });

  it('valida nombre, precio sin mencionar máximo técnico, promoción y URL', () => {
    expect(() => validateProduct(makeInput({ name: '   ' }))).toThrowError(DomainError);

    let priceError = '';
    try {
      validateProduct(makeInput({ salePrice: 0 }));
    } catch (error) {
      priceError = (error as Error).message;
    }
    expect(priceError).toContain('precio');
    expect(priceError).not.toContain('9,999.99');
    expect(priceError).not.toContain('!');

    expect(() => validateProduct(makeInput({ salePrice: 12.345 }))).toThrowError(DomainError);
    expect(() => validateProduct(makeInput({ salePrice: 10000 }))).toThrowError(DomainError);
    expect(() => validateProduct(makeInput({ imageUrl: 'ftp://invalido.com/foto.jpg' }))).toThrowError(DomainError);
    expect(() =>
      validateProduct(
        makeInput({
          promotionalPrice: 4.0,
          promotionStartAt: '2026-06-01T00:00:00.000Z',
          promotionEndAt: '2026-06-10T00:00:00.000Z',
        }),
      ),
    ).toThrowError(DomainError);
    expect(() =>
      validateProduct(
        makeInput({
          promotionalPrice: null,
          promotionStartAt: '2026-06-01T00:00:00.000Z',
          promotionEndAt: null,
        }),
      ),
    ).toThrowError(DomainError);
  });
});

describe('CatalogService con repositorio en memoria', () => {
  it('genera códigos correlativos únicos por categoría, incluso bajo concurrencia', async () => {
    const repo = new MemoryCatalogRepository();
    const service = new CatalogService(repo);

    const created = await Promise.all([
      service.create(makeInput({ categoryId: '1', name: 'Gaseosa A' })),
      service.create(makeInput({ categoryId: '1', name: 'Gaseosa B' })),
      service.create(makeInput({ categoryId: '3', name: 'Arroz C' })),
    ]);

    expect(created.map((p) => p.code)).toEqual(['BEB-001', 'BEB-002', 'ABA-001']);
    expect(created.every((p) => p.status === 'ACTIVO')).toBe(true);
  });

  it('mantiene estable el código interno aunque se modifique la categoría al editar', async () => {
    const repo = new MemoryCatalogRepository();
    const service = new CatalogService(repo);

    const created = await service.create(makeInput({ categoryId: '1', name: 'Jugo Original' }));
    expect(created.code).toBe('BEB-001');

    const updated = await service.update(
      created.id,
      makeInput({ categoryId: '2', name: 'Jugo Reclasificado', salePrice: 5.2 }),
    );

    expect(updated.code).toBe('BEB-001');
    expect(updated.categoryId).toBe('2');
    expect(updated.categoryName).toBe('Lácteos');
    expect(updated.salePrice).toBe(5.2);
  });

  it('rechaza códigos de barras duplicados y protege tracksExpiration si hay stock o movimientos', async () => {
    const repo = new MemoryCatalogRepository();
    const service = new CatalogService(repo);

    const first = await service.create(
      makeInput({ categoryId: '1', name: 'Producto Uno', barcode: '7759990001112', tracksExpiration: false }),
    );
    await expect(
      service.create(makeInput({ categoryId: '1', name: 'Producto Dos', barcode: '7759990001112' })),
    ).rejects.toThrowError(/código de barras/i);

    // Sin inventario ni movimientos: cambiar tracksExpiration está permitido.
    const toggled = await service.update(
      first.id,
      makeInput({ categoryId: '1', name: 'Producto Uno', barcode: '7759990001112', tracksExpiration: true }),
    );
    expect(toggled.tracksExpiration).toBe(true);

    // Con stock o movimientos registrados: cambiar tracksExpiration se bloquea.
    repo.markProductWithInventoryOrMovements(first.id);
    await expect(
      service.update(
        first.id,
        makeInput({ categoryId: '1', name: 'Producto Uno', barcode: '7759990001112', tracksExpiration: false }),
      ),
    ).rejects.toThrowError(/stock o movimientos/i);
  });

  it('permite desactivar, reactivar, buscar y filtrar productos', async () => {
    const repo = new MemoryCatalogRepository();
    const service = new CatalogService(repo);

    const p1 = await service.create(makeInput({ categoryId: '1', name: 'Agua Tónica', barcode: '775001' }));
    await service.create(makeInput({ categoryId: '5', name: 'Escoba Hogar', tracksExpiration: false }));

    const deactivated = await service.setStatus(p1.id, 'INACTIVO');
    expect(deactivated.status).toBe('INACTIVO');

    const activeList = await service.list({ status: 'ACTIVO', page: 1, pageSize: 10 });
    expect(activeList.total).toBe(1);
    expect(activeList.items[0]?.code).toBe('LIM-001');

    const inactiveSearch = await service.list({ q: 'BEB-001', status: 'INACTIVO', page: 1, pageSize: 10 });
    expect(inactiveSearch.total).toBe(1);
    expect(inactiveSearch.items[0]?.id).toBe(p1.id);

    const reactivated = await service.setStatus(p1.id, 'ACTIVO');
    expect(reactivated.status).toBe('ACTIVO');
  });
});

describe('Eliminación segura de productos',()=>{
  it('solo elimina un producto inactivo y sin referencias',async()=>{
    const repo=new MemoryCatalogRepository();
    const svc=new CatalogService(repo);
    const p=await svc.create(makeInput());
    await expect(svc.delete(p.id)).rejects.toMatchObject({statusCode:409});
    await svc.setStatus(p.id,'INACTIVO');
    await expect(svc.delete(p.id)).resolves.toEqual({id:p.id});
    await expect(svc.get(p.id)).rejects.toMatchObject({statusCode:404});
  });
  it('protege registros asociados',async()=>{
    const repo=new MemoryCatalogRepository();const svc=new CatalogService(repo);
    const p=await svc.create(makeInput());repo.markProductWithInventoryOrMovements(p.id);
    await svc.setStatus(p.id,'INACTIVO');
    await expect(svc.delete(p.id)).rejects.toMatchObject({statusCode:409});
    await expect(svc.get(p.id)).resolves.toMatchObject({status:'INACTIVO'});
  });
});
