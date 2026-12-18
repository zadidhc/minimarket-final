import { Router } from 'express';
import { ROLES, type AuthUser } from '../../auth/domain/User.js';
import { requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { HttpError } from '../../../shared/http/error-handler.js';
import type { ManagementReadPort } from '../application/ManagementReadPort.js';

export function createManagementRouter(getRepo: () => ManagementReadPort) {
  const router = Router();
  router.get('/admin/overview', requireRole(ROLES.ADMINISTRADOR), async (req, res, next) => {
    try {
      const user = res.locals.user as AuthUser;
      const branchId = req.query.branchId;
      if (branchId !== undefined && (typeof branchId !== 'string' || !/^\d+$/.test(branchId))) {
        throw new HttpError(400, 'Sucursal inválida.');
      }
      res.json(await getRepo().overview(user.branchId, branchId));
    } catch (e) { next(e); }
  });
  router.get('/workspace/inventory', requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO), async (_req, res, next) => {
    try {
      const user = res.locals.user as AuthUser;
      res.json(await getRepo().inventory(user.branchId));
    } catch (e) { next(e); }
  });
  return router;
}
