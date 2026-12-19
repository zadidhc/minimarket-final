import type { PrismaClient } from '../../../../generated/prisma/client.js';
import { SESSION_IDLE_MS, type SessionActivityStore } from '../../application/ports/SessionActivityStore.js';

export class PrismaSessionActivityStore implements SessionActivityStore {
  constructor(private readonly db: PrismaClient) {}

  async start(sessionId: string, userId: string, expiresAt: Date): Promise<void> {
    await this.db.$executeRaw`
      INSERT INTO public.auth_sessions(session_id,user_id,last_seen_at,expires_at)
      VALUES (${sessionId}::uuid,${userId}::bigint,statement_timestamp(),${expiresAt}::timestamptz)
    `;
  }

  async touch(sessionId: string, userId: string): Promise<boolean> {
    // Una sola actualización serializa toques concurrentes y evita reactivar una fila vencida.
    const affected = await this.db.$executeRaw`
      UPDATE public.auth_sessions
      SET last_seen_at = greatest(last_seen_at, clock_timestamp())
      WHERE session_id = ${sessionId}::uuid AND user_id = ${userId}::bigint
        AND expires_at > clock_timestamp()
        AND last_seen_at > clock_timestamp() - (${SESSION_IDLE_MS}::bigint * interval '1 millisecond')
    `;
    return affected === 1;
  }

  async revoke(sessionId: string, userId: string): Promise<void> {
    await this.db.$executeRaw`
      DELETE FROM public.auth_sessions WHERE session_id = ${sessionId}::uuid AND user_id = ${userId}::bigint
    `;
  }
}
