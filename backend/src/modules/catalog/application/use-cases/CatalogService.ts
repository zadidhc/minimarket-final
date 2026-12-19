import { validateCategory, validateCategoryId } from '../../domain/Category.js';
import {
  DomainError,
  isValidPositiveId,
  validateProduct,
  type ProductInput,
  type ProductStatus,
} from '../../domain/Product.js';
import type {
  CatalogRepository,
  ProductFilters,
} from '../ports/CatalogRepository.js';

/** Coordina los casos de uso sin depender de Prisma ni de PostgreSQL. */
export class CatalogService {
  constructor(private readonly repo: CatalogRepository) {}

  list(filters: ProductFilters) {
    return this.repo.list(filters);
  }

  categories() {
    return this.repo.categories();
  }

  async getCategory(id: string) {
    const category = await this.repo.getCategory(validateCategoryId(id));
    if (!category) throw new DomainError('Categoría no encontrada.', 404);
    return category;
  }

  async createCategory(input: unknown) {
    return this.repo.createCategory(validateCategory(input));
  }

  async updateCategory(id: string, input: unknown) {
    return this.repo.updateCategory(validateCategoryId(id), validateCategory(input));
  }

  async get(id: string) {
    const product = await this.repo.get(id);
    if (!product) {
      throw new DomainError('Producto no encontrado.', 404);
    }
    return product;
  }

  create(input: ProductInput) {
    return this.repo.create(validateProduct(input));
  }

  update(id: string, input: ProductInput) {
    return this.repo.update(id, validateProduct(input));
  }

  /** La eliminacion es logica: el repositorio conserva el registro. */
  delete(id: string) {
    if (!isValidPositiveId(id)) {
      throw new DomainError('Producto no válido.', 400);
    }
    return this.repo.delete(id);
  }

  setStatus(id: string, status: ProductStatus) {
    if (!['ACTIVO', 'INACTIVO'].includes(status)) {
      throw new DomainError('Estado no válido.');
    }
    return this.repo.setStatus(id, status);
  }
}
