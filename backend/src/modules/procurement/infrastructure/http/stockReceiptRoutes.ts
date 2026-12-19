import { Router, type NextFunction, type Request, type Response } from 'express';
import { ROLES, type AuthUser } from '../../../auth/domain/User.js';
import { requirePermission, requireRole } from '../../../auth/infrastructure/http/authRoutes.js';
import { ReceiptError } from '../../domain/StockReceipt.js';
import type { StockReceiptService } from '../../application/use-cases/StockReceiptService.js';

/**
 * ADAPTADOR DE ENTRADA: traduce HTTP a los casos de uso de recepción de mercadería.
 * Acceso: ALMACENERO o ADMINISTRADOR con el permiso procurement:manage, siempre en su propia sucursal.
 */
export function createStockReceiptRouter(getService: () => StockReceiptService) {
  const router = Router();
  const guard = [requireRole(ROLES.ALMACENERO, ROLES.ADMINISTRADOR), requirePermission('procurement:manage')];
  const actor = (res: Response) => res.locals.user as AuthUser;
  const route = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

  router.get('/stock-receipts', ...guard, route(async (req, res) => {
    const text = (key: string) => (typeof req.query[key] === 'string' ? (req.query[key] as string) : '');
    const page = Math.max(1, Math.min(100000, Number(text('page')) || 1));
    const pageSize = Math.max(1, Math.min(50, Number(text('pageSize')) || 10));
    res.set('Cache-Control', 'no-store').json(await getService().list(actor(res), { status: text('status'), q: text('q'), page, pageSize }));
  }));
  router.get('/stock-receipts/options', ...guard, route(async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().options(actor(res)));
  }));
  router.get('/stock-receipts/:id', ...guard, route(async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().get(actor(res), String(req.params.id)));
  }));
  router.post('/stock-receipts', ...guard, route(async (req, res) => {
    res.status(201).json(await getService().create(actor(res), req.body));
  }));
  router.put('/stock-receipts/:id', ...guard, route(async (req, res) => {
    res.json(await getService().update(actor(res), String(req.params.id), req.body));
  }));
  router.post('/stock-receipts/:id/confirm', ...guard, route(async (req, res) => {
    res.json(await getService().confirm(actor(res), String(req.params.id)));
  }));
  router.post('/stock-receipts/:id/cancel', ...guard, route(async (req, res) => {
    res.json(await getService().cancel(actor(res), String(req.params.id)));
  }));
  return router;
}

export function stockReceiptErrorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (error instanceof ReceiptError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}
