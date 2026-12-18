import {t,useLocale,localDateLocale} from '../../i18n';
import { useRef, useState, type FormEvent } from 'react';
import {LanguagePicker} from '../artico/LanguagePicker';
import { Symbol } from '../artico/ArticoShell';
import type { Session } from '../../auth/session';

interface LoginPageProps {
  notice?: string;
  onLogin: (session: Session) => void;
}

type FieldName = 'username' | 'password';
type FieldErrors = Partial<Record<FieldName, string>>;

const INVALID_CREDENTIALS_HELP =
  'Usuario o contraseña incorrectos. Revisa las mayúsculas de la contraseña o pide tu usuario al administrador del minimarket.';

function validate(username: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!username.trim()) errors.username = 'Ingresa tu usuario. Ejemplo: admin.tienda';
  if (!password) errors.password = 'Ingresa tu contraseña.';
  return errors;
}

export function LoginPage({ notice, onLogin }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Tras el primer intento, los errores de campo se actualizan mientras se escribe.
  const change = (field: FieldName, value: string) => {
    const nextUsername = field === 'username' ? value : username;
    const nextPassword = field === 'password' ? value : password;
    if (field === 'username') setUsername(value);
    else setPassword(value);
    if (submitted) setFieldErrors(validate(nextUsername, nextPassword));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    setError('');
    const errors = validate(username, password);
    setFieldErrors(errors);
    if (errors.username) {
      usernameRef.current?.focus();
      return;
    }
    if (errors.password) {
      passwordRef.current?.focus();
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<Session> & { error?: string };
      if (response.status === 401) throw new Error(INVALID_CREDENTIALS_HELP);
      if (!response.ok || !data.token || !data.user || !data.expiresAt) {
        throw new Error(data.error || 'No se pudo iniciar sesión. Revisa tu conexión e inténtalo de nuevo.');
      }
      onLogin({ token: data.token, expiresAt: data.expiresAt, user: data.user });
    } catch (e) {
      setPassword('');
      setError(
        e instanceof TypeError
          ? 'No se pudo conectar con el sistema. Revisa tu conexión e inténtalo de nuevo.'
          : e instanceof Error
            ? e.message
            : 'No se pudo iniciar sesión.',
      );
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setLoading(false);
    }
  };

  const describedBy = (field: FieldName, hintId?: string) =>
    [fieldErrors[field] ? `login-${field}-error` : hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="artico-login-layout">
      <header className="artico-login-header"><div className="artico-login-logo"><span className="artico-logo-icon"><Symbol name="storefront"/></span><div><strong>Minimarket Ártico</strong><small>{t("Sistema Integral de Gestión")}</small></div></div><LanguagePicker/></header>
      <main className="login-page">
      <form className="login-card" onSubmit={submit} noValidate aria-labelledby="login-title">
        <div className="brand login-brand">
          <span className="brand-mark" aria-hidden="true"><Symbol name="storefront"/></span>
        </div>
        <h1 id="login-title">{t("Iniciar sesión")}</h1>
        <p className="subtitle">{t("Accede al sistema con tus credenciales asignadas.")}</p>

        {notice && !error && (
          <div className="notice" role="status">
            <span>{t(notice)}</span>
          </div>
        )}
        {error && (
          <div className="alert" role="alert" tabIndex={-1} ref={errorRef}>
            <span>{t(error)}</span>
          </div>
        )}

        <div className={`field${fieldErrors.username ? ' field-error' : ''}`}>
          <label htmlFor="login-username">
            {t('Usuario')}<span className="required" aria-hidden="true"> *</span>
          </label>
          <input
            ref={usernameRef}
            id="login-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
            required
            aria-invalid={Boolean(fieldErrors.username)}
            aria-describedby={describedBy('username', 'login-username-hint')}
            value={username}
            placeholder={t("Ingresa tu usuario")}
            onChange={(e) => change('username', e.target.value)}
            disabled={loading}
            autoFocus
          />
          {fieldErrors.username ? (
            <p className="field-feedback" id="login-username-error">{t(fieldErrors.username)}</p>
          ) : (
            <p className="field-hint" id="login-username-hint">{t("El que te asignó el administrador. Ejemplo: admin.tienda")}</p>
          )}
        </div>

        <div className={`field${fieldErrors.password ? ' field-error' : ''}`}>
          <label htmlFor="login-password">
            {t('Contraseña')}<span className="required" aria-hidden="true"> *</span>
          </label>
          <div className="password-box">
            <input
              ref={passwordRef}
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={describedBy('password', 'login-password-hint')}
              value={password}
              placeholder={t("Ingresa tu contraseña")}
              onChange={(e) => change('password', e.target.value)}
              disabled={loading}
            />
            <button
              type="button"
              className="btn-link password-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-controls="login-password"
              aria-label={t(showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña')}
            >
              {t(showPassword ? 'Ocultar' : 'Mostrar')}
            </button>
          </div>
          {fieldErrors.password ? (
            <p className="field-feedback" id="login-password-error">{t(fieldErrors.password)}</p>
          ) : (
            <p className="field-hint" id="login-password-hint">{t("Distingue mayúsculas y minúsculas.")}</p>
          )}
        </div>

        <button type="submit" className="primary login-submit" disabled={loading} aria-busy={loading}>
          {t(loading ? 'Iniciando sesión…' : 'Ingresar al sistema')}
        </button>

        <p className="login-help">
          {t('¿No tienes usuario u olvidaste tu contraseña? Pídeselo al administrador del minimarket.')}
        </p>
      </form>
    </main>
    <footer className="artico-login-footer">{t("Minimarket Ártico · Sistema Integral de Gestión")}</footer>
    </div>
  );
}
