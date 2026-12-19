import { type ErrorRequestHandler, Router } from 'express';
import { ROLES } from '../../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../../auth/infrastructure/http/authRoutes.js';
import { domainErrorHandler, parsePagination } from '../../../../shared/http/routeHelpers.js';
import { ReceiptError } from '../../domain/StockReceipt.js';
import type { StockReceiptService } from '../../application/use-cases/StockReceiptService.js';

/**
 * ADAPTADOR DE ENTRADA: traduce HTTP a los casos de uso de recepción de mercadería.
 * Acceso: ALMACENERO o ADMINISTRADOR con el permiso procurement:manage, siempre en su propia sucursal.
 */
export function createStockReceiptRouter(getService: () => StockReceiptService) {
  const router = Router();
  const guard = [requireRole(ROLES.ALMACENERO, ROLES.ADMINISTRADOR), requirePermission('procurement:manage')];
  router.get('/stock-receipts', ...guard, async (req, res) => {
    const text = (key: string) => (typeof req.query[key] === 'string' ? (req.query[key] as string) : '');
    const { page, pageSize } = parsePagination(text);
    res.set('Cache-Control', 'no-store').json(await getService().list(currentAuthUser(res), { status: text('status'), q: text('q'), page, pageSize }));
  });
  router.get('/stock-receipts/options', ...guard, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().options(currentAuthUser(res)));
  });
  router.get('/stock-receipts/:id', ...guard, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().get(currentAuthUser(res), String(req.params.id)));
  });
  router.post('/stock-receipts', ...guard, async (req, res) => {
    res.status(201).json(await getService().create(currentAuthUser(res), req.body));
  });
  router.put('/stock-receipts/:id', ...guard, async (req, res) => {
    res.json(await getService().update(currentAuthUser(res), String(req.params.id), req.body));
  });
  router.post('/stock-receipts/:id/confirm', ...guard, async (req, res) => {
    res.json(await getService().confirm(currentAuthUser(res), String(req.params.id)));
  });
  router.post('/stock-receipts/:id/cancel', ...guard, async (req, res) => {
    res.json(await getService().cancel(currentAuthUser(res), String(req.params.id)));
  });
  return router;
}

export const stockReceiptErrorHandler: ErrorRequestHandler = domainErrorHandler(ReceiptError);
