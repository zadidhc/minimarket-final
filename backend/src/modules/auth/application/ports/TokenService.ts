import type { AuthUser } from '../../domain/User.js';

export interface IssuedToken {
  token: string;
  expiresAt: Date;
  sessionId: string;
}

export interface VerifiedToken {
  user: AuthUser;
  sessionId: string;
}

/** Puerto de salida: emisión y validación de tokens de sesión. */
export interface TokenService {
  issue(user: AuthUser): IssuedToken;
  /** Devuelve el usuario del token, o null si la firma no es válida o el token expiró. */
  verify(token: string): VerifiedToken | null;
}
