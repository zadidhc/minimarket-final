import {
  ACTIVE_USER_STATUS,
  AuthError,
  normalizeUsername,
  type AuthSession,
  type AuthUser,
} from '../../domain/User.js';
import type { PasswordHasher } from '../ports/PasswordHasher.js';
import type { TokenService } from '../ports/TokenService.js';
import type { UserRepository } from '../ports/UserRepository.js';

const INVALID_CREDENTIALS = 'Usuario o contraseña incorrectos.';

export class AuthService {
  /** Hash de una contraseña inexistente: se verifica igual cuando el usuario no existe para no revelarlo por tiempo de respuesta. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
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
    const roleActive = (user.roleStatus ?? ACTIVE_USER_STATUS) === ACTIVE_USER_STATUS;
    if (!passwordOk || user.status !== ACTIVE_USER_STATUS || !roleActive) {
      throw new AuthError(INVALID_CREDENTIALS);
    }

    const authUser: AuthUser = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      branchId: user.branchId,
      branchName: user.branchName,
      permissions: [...user.permissions],
    };
    const issued = this.tokens.issue(authUser);
    return { token: issued.token, expiresAt: issued.expiresAt.toISOString(), user: authUser };
  }

  authenticate(token: string | undefined): AuthUser {
    const user = token ? this.tokens.verify(token) : null;
    if (!user) {
      throw new AuthError('Tu sesión no es válida o expiró. Inicia sesión nuevamente.');
    }
    return user;
  }
}
