import { Router, type ErrorRequestHandler } from 'express';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import type { RoleAccessService } from '../application/RoleAccessService.js';
import { RoleAccessError } from '../domain/RoleAccess.js';

export function createRoleAccessRouter(service: () => RoleAccessService) {
  const router = Router();
  const guard = [requireRole(ROLES.ADMINISTRADOR), requirePermission('users:manage')];
  router.get('/admin/role-access', ...guard, async (_req, res)=>{
    res.set('Cache-Control','private, no-store').json(await service().view(currentAuthUser(res)));
  });
  router.put('/admin/role-access/:id', ...guard, async (req, res)=>{
    res.set('Cache-Control','private, no-store').json(await service().save(currentAuthUser(res), req.params.id, req.body));
  });
  return router;
}

export const roleAccessErrorHandler: ErrorRequestHandler = (err:unknown,_req,res,next)=>{
  if (!(err instanceof RoleAccessError)) { next(err); return; }
  res.status(err.statusCode).json({ error: err.code });
};
