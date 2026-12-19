import {
  DomainError,
  formatProductCode,
  resolveCategoryCodePrefix,
  type ProductInput,
  type ProductOutput,
  type ProductStatus,
} from '../../domain/Product.js';
import { categoryNameKey, type Category, type CategoryInput } from '../../domain/Category.js';
import type { CatalogRepository, ProductFilters } from '../../application/ports/CatalogRepository.js';

const DEFAULT_CATEGORIES = [
  { id: '1', name: 'Bebidas' },
  { id: '2', name: 'Lácteos' },
  { id: '3', name: 'Abarrotes' },
  { id: '4', name: 'Snacks y Dulces' },
  { id: '5', name: 'Limpieza y Hogar' },
];

export class MemoryCatalogRepository implements CatalogRepository {
  private readonly items: ProductOutput[] = [];
  private readonly lockedExpirationProductIds = new Set<string>();
  private lastId = 0;
  private lastCategoryId = DEFAULT_CATEGORIES.length;
  private readonly categoryItems: Category[] = DEFAULT_CATEGORIES.map((category) => ({
    ...category, description: null, codePrefix: resolveCategoryCodePrefix(category.name),
  }));

  async categories(): Promise<Category[]> {
    return this.categoryItems.toSorted((a, b) => a.name.localeCompare(b.name)).map((row) => ({...row}));
  }

  async getCategory(id: string): Promise<Category | null> {
    const category = this.categoryItems.find((c) => c.id === id);
    return category ? {...category} : null;
  }

  private ensureCategoryNameAvailable(name: string, id?: string) {
    const key = categoryNameKey(name);
    if (this.categoryItems.some((c) => c.id !== id && categoryNameKey(c.name) === key)) {
      throw new DomainError('Ya existe una categoría con ese nombre.', 409);
    }
  }

  async createCategory(input: CategoryInput): Promise<Category> {
    this.ensureCategoryNameAvailable(input.name);
    const category = { ...input, id: String(++this.lastCategoryId), codePrefix: resolveCategoryCodePrefix(input.name) };
    this.categoryItems.push(category);
    return {...category};
  }

  async updateCategory(id: string, input: CategoryInput): Promise<Category> {
    const category = this.categoryItems.find((c) => c.id === id);
    if (!category) throw new DomainError('Categoría no encontrada.', 404);
    this.ensureCategoryNameAvailable(input.name, id);
    Object.assign(category, input);
    for (const product of this.items) {
      if (product.categoryId === id) product.categoryName = category.name;
    }
    return {...category};
  }

  /**
   * Simula existencia de stock o movimientos para validar la restricción sobre tracksExpiration en pruebas.
   */
  markProductWithInventoryOrMovements(productId: string): void {
    this.lockedExpirationProductIds.add(productId);
  }

  async list(f: ProductFilters): Promise<{ items: ProductOutput[]; total: number }> {
    const query = f.q?.trim().toLowerCase() ?? '';
    const rows = this.items.filter((p) => {
      const matchesQuery =
        !query ||
        [p.name, p.code, p.barcode].some((value) => String(value ?? '').toLowerCase().includes(query));
      const matchesCategory = !f.categoryId || p.categoryId === f.categoryId;
      const matchesStatus = !f.status || f.status === 'TODOS' || p.status === f.status;
      return matchesQuery && matchesCategory && matchesStatus;
    });

    return {
      total: rows.length,
      items: rows.slice((f.page - 1) * f.pageSize, f.page * f.pageSize),
    };
  }

  async get(id: string): Promise<ProductOutput | null> {
    return this.items.find((p) => p.id === id) ?? null;
  }

  async create(input: ProductInput): Promise<ProductOutput> {
    const cat = this.categoryItems.find((c) => c.id === input.categoryId);
    if (!cat) {
      throw new DomainError('Categoría no encontrada.', 404);
    }

    if (input.barcode && this.items.some((p) => p.barcode === input.barcode)) {
      throw new DomainError('El código de barras ya existe.', 409);
    }

    const prefix = cat.codePrefix;
    const max = Math.max(
      0,
      ...this.items
        .filter((p) => p.code.startsWith(`${prefix}-`))
        .map((p) => Number(p.code.slice(prefix.length + 1)) || 0),
    );

    const product: ProductOutput = {
      ...input,
      id: String(++this.lastId),
      categoryName: cat.name,
      code: formatProductCode(prefix, max + 1),
      status: 'ACTIVO',
    };

    this.items.push(product);
    return product;
  }

  async update(id: string, input: ProductInput): Promise<ProductOutput> {
    const product = this.items.find((x) => x.id === id);
    if (!product) {
      throw new DomainError('Producto no encontrado.', 404);
    }

    const cat = this.categoryItems.find((c) => c.id === input.categoryId);
    if (!cat) {
      throw new DomainError('Categoría no encontrada.', 404);
    }

    if (input.barcode && this.items.some((x) => x.id !== id && x.barcode === input.barcode)) {
      throw new DomainError('El código de barras ya existe.', 409);
    }

    if (product.tracksExpiration !== input.tracksExpiration && this.lockedExpirationProductIds.has(id)) {
      throw new DomainError('No se puede cambiar el control de vencimiento cuando existe stock o movimientos.');
    }

    Object.assign(product, input, { categoryName: cat.name });
    return product;
  }

  async delete(id:string):Promise<{id:string}>{
    const index=this.items.findIndex(p=>p.id===id);
    if(index<0)throw new DomainError('Producto no encontrado.',404);
    if(this.items[index]!.status!=='INACTIVO')throw new DomainError('Desactiva el producto desde Estado antes de eliminarlo.',409);
    if(this.lockedExpirationProductIds.has(id))throw new DomainError('No se puede eliminar el producto porque tiene registros asociados. Mantén su estado inactivo.',409);
    this.items.splice(index,1);
    return {id};
  }

  async setStatus(id: string, status: ProductStatus): Promise<ProductOutput> {
    const product = this.items.find((x) => x.id === id);
    if (!product) {
      throw new DomainError('Producto no encontrado.', 404);
    }

    product.status = status;
    return product;
  }
}
