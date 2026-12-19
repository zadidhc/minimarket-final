import {Feedback} from '../ui/Feedback';
import {FormField} from '../ui/FormComponents';
import {t} from '../../i18n';
import { useRef, useState, type FormEvent } from 'react';
import {LanguagePicker} from '../artico/LanguagePicker';
import {useFieldValidation} from '../artico/useFieldValidation';
import { Symbol } from '../artico/ArticoShell';
import type { Session } from '../../auth/session';
import './login-password.css';

interface LoginPageProps {
  notice?: string;
  onLogin: (session: Session) => void;
}

type FieldName = 'username' | 'password';
type FieldErrors = Partial<Record<FieldName, string>>;

const INVALID_CREDENTIALS_HELP =
  'Usuario o contraseña incorrectos. Revisa las mayúsculas de la contraseña o pide tu usuario al administrador del minimarket.';

function PasswordEye({visible}:{visible:boolean}) {
  return <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {visible ? <>
      <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M6.2 6.2C4.4 7.6 3 9.6 2 12c2 4.7 5.7 7 10 7 2 0 3.8-.5 5.4-1.6M10 5.2c.6-.1 1.3-.2 2-.2 4.3 0 8 2.3 10 7-.5 1.2-1.2 2.2-2 3.1"/>
    </> : <>
      <path d="M2 12c2-4.7 5.7-7 10-7s8 2.3 10 7c-2 4.7-5.7 7-10 7s-8-2.3-10-7z"/>
      <circle cx="12" cy="12" r="2.8"/>
    </>}
  </svg>;
}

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
  const validation=useFieldValidation(validate(username,password),key=>'login-'+key);
  const fieldErrors={username:validation.visible('username'),password:validation.visible('password')};
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);


  const change = (field: FieldName, value: string) => {
    if (field === 'username') setUsername(value);
    else setPassword(value);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if(!validation.check())return;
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
      setShowPassword(false);
      validation.reset();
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
          <Feedback tone="info" title="Estado de la sesión" detail={notice}/>
        )}
        {error && (
          <Feedback tone="error" title="Revisa el inicio de sesión" detail={error} tabIndex={-1} ref={errorRef}/>
        )}

        <FormField id="login-username" label="Usuario" required error={fieldErrors.username} hint="El que te asignó el administrador. Ejemplo: admin.tienda">
          <input
            onBlur={()=>validation.mark('username')}
            id="login-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
            required
            aria-invalid={Boolean(fieldErrors.username)}
            value={username}
            placeholder={t("Ingresa tu usuario")}
            onChange={(e) => change('username', e.target.value)}
            disabled={loading}
            autoFocus
          />
        </FormField>
        <FormField id="login-password" label="Contraseña" required error={fieldErrors.password} hint="Distingue mayúsculas y minúsculas.">
          {attrs=>
          <div className="password-box">
            <input
              onBlur={()=>validation.mark('password')}
              {...attrs}
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              aria-invalid={Boolean(fieldErrors.password)}
              value={password}
              placeholder={t("Ingresa tu contraseña")}
              onChange={(e) => change('password', e.target.value)}
              disabled={loading}
            />
            <button
              type="button"
              className="password-toggle login-password-toggle"
              disabled={loading}
              onClick={() => setShowPassword((v) => !v)}
              aria-controls="login-password"
              aria-label={t(showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña')}
              title={t(showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña')}
            >
              <PasswordEye visible={showPassword}/>
            </button>
          </div>
          }
        </FormField>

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
