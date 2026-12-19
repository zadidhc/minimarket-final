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
  const canReadInventory = [requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO), available, requirePermission('inventory:read')];
  router.get('/workspace/inventory', ...canReadInventory, async (_req, res) => {
    res.json(await getRepo().inventory(currentAuthUser(res).branchId));
  });
  router.get('/workspace/inventory/availability', ...canReadInventory, async (req,res) => {
    const raw = req.query.ids;
    const ids = typeof raw === 'string' && raw.length <= 1024 ? raw.split(',') : [];
    if (!ids.length || ids.length > 50 || ids.some(id=>!/^[1-9]\d{0,18}$/.test(id) || BigInt(id)>9223372036854775807n)) {
      throw new HttpError(400, 'Identificadores de producto no válidos.');
    }
    res.set('Cache-Control','no-store').json(await getRepo().inventoryAvailability(currentAuthUser(res).branchId, [...new Set(ids)]));
  });
  router.get('/workspace/inventory/list', ...canReadInventory, async (req, res) => {
    const {q = '', page = '1', pageSize = '10'} = req.query;
    if (typeof q !== 'string' || q.length > 160 || q.includes('\u0000') ||
        typeof page !== 'string' || !/^[1-9]\d{0,8}$/.test(page) ||
        typeof pageSize !== 'string' || !/^[1-9]\d?$/.test(pageSize) || Number(pageSize) > 50) {
      throw new HttpError(400, 'Filtros de existencias no válidos.');
    }
    res.set('Cache-Control','no-store').json(await getRepo().inventoryPage(currentAuthUser(res).branchId, {
      q: q.trim(), page: Number(page), pageSize: Number(pageSize),
    }));
  });
  return router;
}
