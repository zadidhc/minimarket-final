import { Router, type ErrorRequestHandler } from 'express';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { ROLES } from '../../auth/domain/User.js';
import type { CashShiftService } from '../application/CashShiftService.js';
import { CashShiftError, parseCashAmount, parseCashId } from '../domain/CashShift.js';

export function createCashShiftRouter(service: () => CashShiftService): Router {
  const router = Router();
  router.use('/cash-shifts', requireRole(ROLES.CAJERO), requirePermission('cash:manage'));

  router.get('/cash-shifts/current', async (_req, res) => {
    res.json(await service().current(currentAuthUser(res)));
  });
  router.post('/cash-shifts/open', async (req, res) => {
    const { registerId, openingCash } = req.body ?? {};
    const shift = await service().open(currentAuthUser(res), parseCashId(registerId), parseCashAmount(openingCash));
    res.status(201).json({ shift });
  });
  router.post('/cash-shifts/:id/close', async (req, res) => {
    const shift = await service().close(currentAuthUser(res), parseCashId(req.params.id), parseCashAmount(req.body?.countedCash));
    res.json({ shift });
  });
  return router;
}

export const cashShiftErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof CashShiftError)) return next(error);
  res.status(error.statusCode).json({ error: error.message, code: error.code, details: error.details });
};
