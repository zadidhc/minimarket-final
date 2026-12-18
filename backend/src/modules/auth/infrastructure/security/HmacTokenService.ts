import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthUser } from '../../domain/User.js';
import type { IssuedToken, TokenService } from '../../application/ports/TokenService.js';

interface TokenPayload extends AuthUser {
  exp: number;
}

const encode = (value: string | Buffer): string => Buffer.from(value).toString('base64url');

/**
 * Token firmado con HMAC-SHA256: <datos en base64url>.<firma en base64url>.
 * No se guarda en el servidor; cerrar sesión consiste en que el cliente descarte el token.
 */
export class HmacTokenService implements TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number,
    private readonly now: () => number = Date.now,
  ) {
    if (secret.length < 32) {
      throw new Error('El secreto de firma debe tener al menos 32 caracteres.');
    }
  }

  private sign(data: string): string {
    return createHmac('sha256', this.secret).update(data).digest('base64url');
  }

  issue(user: AuthUser): IssuedToken {
    const exp = Math.floor(this.now() / 1000) + this.ttlSeconds;
    const payload: TokenPayload = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      branchId: user.branchId,
      branchName: user.branchName,
      permissions: [...user.permissions],
      exp,
    };
    const data = encode(JSON.stringify(payload));
    return { token: `${data}.${this.sign(data)}`, expiresAt: new Date(exp * 1000) };
  }

  verify(token: string): AuthUser | null {
    const [data, signature, extra] = token.split('.');
    if (!data || !signature || extra !== undefined) {
      return null;
    }
    const expected = Buffer.from(this.sign(data));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      return null;
    }
    try {
      const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as Partial<TokenPayload>;
      if (typeof payload.exp !== 'number' || payload.exp * 1000 <= this.now()) {
        return null;
      }
      if (
        ![payload.id, payload.username, payload.fullName, payload.role, payload.branchId, payload.branchName].every(
          (v) => typeof v === 'string',
        ) ||
        !Array.isArray(payload.permissions) ||
        !payload.permissions.every((p) => typeof p === 'string')
      ) {
        return null;
      }
      return {
        id: payload.id!,
        username: payload.username!,
        fullName: payload.fullName!,
        role: payload.role!,
        branchId: payload.branchId!,
        branchName: payload.branchName!,
        permissions: [...payload.permissions],
      };
    } catch {
      return null;
    }
  }
}
