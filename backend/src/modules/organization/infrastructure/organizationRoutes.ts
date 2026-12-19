import { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import { HttpError } from '../../../shared/http/error-handler.js';
import { ROLES } from '../../auth/domain/User.js';
import { currentAuthUser, requirePermission, requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { OrganizationService, type OrganizationRepository } from '../application/OrganizationService.js';
import { OrganizationError, type OrganizationErrorKind } from '../domain/OrganizationError.js';

const statusCodes: Record<OrganizationErrorKind, number> = {
  invalid: 400,
  forbidden: 403,
  'not-found': 404,
  conflict: 409,
};

export const organizationErrorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (!(error instanceof OrganizationError)) {
    next(error);
    return;
  }
  res.status(statusCodes[error.kind]).json({ error: error.message });
};

export function createOrganizationRouter(getRepo: () => OrganizationRepository, isAvailable: () => boolean = () => true): Router {
  const router = Router();
  const available: RequestHandler = (_req, _res, next) => {
    if (!isAvailable()) throw new HttpError(503, 'La configuración requiere PostgreSQL.');
    next();
  };
  const admin = [requireRole(ROLES.ADMINISTRADOR), available, requirePermission('organization:manage')];
  const service = () => new OrganizationService(getRepo());

  router.get('/workspace/business', async (_req, res) => {
    const actor = currentAuthUser(res);
    const business = await service().business(actor);
    const canManage = actor.role === ROLES.ADMINISTRADOR && actor.permissions.includes('organization:manage');
    res.set('Cache-Control', 'no-store').json(canManage ? business : {
      trade_name: business.trade_name,
      logo_url: business.logo_url,
    });
  });
  router.put('/admin/business', ...admin, async (req, res) => {
    res.json(await service().updateBusiness(currentAuthUser(res), req.body));
  });
  router.get('/admin/branches', ...admin, async (_req, res) => {
    res.json(await service().branches(currentAuthUser(res)));
  });
  router.get('/admin/geography', ...admin, async (_req, res) => {
    res.json(await service().geography(currentAuthUser(res)));
  });
  router.post('/admin/branches', ...admin, async (req, res) => {
    res.status(201).json(await service().saveBranch(currentAuthUser(res), null, req.body));
  });
  router.put('/admin/branches/:id', ...admin, async (req, res) => {
    res.json(await service().saveBranch(currentAuthUser(res), String(req.params.id), req.body));
  });
  router.delete('/admin/branches/:id', ...admin, async (req, res) => {
    res.json(await service().deleteBranch(currentAuthUser(res), String(req.params.id)));
  });
  router.patch('/admin/branches/:id/status', ...admin, async (req, res) => {
    res.json(await service().setBranchStatus(currentAuthUser(res), String(req.params.id), req.body));
  });
  return router;
}
