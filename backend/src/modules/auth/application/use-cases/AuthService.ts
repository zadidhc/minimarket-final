import {
  ACTIVE_USER_STATUS,
  AuthError,
  normalizeUsername,
  type AuthSession,
  type SessionIdentity,
  type AuthUser,
} from '../../domain/User.js';
import type { PasswordHasher } from '../ports/PasswordHasher.js';
import type { TokenService } from '../ports/TokenService.js';
import type { UserRepository } from '../ports/UserRepository.js';
import type { SessionActivityStore } from '../ports/SessionActivityStore.js';

const INVALID_CREDENTIALS = 'Usuario o contraseña incorrectos.';
const INVALID_SESSION = 'Tu sesión no es válida o expiró. Inicia sesión nuevamente.';
const enabled = (user: SessionIdentity) =>
  user.status === ACTIVE_USER_STATUS &&
  (user.roleStatus ?? ACTIVE_USER_STATUS) === ACTIVE_USER_STATUS &&
  (user.branchStatus ?? 'ACTIVA') === 'ACTIVA';

function publicUser(user: SessionIdentity): AuthUser {
  return {
    id: user.id, username: user.username, fullName: user.fullName,
    role: user.role, branchId: user.branchId, branchName: user.branchName,
    permissions: [...user.permissions],
  };
}

export class AuthService {
  /** Hash de una contraseña inexistente: se verifica igual cuando el usuario no existe para no revelarlo por tiempo de respuesta. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly sessions: SessionActivityStore,
  ) {}

  async login(rawUsername: unknown, rawPassword: unknown): Promise<AuthSession> {
    const username = normalizeUsername(rawUsername);
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    if (!username || !password) {
      throw new AuthError('Ingresa tu usuario y tu contraseña.', 400);
    }

    const user = await this.users.findByUsername(username);
    if (!user) {
      this.dummyHash ??= this.hasher.hash('contraseña-inexistente');
      await this.hasher.verify(password, await this.dummyHash);
      throw new AuthError(INVALID_CREDENTIALS);
    }

    const passwordOk = await this.hasher.verify(password, user.passwordHash);
    if (!passwordOk || !enabled(user)) {
      throw new AuthError(INVALID_CREDENTIALS);
    }

    const authUser = publicUser(user);
    const issued = this.tokens.issue(authUser);
    await this.sessions.start(issued.sessionId, authUser.id, issued.expiresAt);
    return { token: issued.token, expiresAt: issued.expiresAt.toISOString(), user: authUser };
  }

  async authenticateCurrent(token: string | undefined): Promise<AuthUser> {
    const signed = token ? this.tokens.verify(token) : null;
    if (!signed) throw new AuthError(INVALID_SESSION);
    const issued = signed.user;
    const live = await this.users.findSessionByUsername(issued.username);
    const current = new Set(live?.permissions ?? []);
    const previous = new Set(issued.permissions);
    if (!live || !enabled(live) || live.id !== issued.id ||
        live.role !== issued.role || live.branchId !== issued.branchId ||
        current.size !== previous.size || [...previous].some(permission => !current.has(permission))) {
      await this.sessions.revoke(signed.sessionId, issued.id);
      throw new AuthError(INVALID_SESSION);
    }
    if (!await this.sessions.touch(signed.sessionId, issued.id)) throw new AuthError(INVALID_SESSION);
    return publicUser(live);
  }

  async logout(token: string | undefined): Promise<void> {
    const signed = token ? this.tokens.verify(token) : null;
    if (!signed) throw new AuthError(INVALID_SESSION);
    await this.sessions.revoke(signed.sessionId, signed.user.id);
  }
}
