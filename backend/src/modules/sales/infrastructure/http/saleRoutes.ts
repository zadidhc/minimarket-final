import { Router, type ErrorRequestHandler } from 'express';
import { ROLES } from '../../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../../auth/infrastructure/http/authRoutes.js';
import { SaleError } from '../../domain/Sale.js';
import type { SaleService } from '../../application/use-cases/SaleService.js';

export function createSaleRouter(getService: () => SaleService) {
  const router = Router();
  const guard = [requireRole(ROLES.CAJERO), requirePermission('sales:manage')];
  router.get('/sales', ...guard, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().list(currentAuthUser(res), req.query.before));
  });
  router.get('/sales/availability', ...guard, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().availability(currentAuthUser(res), req.query.ids));
  });
  router.get('/sales/:id', ...guard, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await getService().get(currentAuthUser(res), req.params.id));
  });
  router.post('/sales', ...guard, async (req, res) => {
    res.status(201).json(await getService().save(currentAuthUser(res), null, req.body));
  });
  router.put('/sales/:id', ...guard, async (req, res) => {
    res.json(await getService().save(currentAuthUser(res), req.params.id, req.body));
  });
  router.post('/sales/:id/confirm', ...guard, async (req, res) => {
    res.json(await getService().confirm(currentAuthUser(res), req.params.id, req.body));
  });
  router.post('/sales/:id/cancel', ...guard, async (req, res) => {
    res.json(await getService().cancel(currentAuthUser(res), req.params.id));
  });
  return router;
}
export const salesErrorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (!(error instanceof SaleError)) return next(error);
  res.status(error.statusCode).json({ error: error.message, ...(error.code ? { code: error.code } : {}) });
};
