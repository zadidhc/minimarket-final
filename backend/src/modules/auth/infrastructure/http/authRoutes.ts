import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { AuthError, ROLES, type AuthUser } from '../../domain/User.js';
import type { AuthService } from '../../application/use-cases/AuthService.js';

const bearerToken = (req: Request): string | undefined => {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
};

function currentAuthUser(res: Response): AuthUser {
  const user = res.locals.user as AuthUser | undefined;
  if (!user) {
    throw new AuthError('Tu sesión no es válida o expiró. Inicia sesión nuevamente.', 401);
  }
  return user;
}

/** Middleware: exige un token válido y deja el usuario en res.locals.user. */
export function requireAuth(service: AuthService): RequestHandler {
  return (req, res, next) => {
    try {
      res.locals.user = service.authenticate(bearerToken(req));
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Middleware: exige que el usuario autenticado tenga uno de los roles permitidos. */
export function requireRole(...allowedRoles: string[]): RequestHandler {
  return (_req, res, next) => {
    try {
      const user = currentAuthUser(res);
      if (!allowedRoles.includes(user.role)) {
        throw new AuthError('No tienes permiso para realizar esta operación.', 403);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Middleware: exige que el rol del usuario posea al menos todos los permisos requeridos. */
export function requirePermission(...requiredPermissions: string[]): RequestHandler {
  return (_req, res, next) => {
    try {
      const user = currentAuthUser(res);
      const granted = new Set(user.permissions);
      if (!requiredPermissions.every((perm) => granted.has(perm))) {
        throw new AuthError('No tienes los permisos necesarios para esta operación.', 403);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Middleware: restringe la operación a la sucursal asignada al usuario,
 * salvo para ADMINISTRADOR que puede operar sobre cualquier sucursal.
 */
export function requireBranchScope(
  resolveTargetBranchId: (req: Request) => string | undefined,
): RequestHandler {
  return (req, res, next) => {
    try {
      const user = currentAuthUser(res);
      if (user.role === ROLES.ADMINISTRADOR) {
        next();
        return;
      }
      const targetBranchId = resolveTargetBranchId(req);
      if (targetBranchId && targetBranchId !== user.branchId) {
        throw new AuthError('No puedes operar sobre una sucursal distinta a la asignada.', 403);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createAuthRouter(service: AuthService): Router {
  const router = Router();

  router.post('/login', (req, res, next) => {
    service
      .login(req.body?.username, req.body?.password)
      .then((session) => res.json(session))
      .catch(next);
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

export function authErrorHandler(error: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (error instanceof AuthError) {
    if (error.statusCode === 401) {
      res.set('WWW-Authenticate', 'Bearer');
    }
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}
