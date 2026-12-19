import { Router } from 'express';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { HttpError } from '../../../shared/http/error-handler.js';
import type { ManagementReadPort } from '../application/ManagementReadPort.js';

export function createManagementRouter(getRepo: () => ManagementReadPort): Router {
  const router = Router();
  router.get('/admin/overview', requireRole(ROLES.ADMINISTRADOR), async (req, res) => {
    const user = currentAuthUser(res);
    const branchId = req.query.branchId;
    if (branchId !== undefined && (typeof branchId !== 'string' || !/^\d+$/.test(branchId))) {
      throw new HttpError(400, 'Sucursal inválida.');
    }
    res.json(await getRepo().overview(user.branchId, branchId));
  });
  router.get('/workspace/inventory', requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO), async (_req, res) => {
    res.json(await getRepo().inventory(currentAuthUser(res).branchId));
  });
  return router;
}
