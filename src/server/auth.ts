import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';

export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(pw: string, stored: string) {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(pw, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('base64url');

/** Signed, expiring session token: "<userId>.<expiresMs>.<signature>" */
export function makeToken(secret: string, userId: number, ttlMs = 7 * 24 * 3600 * 1000) {
  const body = `${userId}.${Date.now() + ttlMs}`;
  return `${body}.${sign(secret, body)}`;
}

export function readToken(secret: string, token?: string): number | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts as [string, string, string];
  const good = sign(secret, `${id}.${exp}`);
  const a = Buffer.from(sig), b = Buffer.from(good);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(exp) < Date.now()) return null;
  return Number(id);
}
