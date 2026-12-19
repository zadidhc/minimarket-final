export const ROLES = {
  ADMINISTRADOR: 'ADMINISTRADOR',
  ALMACENERO: 'ALMACENERO',
  CAJERO: 'CAJERO',
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

/** Usuario autenticado tal como lo conoce el resto del sistema (sin datos sensibles). */
export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: string;
  branchId: string;
  branchName: string;
  permissions: string[];
}

/** Estado vigente necesario para autorizar una sesión, sin contraseña. */
export interface SessionIdentity extends AuthUser {
  status: string;
  roleStatus?: string;
  branchStatus?: string;
}

/** Datos que el puerto de persistencia entrega para validar credenciales. */
export interface UserCredentials extends SessionIdentity {
  passwordHash: string;
}

/** Sesión emitida tras un inicio de sesión correcto. */
export interface AuthSession {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export const ACTIVE_USER_STATUS = 'ACTIVO';
export const MIN_PASSWORD_LENGTH = 8;
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

export class AuthError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

/** Los nombres de usuario se guardan y comparan en minúsculas y sin espacios alrededor. */
export function normalizeUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}
