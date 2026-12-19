export type PersistenceMode = 'memory' | 'prisma';

/** Resuelve el adaptador en el momento de componer cada módulo, no al importar. */
export function persistenceMode(errorPrefix = 'PERSISTENCE inválido'): PersistenceMode {
  const mode = process.env.PERSISTENCE ?? 'prisma';
  if (mode === 'memory' || mode === 'prisma') return mode;
  throw new Error(`${errorPrefix}: ${mode}`);
}

/** Los módulos operativos que solo admiten PostgreSQL deben mantener su respuesta 503. */
export function usesPrisma(): boolean {
  return (process.env.PERSISTENCE ?? 'prisma') === 'prisma';
}
