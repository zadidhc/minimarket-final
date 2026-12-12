import { useEffect, useState } from 'react';
import App from './App';
import { clearSession, loadSession, saveSession, SESSION_EXPIRED_EVENT, type Session } from './auth/session';
import { LoginPage } from './components/auth/LoginPage';

const LOGIN_PATH = '/login';
const PRODUCTS_PATH = '/productos';
const isProductPath = (path: string) => path === PRODUCTS_PATH || path === '/productos/nuevo' || /^\/productos\/editar\/[^/]+$/.test(path);

/**
 * Navegacion de dos pantallas sin dependencias adicionales.
 * La API del backend sigue siendo quien valida el token de acceso.
 */
export default function Root() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [notice, setNotice] = useState('');
  const [welcome, setWelcome] = useState('');
  const [pathname, setPathname] = useState(() => window.location.pathname);

  const navigate = (target: string, replace = false) => {
    if (window.location.pathname !== target) {
      if (replace) {
        window.history.replaceState(null, '', target);
      } else {
        window.history.pushState(null, '', target);
      }
    }
    setPathname(target);
  };

  // Mantiene sincronizada la ruta al utilizar Atras/Adelante en el navegador.
  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // La sesión permite acceder al listado, a nuevo y a editar, incluso tras F5.
  // Sin sesión, todas las rutas protegidas regresan al inicio de sesión.
  useEffect(() => {
    if (!session && pathname !== LOGIN_PATH) {
      navigate(LOGIN_PATH, true);
    } else if (session && !isProductPath(pathname)) {
      navigate(PRODUCTS_PATH, true);
    }
  }, [pathname, session]);

  useEffect(() => {
    const expired = () => {
      setSession(null);
      setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');
      navigate(LOGIN_PATH, true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  const login = (next: Session) => {
    saveSession(next);
    setNotice('');
    setWelcome(`¡Hola, ${next.user.fullName.split(' ')[0]}! Iniciaste sesión correctamente.`);
    setSession(next);
    navigate(PRODUCTS_PATH);
  };

  const logout = () => {
    const token = session?.token;
    clearSession();
    setSession(null);
    setNotice('Cerraste sesión correctamente.');
    navigate(LOGIN_PATH);
    if (token) {
      // El backend no guarda sesiones; la llamada solo deja constancia.
      // Si falla, la sesion local ya se descarto.
      fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
  };

  return session ? <App user={session.user} onLogout={logout} pathname={pathname} navigate={navigate} welcome={welcome} /> : <LoginPage notice={notice} onLogin={login} />;
}
