import type { Prisma, PrismaClient } from '../../../../generated/prisma/client.js';
import { getPrismaClient } from '../../../../shared/infrastructure/prisma/prismaClient.js';
import {
  DomainError,
  formatProductCode,
  isValidPositiveId,
  resolveCategoryCodePrefix,
  type ProductInput,
  type ProductOutput,
  type ProductStatus,
  type VatType,
} from '../../domain/Product.js';
import { categoryNameKey, type Category, type CategoryInput } from '../../domain/Category.js';
import type { CatalogRepository, ProductFilters } from '../../application/ports/CatalogRepository.js';

type ProductWithCategory = Prisma.productsGetPayload<{
  include: { categories: { select: { name: true } } };
}>;

export class PrismaCatalogRepository implements CatalogRepository {
  private readonly db: PrismaClient;

  constructor(dbOrUrl?: PrismaClient | string) {
    this.db = typeof dbOrUrl === 'string' || dbOrUrl === undefined ? getPrismaClient(dbOrUrl) : dbOrUrl;
  }

  private parseId(rawId: string, label: string): bigint {
    if (!isValidPositiveId(rawId)) {
      throw new DomainError(`${label} no válido.`, 400);
    }
    return BigInt(rawId);
  }

  private mapOutput(row: ProductWithCategory): ProductOutput {
    return {
      id: String(row.id),
      code: row.code,
      categoryId: String(row.category_id),
      categoryName: row.categories?.name ?? 'Sin categoría',
      name: row.name,
      description: row.description,
      barcode: row.barcode,
      unitOfMeasure: row.unit_of_measure,
      salePrice: Number(row.sale_price),
      promotionalPrice: row.promotional_price == null ? null : Number(row.promotional_price),
      promotionStartAt: row.promotion_start_at?.toISOString() ?? null,
      promotionEndAt: row.promotion_end_at?.toISOString() ?? null,
      imageUrl: row.image_url,
      tracksExpiration: row.tracks_expiration,
      defaultVatAffectation: row.default_vat_affectation as VatType,
      status: row.status as ProductStatus,
    };
  }

  private toPersistenceValues(input: ProductInput) {
    return {
      category_id: this.parseId(input.categoryId, 'Categoría'),
      barcode: input.barcode || null,
      name: input.name,
      description: input.description || null,
      unit_of_measure: input.unitOfMeasure,
      sale_price: String(input.salePrice),
      promotional_price: input.promotionalPrice == null ? null : String(input.promotionalPrice),
      promotion_start_at: input.promotionStartAt ? new Date(input.promotionStartAt) : null,
      promotion_end_at: input.promotionEndAt ? new Date(input.promotionEndAt) : null,
      image_url: input.imageUrl || null,
      tracks_expiration: input.tracksExpiration,
      default_vat_affectation: input.defaultVatAffectation,
    };
  }

