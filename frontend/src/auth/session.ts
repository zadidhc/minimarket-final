export type SessionUser = {
  id: string;
  username: string;
  fullName: string;
  role: string;
  branchId?: string;
  branchName?: string;
  permissions?: string[];
};
export type Session = { token: string; expiresAt: string; user: SessionUser };

const STORAGE_KEY = 'minimarket.session';
export const SESSION_EXPIRED_EVENT = 'minimarket:session-expired';

/** La sesión se guarda en sessionStorage: se borra al cerrar la pestaña o el navegador. */
export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session.token || Date.parse(session.expiresAt) <= Date.now()) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* Sin almacenamiento disponible: la sesión dura mientras la página esté abierta. */
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nada que limpiar */
  }
}

export function authHeader(): Record<string, string> {
  const session = loadSession();
  return session ? { Authorization: `Bearer ${session.token}` } : {};
}

/** Avisa a la aplicación de que el backend rechazó el token (401) para volver a la pantalla de inicio de sesión. */
export function notifySessionExpired(): void {
  clearSession();
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}
