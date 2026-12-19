import { Router, type ErrorRequestHandler } from 'express';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import type { CashRegisterService } from '../application/CashRegisterService.js';
import { CashRegisterError } from '../domain/CashRegister.js';

export function createCashRegisterRouter(service: () => CashRegisterService) {
  const router = Router();
  router.use('/admin/cash-registers', requireRole(ROLES.ADMINISTRADOR), requirePermission('organization:manage'));
  router.get('/admin/cash-registers', async (req, res) =>
    res.set('Cache-Control', 'no-store').json(await service().list(currentAuthUser(res), req.query.branchId)));
  router.post('/admin/cash-registers', async (req, res) =>
    res.status(201).json(await service().save(currentAuthUser(res), null, req.body)));
  router.put('/admin/cash-registers/:id', async (req, res) =>
    res.json(await service().save(currentAuthUser(res), req.params.id, req.body)));
  router.get('/admin/cash-registers/:id/assignments', async (req, res) =>
    res.set('Cache-Control', 'no-store').json(await service().assignments(currentAuthUser(res), req.params.id)));
  router.put('/admin/cash-registers/:id/assignments/:userId', async (req, res) =>
    res.json(await service().setAssignment(currentAuthUser(res), req.params.id, req.params.userId, req.body)));
  return router;
}
export const cashRegisterErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof CashRegisterError)) return next(error);
  res.status(error.statusCode).json({ error: error.message, ...(error.field ? { field: error.field } : {}) });
};
