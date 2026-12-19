type Bag = Record<string, unknown>;
const object = (value: unknown): Bag | undefined =>
  value !== null && typeof value === 'object' ? (value as Bag) : undefined;

/** Recognize the typed uniqueness signal without inspecting or exposing DB messages. */
export function isPrismaUniqueViolation(error: unknown): boolean {
  const host = object(error);
  if (host?.code === 'P2002' || host?.code === '23505') return true;
  if (host?.code !== 'P2010') return false;
  const meta = object(host.meta);
  if (meta?.code === '23505') return true;

  // Prisma raw SQL with a PostgreSQL adapter can carry SQLSTATE inside its typed cause.
  const cause = object(object(meta?.driverAdapterError)?.cause);
  return cause?.originalCode === '23505' ||
    (cause?.originalCode === undefined && cause?.kind === 'UniqueConstraintViolation');
}
