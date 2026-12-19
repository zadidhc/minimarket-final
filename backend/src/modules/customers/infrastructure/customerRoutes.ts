import { Router, type ErrorRequestHandler } from 'express';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import type { CustomerService } from '../application/CustomerService.js';
import { CustomerError } from '../domain/Customer.js';

export const customerErrorHandler: ErrorRequestHandler = (err: unknown, _req, res, next) => {
  if (!(err instanceof CustomerError)) { next(err); return; }
  res.status(err.statusCode).json({ error: err.message, ...(err.field ? { field: err.field } : {}) });
};

export function createCustomerRouter(service: () => CustomerService): Router {
  const router = Router();
  router.use('/customers', requireRole(ROLES.ADMINISTRADOR, ROLES.CAJERO), requirePermission('sales:manage'), (_req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    next();
  });
  router.get('/customers', async (req,res) => res.json(await service().list(currentAuthUser(res).branchId, req.query)));
  router.get('/customers/:id', async (req,res) => res.json(await service().find(currentAuthUser(res).branchId, req.params.id)));
  router.post('/customers', async (req,res) => res.status(201).json(await service().create(currentAuthUser(res).branchId, req.body)));
  router.put('/customers/:id', async (req,res) => res.json(await service().update(currentAuthUser(res).branchId, req.params.id, req.body)));
  return router;
}
