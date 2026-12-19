import { type ErrorRequestHandler, Router } from 'express';
import { currentAuthUser, requirePermission, requireRole } from '../../../auth/infrastructure/http/authRoutes.js';
import { domainErrorHandler } from '../../../../shared/http/routeHelpers.js';
import { ROLES } from '../../../auth/domain/User.js';
import type { UserAccountService } from '../../application/use-cases/UserAccountService.js';
import { UserAccountError, type CreateUserAccountInput, type UpdateUserAccountInput, type UserAccountStatus } from '../../domain/UserAccount.js';

function formData<T extends object>(body: unknown): T {
  if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).length === 0) {
    throw new UserAccountError('Datos de formulario inválidos.', 400);
  }
  return body as T;
}

export function createUserAccountRouter(getService: () => UserAccountService): Router {
  const router = Router();

  const adminOnly = requireRole(ROLES.ADMINISTRADOR);
  const usersManage = requirePermission('users:manage');

  router.get('/admin/users/options', adminOnly, usersManage, async (_req, res) => {
    const actor = currentAuthUser(res);
    res.json(await getService().options(actor));
  });
  router.get('/admin/users', adminOnly, usersManage, async (req, res) => {
    const actor = currentAuthUser(res);
    const filters: {
      q?: string;
      branchId?: string;
      role?: string;
      status?: string;
    } = {};
    if (typeof req.query.q === 'string') filters.q = req.query.q;
    if (typeof req.query.branchId === 'string') filters.branchId = req.query.branchId;
    if (typeof req.query.role === 'string') filters.role = req.query.role;
    if (typeof req.query.status === 'string') filters.status = req.query.status;
    res.json(await getService().list(actor, filters));
  });
  router.post('/admin/users', adminOnly, usersManage, async (req, res) => {
    const actor = currentAuthUser(res);
    res.status(201).json(await getService().create(actor, formData<CreateUserAccountInput>(req.body)));
  });
  router.put('/admin/users/:id', adminOnly, usersManage, async (req, res) => {
    const actor = currentAuthUser(res);
    res.json(await getService().update(actor, String(req.params.id), formData<UpdateUserAccountInput>(req.body)));
  });
  router.patch('/admin/users/:id/status', adminOnly, usersManage, async (req, res) => {
    const actor = currentAuthUser(res);
    const body = formData<{ status: UserAccountStatus }>(req.body);
    res.json(await getService().setStatus(actor, String(req.params.id), body.status));
  });
  router.delete('/admin/users/:id', adminOnly, usersManage, async (req, res) => {
    const actor = currentAuthUser(res);
    const id = String(req.params.id);
    await getService().delete(actor, id);
    res.json({ id });
  });
  return router;
}

export const userAccountErrorHandler: ErrorRequestHandler = domainErrorHandler(UserAccountError);
