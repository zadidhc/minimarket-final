import { normalizeUsername, type SessionIdentity, type UserCredentials } from '../../domain/User.js';
import type { UserRepository } from '../../application/ports/UserRepository.js';

/** Adaptador en memoria para pruebas y para PERSISTENCE=memory. */
export class MemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, UserCredentials>();

  constructor(initialUsers: UserCredentials[] = []) {
    initialUsers.forEach((user) => this.add(user));
  }

  add(user: UserCredentials): void {
    this.users.set(normalizeUsername(user.username), { ...user, username: normalizeUsername(user.username) });
  }

  async findByUsername(username: string): Promise<UserCredentials | null> {
    const user = this.users.get(normalizeUsername(username));
    return user ? { ...user } : null;
  }

  async findSessionByUsername(username: string): Promise<SessionIdentity | null> {
    const user = await this.findByUsername(username);
    if (!user) return null;
    const { passwordHash: _credential, ...identity } = user;
    return identity;
  }
}
