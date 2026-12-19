import type { ErrorRequestHandler, Response } from 'express';

/** Mantiene los límites y valores por defecto de los filtros existentes.
 * Cada adaptador conserva su modo original de leer parámetros no escalares. */
export function parsePagination(read: (key: string) => string) {
  return {
    page: Math.max(1, Math.min(100000, Number(read('page')) || 1)),
    pageSize: Math.max(1, Math.min(50, Number(read('pageSize')) || 10)),
  };
}

type CodedError = Error & { readonly statusCode: number };

/** Traduce únicamente el tipo de error conocido; delega los restantes. */
export function domainErrorHandler<T extends CodedError>(
  ErrorType: abstract new (...args: never[]) => T,
  beforeResponse?: (error: T, res: Response) => void,
): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (!(error instanceof ErrorType)) {
      next(error);
      return;
    }
    beforeResponse?.(error, res);
    res.status(error.statusCode).json({ error: error.message });
  };
}
