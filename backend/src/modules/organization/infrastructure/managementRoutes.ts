import { Router, type RequestHandler } from 'express';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { HttpError } from '../../../shared/http/error-handler.js';
import type { ManagementReadPort } from '../application/ManagementReadPort.js';

export function createManagementRouter(getRepo: () => ManagementReadPort, isAvailable: () => boolean = () => true): Router {
  const router = Router();
  const available: RequestHandler = (_req, _res, next) => {
    if (!isAvailable()) throw new HttpError(503, 'Las consultas operativas requieren PostgreSQL.');
    next();
  };
  router.get('/admin/overview', requireRole(ROLES.ADMINISTRADOR), available, requirePermission('dashboard:view'), async (req, res) => {
    const user = currentAuthUser(res);
    const branchId = req.query.branchId;
    if (branchId !== undefined && (typeof branchId !== 'string' || !/^\d+$/.test(branchId))) {
      throw new HttpError(400, 'Sucursal inválida.');
    }
    const overview = await getRepo().overview(user.branchId, branchId);
    // Role and account directories require a separate permission from dashboard metrics.
    res.json(user.permissions.includes('users:manage') ? overview : {...overview, users: [], roles: []});
  });
  router.get('/workspace/inventory', requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO), available, requirePermission('inventory:read'), async (_req, res) => {
    res.json(await getRepo().inventory(currentAuthUser(res).branchId));
  });
  return router;
}
