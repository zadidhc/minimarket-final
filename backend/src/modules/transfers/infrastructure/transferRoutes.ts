import {Router,type ErrorRequestHandler} from 'express';
import {ROLES} from '../../auth/domain/User.js';
import {currentAuthUser, requirePermission, requireRole} from '../../auth/infrastructure/http/authRoutes.js';
import {domainErrorHandler} from '../../../shared/http/routeHelpers.js';
import {TransferError} from '../domain/Transfer.js';
import type {TransferService} from '../application/TransferService.js';

export function createTransferRouter(service: () => TransferService) {
  const router = Router();
  const roles = requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO);
  const read = [roles, requirePermission('inventory:read')];
  const write = [roles, requirePermission('inventory:write')];
  router.get('/stock-transfers', ...read, async (req,res) =>
    res.set('Cache-Control','no-store').json(await service().list(currentAuthUser(res),typeof req.query.before === 'string' ? req.query.before : undefined)));
  router.get('/stock-transfers/options', ...read, async (req,res) =>
    res.set('Cache-Control','no-store').json(await service().options(currentAuthUser(res),typeof req.query.origin === 'string' ? req.query.origin : undefined)));
  router.get('/stock-transfers/:id', ...read, async (req,res) =>
    res.set('Cache-Control','no-store').json(await service().detail(currentAuthUser(res),String(req.params.id))));
  router.post('/stock-transfers', ...write, async (req,res) =>
    res.status(201).json(await service().save(currentAuthUser(res),req.body)));
  router.put('/stock-transfers/:id', ...write, async (req,res) =>
    res.json(await service().save(currentAuthUser(res),req.body,String(req.params.id))));
  for (const action of ['dispatch','receive','cancel'] as const) {
    router.post('/stock-transfers/:id/'+action, ...write, async (req,res) =>
      res.json(await service().action(currentAuthUser(res),String(req.params.id),action)));
  }
  return router;
}

export const transferErrorHandler: ErrorRequestHandler = domainErrorHandler(TransferError);