  private translatePrismaError(error: unknown): never {
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'P2002') {
      throw new DomainError('Ya existe un producto con ese código o código de barras.', 409);
    }
    if (code === 'P2025') {
      throw new DomainError('Producto no encontrado.', 404);
    }
    throw error;
  }

  private mapCategory(row: { id: bigint; name: string; description: string | null; code_prefix: string }): Category {
    return { id: String(row.id), name: row.name, description: row.description, codePrefix: row.code_prefix };
  }

  async categories(): Promise<Category[]> {
    const rows = await this.db.categories.findMany({ orderBy: { name: 'asc' } });
    return rows.map((row) => this.mapCategory(row));
  }

  async getCategory(id: string): Promise<Category | null> {
    const row = await this.db.categories.findUnique({ where: { id: BigInt(id) } });
    return row ? this.mapCategory(row) : null;
  }

  async createCategory(input: CategoryInput): Promise<Category> {
    return this.saveCategory(input);
  }

  async updateCategory(id: string, input: CategoryInput): Promise<Category> {
    return this.saveCategory(input, BigInt(id));
  }

  private async saveCategory(input: CategoryInput, id?: bigint): Promise<Category> {
    try {
      const row = await this.db.$transaction(async (tx) => {
        // Serialize category writes: the existing UNIQUE constraint compares exact names only.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('catalog-category-names'))::text AS locked`;
        const otherNames = await tx.categories.findMany({
          ...(id === undefined ? {} : { where: { id: { not: id } } }),
          select: { name: true },
        });
        const key = categoryNameKey(input.name);
        if (otherNames.some(({ name }) => categoryNameKey(name) === key)) {
          throw new DomainError('Ya existe una categoría con ese nombre.', 409);
        }
        return id === undefined
          ? tx.categories.create({ data: { ...input, code_prefix: resolveCategoryCodePrefix(input.name) } })
          : tx.categories.update({ where: { id }, data: input });
      });
      return this.mapCategory(row);
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      if (code === 'P2002') throw new DomainError('Ya existe una categoría con ese nombre.', 409);
      if (code === 'P2025') throw new DomainError('Categoría no encontrada.', 404);
      throw error;
    }
  }

  async list(filters: ProductFilters): Promise<{ items: ProductOutput[]; total: number }> {
    const where: Prisma.productsWhereInput = {};

    if (filters.status && filters.status !== 'TODOS') {
      where.status = filters.status;
    }

    if (filters.categoryId) {
      where.category_id = this.parseId(filters.categoryId, 'Categoría');
    }

    if (filters.q) {
      where.OR = [
        { name: { contains: filters.q, mode: 'insensitive' } },
        { code: { contains: filters.q, mode: 'insensitive' } },
        { barcode: { contains: filters.q, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.db.products.findMany({
        where,
        include: { categories: { select: { name: true } } },
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
        orderBy: { id: 'asc' },
      }),
      this.db.products.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.mapOutput(row)),
      total,
    };
  }

  async get(id: string): Promise<ProductOutput | null> {
    const productId = this.parseId(id, 'Producto');
    const row = await this.db.products.findUnique({
      where: { id: productId },
      include: { categories: { select: { name: true } } },
    });
    return row ? this.mapOutput(row) : null;
  }

  async create(input: ProductInput): Promise<ProductOutput> {
    const categoryId = this.parseId(input.categoryId, 'Categoría');

    try {
      const row = await this.db.$transaction(async (tx) => {
        const category = await tx.categories.findUnique({ where: { id: categoryId } });
        if (!category) {
          throw new DomainError('Categoría no encontrada.', 404);
        }

        const prefix = category.code_prefix;
        // Bloqueo transaccional por prefijo para evitar correlativos duplicados bajo concurrencia.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`catalog-${prefix}`}))::text AS locked`;

        const previous = await tx.products.findMany({
          where: { code: { startsWith: `${prefix}-` } },
          select: { code: true },
        });
        const max = Math.max(0, ...previous.map((p) => Number(p.code.slice(prefix.length + 1)) || 0));
        const code = formatProductCode(prefix, max + 1);

        return tx.products.create({
          data: {
            ...this.toPersistenceValues(input),
            code,
            status: 'ACTIVO',
          },
          include: { categories: { select: { name: true } } },
        });
      });

      return this.mapOutput(row);
    } catch (error) {
      return this.translatePrismaError(error);
    }
  }

  async update(id: string, input: ProductInput): Promise<ProductOutput> {
    const productId = this.parseId(id, 'Producto');
    const categoryId = this.parseId(input.categoryId, 'Categoría');

    try {
      const old = await this.db.products.findUnique({ where: { id: productId } });
      if (!old) {
        throw new DomainError('Producto no encontrado.', 404);
      }

      const category = await this.db.categories.findUnique({ where: { id: categoryId } });
      if (!category) {
        throw new DomainError('Categoría no encontrada.', 404);
      }

      if (old.tracks_expiration !== input.tracksExpiration) {
        const found = await this.db.$queryRaw<Array<{ blocked: boolean }>>`
          SELECT EXISTS(
            SELECT 1
            FROM public.inventories i
            WHERE i.product_id = ${productId}
              AND (
                i.quantity_on_hand > 0
                OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.inventory_id = i.id)
              )
          ) AS blocked
        `;
        if (found[0]?.blocked) {
          throw new DomainError('No se puede cambiar el control de vencimiento cuando existe stock o movimientos.');
        }
      }

      const row = await this.db.products.update({
        where: { id: productId },
        data: this.toPersistenceValues(input),
        include: { categories: { select: { name: true } } },
      });

      return this.mapOutput(row);
    } catch (error) {
      return this.translatePrismaError(error);
    }
  }

  async setStatus(id: string, status: ProductStatus): Promise<ProductOutput> {
    const productId = this.parseId(id, 'Producto');

    try {
      const row = await this.db.products.update({
        where: { id: productId },
        data: { status },
        include: { categories: { select: { name: true } } },
      });
      return this.mapOutput(row);
    } catch (error) {
      return this.translatePrismaError(error);
    }
  }

  async delete(id:string):Promise<{id:string}>{
    const productId=this.parseId(id,'Producto');
    try{
      // The status filter is checked by the same DELETE statement. Foreign keys
      // prohibit removing products with inventory, sales, receipts or transfers.
      const result=await this.db.products.deleteMany({where:{id:productId,status:'INACTIVO'}});
      if(result.count===1)return {id:String(productId)};
      const current=await this.db.products.findUnique({where:{id:productId},select:{id:true}});
      if(!current)throw new DomainError('Producto no encontrado.',404);
      throw new DomainError('Desactiva el producto desde Estado antes de eliminarlo.',409);
    }catch(error){
      if(typeof error==='object'&&error!==null&&'code' in error&&error.code==='P2003'){
        throw new DomainError('No se puede eliminar el producto porque tiene registros asociados. Mantén su estado inactivo.',409);
      }
      return this.translatePrismaError(error);
    }
  }

  async disconnect(): Promise<void> {
    await this.db.$disconnect();
  }
}
