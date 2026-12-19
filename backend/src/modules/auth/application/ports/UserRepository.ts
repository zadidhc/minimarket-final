import type { SessionIdentity, UserCredentials } from '../../domain/User.js';

/** Puerto de salida: consulta de usuarios para la autenticación. */
export interface UserRepository {
  findByUsername(username: string): Promise<UserCredentials | null>;
  findSessionByUsername(username: string): Promise<SessionIdentity | null>;
}
