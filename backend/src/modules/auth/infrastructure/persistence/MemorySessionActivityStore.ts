import { SESSION_IDLE_MS, type SessionActivityStore } from '../../application/ports/SessionActivityStore.js';

type Active = { userId: string; last: number; expires: number };

/** Adaptador solo para el modo memoria y pruebas de reloj deterministas. */
export class MemorySessionActivityStore implements SessionActivityStore {
  private readonly sessions = new Map<string, Active>();
  constructor(private readonly now: () => number = Date.now) {}

  private expired(value: Active, instant: number): boolean {
    return instant >= value.expires || instant-value.last >= SESSION_IDLE_MS;
  }
  async start(sessionId: string, userId: string, expiresAt: Date): Promise<void> {
    const instant = this.now();
    for (const [id, row] of this.sessions) if (this.expired(row, instant)) this.sessions.delete(id);
    this.sessions.set(sessionId, {userId,last:instant,expires:expiresAt.getTime()});
  }
  async touch(sessionId: string, userId: string): Promise<boolean> {
    const row = this.sessions.get(sessionId);
    const instant = this.now();
    if (!row || row.userId !== userId) return false;
    if (this.expired(row, instant)) { this.sessions.delete(sessionId); return false; }
    row.last = Math.max(row.last, instant);
    return true;
  }
  async revoke(sessionId: string, userId: string): Promise<void> {
    if (this.sessions.get(sessionId)?.userId === userId) this.sessions.delete(sessionId);
  }
}
