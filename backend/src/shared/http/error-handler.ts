import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

const INTERNAL = 'Error interno del servidor';

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  // A route or its query can contain private values. Never reflect them in the error.
  next(new HttpError(404, 'Ruta no encontrada.'));
}

function knownParserError(error: unknown): HttpError | undefined {
  if (!(error instanceof Error)) return undefined;
  // Express body-parser attaches rejected input to some errors. Use only its known type/status pair.
  const { type, status } = error as Error & { type?: unknown; status?: unknown };
  if (status === 400 && (type === 'entity.parse.failed' || type === 'request.size.invalid' || type === 'request.aborted')) {
    return new HttpError(400, 'El cuerpo de la solicitud no es válido.');
  }
  if (status === 413 && (type === 'entity.too.large' || type === 'parameters.too.many')) {
    return new HttpError(413, 'El cuerpo de la solicitud supera el límite.');
  }
  if (status === 415 && (type === 'charset.unsupported' || type === 'encoding.unsupported')) {
    return new HttpError(415, 'La codificación de la solicitud no es compatible.');
  }
  return undefined;
}

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  const known = err instanceof HttpError ? err : knownParserError(err);
  if (known && !res.headersSent) {
    res.status(known.statusCode).json({ error: known.message });
    return;
  }

  // Correlate unexpected failures without logging exception contents, URLs, headers or bodies.
  // The identifier is generated here and cannot be supplied by the caller.
  const requestId = randomUUID();
  console.error('Error inesperado en backend', { requestId });
  if (res.headersSent) {
    next(new Error(INTERNAL));
    return;
  }
  res.set('X-Request-Id', requestId).status(500).json({ error: INTERNAL });
}
