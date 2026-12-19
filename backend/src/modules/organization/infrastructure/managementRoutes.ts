import { Router } from 'express';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { HttpError } from '../../../shared/http/error-handler.js';
import type { ManagementReadPort } from '../application/ManagementReadPort.js';

export function createManagementRouter(getRepo: () => ManagementReadPort): Router {
  const router = Router();
  router.get('/admin/overview', requireRole(ROLES.ADMINISTRADOR), requirePermission('dashboard:view'), async (req, res) => {
    const user = currentAuthUser(res);
    const branchId = req.query.branchId;
    if (branchId !== undefined && (typeof branchId !== 'string' || !/^\d+$/.test(branchId))) {
      throw new HttpError(400, 'Sucursal inválida.');
    }
    const overview = await getRepo().overview(user.branchId, branchId);
    // Role and account directories require a separate permission from dashboard metrics.
    res.json(user.permissions.includes('users:manage') ? overview : {...overview, users: [], roles: []});
  });
  router.get('/workspace/inventory', requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO), requirePermission('inventory:read'), async (_req, res) => {
    res.json(await getRepo().inventory(currentAuthUser(res).branchId));
  });
  return router;
}
