import { CustomerError, customerId, customerInput, type CustomerInput, type CustomerRecord } from '../domain/Customer.js';

export interface CustomerSearch { readonly q: string; readonly limit: number; readonly offset: number }
export interface CustomerPage { readonly items: CustomerRecord[]; readonly total: number }
export interface CustomerRepository {
  list(branchId: string, search: CustomerSearch): Promise<CustomerPage>;
  find(branchId: string, id: bigint): Promise<CustomerRecord | null>;
  create(branchId: string, input: CustomerInput): Promise<CustomerRecord>;
  update(branchId: string, id: bigint, input: CustomerInput): Promise<CustomerRecord | null>;
}

function numberParam(value: unknown, max: number, min: number, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d{1,8}$/.test(value) || Number(value) > max || Number(value) < min) {
    throw new CustomerError(400, 'Paginación de clientes no válida.');
  }
  return Number(value);
}

export class CustomerService {
  constructor(private readonly repository: CustomerRepository) {}
  async list(branchId: string, params: Record<string, unknown>) {
    if (params.q !== undefined && (typeof params.q !== 'string' || params.q.length > 200 || /[\u0000-\u001F\u007F]/.test(params.q))) {
      throw new CustomerError(400, 'Búsqueda de clientes no válida.');
    }
    const search: CustomerSearch = { q: String(params.q ?? '').trim(), limit: numberParam(params.limit, 50, 1, 20), offset: numberParam(params.offset, 100000, 0, 0) };
    const result = await this.repository.list(branchId, search);
    return { ...result, limit: search.limit, offset: search.offset };
  }
  async find(branchId: string, id: string) {
    const result = await this.repository.find(branchId, customerId(id));
    if (!result) throw new CustomerError(404, 'No se encontró el cliente.');
    return result;
  }
  create(branchId: string, raw: unknown) {
    return this.repository.create(branchId, customerInput(raw));
  }
  async update(branchId: string, id: string, raw: unknown) {
    const result = await this.repository.update(branchId, customerId(id), customerInput(raw));
    if (!result) throw new CustomerError(404, 'No se encontró el cliente.');
    return result;
  }
}
