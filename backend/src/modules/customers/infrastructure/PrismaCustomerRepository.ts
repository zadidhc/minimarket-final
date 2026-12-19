import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import type { CustomerRepository, CustomerSearch } from '../application/CustomerService.js';
import { CustomerError, customerPersonType, type CustomerInput, type CustomerRecord } from '../domain/Customer.js';

type CustomerRow = Omit<CustomerInput, 'document_type'> & { id: bigint; document_type: string };
const select = { id: true, document_type: true, document_number: true, legal_name: true, phone: true, email: true } as const;
function record(row: CustomerRow): CustomerRecord {
  const document_type = row.document_type as CustomerInput['document_type'];
  return { ...row, id: String(row.id), document_type, person_type: customerPersonType(document_type, row.document_number) };
}

/** customers no tiene business_id en el DDL. No exponer PII en una instalación multiempresa. */
export async function assertSingleBusinessCustomerAccess(tx: Prisma.TransactionClient, branchId: string): Promise<void> {
  const branch = await tx.branches.findUnique({ where: { id: BigInt(branchId) }, select: { business_id: true } });
  const businesses = await tx.businesses.findMany({ select: { id: true }, take: 2 });
  if (businesses.length !== 1) {
    throw new CustomerError(503, 'El registro de clientes solo está disponible en instalaciones de un negocio.');
  }
  if (!branch || branch.business_id !== businesses[0]!.id) {
    throw new CustomerError(403, 'La sucursal no puede acceder al registro de clientes.');
  }
}

const duplicate = () => new CustomerError(409, 'Ya existe un cliente con ese tipo y número de documento.', 'document_number');
export class PrismaCustomerRepository implements CustomerRepository {
  constructor(private readonly db: PrismaClient) {}
  private async guarded<T>(branchId: string, operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.db.$transaction(async tx => {
      await assertSingleBusinessCustomerAccess(tx, branchId);
      return operation(tx);
    });
  }
  list(branchId: string, { q, limit, offset }: CustomerSearch) {
    return this.guarded(branchId, async tx => {
      const escaped = q.replace(/[\\%_]/g, '\\$&');
      const where: Prisma.customersWhereInput = q
        ? { OR: [{ document_number: { contains: escaped, mode: 'insensitive' } }, { legal_name: { contains: escaped, mode: 'insensitive' } }] }
        : {};
      const rows = await tx.customers.findMany({ where, select, orderBy: [{ legal_name: 'asc' }, { id: 'asc' }], take: limit, skip: offset });
      const total = await tx.customers.count({ where });
      return { items: rows.map(record), total };
    });
  }
  find(branchId: string, id: bigint) {
    return this.guarded(branchId, async tx => {
      const row = await tx.customers.findUnique({ where: { id }, select });
      return row ? record(row) : null;
    });
  }
  create(branchId: string, input: CustomerInput) { return this.write(branchId, null, input).then(value => value!); }
  update(branchId: string, id: bigint, input: CustomerInput) { return this.write(branchId, id, input); }
  private async write(branchId: string, id: bigint | null, input: CustomerInput) {
    try {
      return await this.guarded(branchId, async tx => {
        const exist = id === null ? null : await tx.customers.findUnique({ where: { id }, select });
        if (id !== null && !exist) return null;
        // Una clave normalizada también impide duplicados de CE/pasaportes con minúsculas históricas.
        if (!exist || exist.document_type !== input.document_type || exist.document_number.toUpperCase() !== input.document_number) {
          await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended(${'minimarket/customer/' + input.document_type + '/' + input.document_number}, 0))`;
          const same = await tx.customers.findFirst({ where: {
            document_type: input.document_type,
            document_number: { equals: input.document_number, mode: 'insensitive' },
            ...(id !== null ? { id: { not: id } } : {}),
          }, select: { id: true } });
          if (same) throw duplicate();
        }
        // Conservar variantes de mayúsculas históricas si se editan sólo el nombre/contacto.
        const data = exist?.document_type === input.document_type && exist.document_number.toUpperCase() === input.document_number
          ? { ...input, document_number: exist.document_number } : input;
        const saved = id === null
          ? await tx.customers.create({ data, select })
          : await tx.customers.update({ where: { id }, data, select });
        return record(saved);
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw duplicate();
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') return null;
      throw err;
    }
  }
}
