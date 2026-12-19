import { type ErrorRequestHandler, Router, type Request, type RequestHandler, type Response } from 'express';
import { AuthError, ROLES, type AuthUser } from '../../domain/User.js';
import { domainErrorHandler } from '../../../../shared/http/routeHelpers.js';
import type { AuthService } from '../../application/use-cases/AuthService.js';

const bearerToken = (req: Request): string | undefined => {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
};

export function currentAuthUser(res: Response): AuthUser {
  const user = res.locals.user as AuthUser | undefined;
  if (!user) {
    throw new AuthError('Tu sesión no es válida o expiró. Inicia sesión nuevamente.', 401);
  }
  return user;
}

/** Middleware: exige un token válido y deja el usuario en res.locals.user. */
export function requireAuth(service: AuthService): RequestHandler {
  return async (req, res, next) => {
    try {
      res.locals.user = await service.authenticateCurrent(bearerToken(req));
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Evalúa una política de autorización sin duplicar el manejo de errores. */
function authorize(check: (user: AuthUser, req: Request) => void): RequestHandler {
  return (req, res, next) => {
    check(currentAuthUser(res), req);
    next();
  };
}

/** Middleware: exige que el usuario autenticado tenga uno de los roles permitidos. */
export function requireRole(...allowedRoles: string[]): RequestHandler {
  return authorize((user) => {
    if (!allowedRoles.includes(user.role)) {
      throw new AuthError('No tienes permiso para realizar esta operación.', 403);
    }
  });
}

/** Middleware: exige que el rol del usuario posea todos los permisos requeridos. */
export function requirePermission(...requiredPermissions: string[]): RequestHandler {
  return authorize((user) => {
    const granted = new Set(user.permissions);
    if (!requiredPermissions.every((perm) => granted.has(perm))) {
      throw new AuthError('No tienes los permisos necesarios para esta operación.', 403);
    }
  });
}

/** Restringe la operación a la sucursal asignada, excepto para ADMINISTRADOR. */
export function requireBranchScope(
  resolveTargetBranchId: (req: Request) => string | undefined,
): RequestHandler {
  return authorize((user, req) => {
    if (user.role === ROLES.ADMINISTRADOR) return;
    const targetBranchId = resolveTargetBranchId(req);
    if (targetBranchId && targetBranchId !== user.branchId) {
      throw new AuthError('No puedes operar sobre una sucursal distinta a la asignada.', 403);
    }
  });
}

export function createAuthRouter(service: AuthService): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    res.json(await service.login(req.body?.username, req.body?.password));
  });

  router.get('/me', requireAuth(service), (_req, res) => {
    res.json({ user: res.locals.user as AuthUser });
  });

  // El token no se guarda en el servidor: cerrar sesión es descartarlo en el cliente.
  router.post('/logout', requireAuth(service), (_req, res) => {
    res.status(204).end();
  });

  return router;
}

export const authErrorHandler: ErrorRequestHandler = domainErrorHandler(AuthError, (error, res) => {
  if (error.statusCode === 401) res.set('WWW-Authenticate', 'Bearer');
});
