/** Persistencia autoritativa de actividad. Nunca recibe un token portador. */
export interface SessionActivityStore {
  start(sessionId: string, userId: string, expiresAt: Date): Promise<void>;
  /** Comprueba y actualiza el reloj de actividad como una sola operación; false nunca revive una sesión vencida. */
  touch(sessionId: string, userId: string): Promise<boolean>;
  revoke(sessionId: string, userId: string): Promise<void>;
}

export const SESSION_IDLE_MS = 30 * 60 * 1000;
