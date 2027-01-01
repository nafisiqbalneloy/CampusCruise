// Connects the app to its settings, once per server. Nothing secret lives in the code.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { hashPassword } from './auth.ts';
import type { Services } from './context.ts';
import { type Db, openLocal, openOnline } from './db/client.ts';
import { users } from './db/schema.ts';
import { makeGeo } from './geo.ts';
import { makePush } from './push.ts';

/** On your own computer the key that signs cookies is made once and kept in the data folder. */
function localSecret(dir: string) {
  const file = join(dir, 'session.secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(dir, { recursive: true });
  const secret = randomBytes(32).toString('hex');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export async function ensureAdmin(db: Db, email: string, password?: string) {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).limit(1);
  if (row) return;
  const pw = password ?? randomBytes(6).toString('base64url');
  await db.insert(users).values({ name: 'Admin', email, pass_hash: hashPassword(pw), student_id: 'ADMIN', role: 'admin', status: 'approved' }).onConflictDoNothing();
  if (!password) console.log(`\n  First run: admin login  ${email}  /  ${pw}\n  (set ADMIN_EMAIL and ADMIN_PASSWORD to choose your own)\n`);
}

async function start(): Promise<Services> {
  const env = process.env, online = Boolean(env.VERCEL), dir = env.DATA_DIR ?? './data';
  if (online && !(env.DATABASE_URL && env.SESSION_SECRET && env.ADMIN_PASSWORD)) throw new Error('Set DATABASE_URL, SESSION_SECRET and ADMIN_PASSWORD');
  const db = env.DATABASE_URL ? await openOnline(env.DATABASE_URL) : await openLocal(join(dir, 'pg'));
  await ensureAdmin(db, env.ADMIN_EMAIL ?? 'admin@uiu.ac.bd', env.ADMIN_PASSWORD);
  return {
    db, geo: makeGeo(db, env.MAPS === 'off' ? async () => { throw new Error('switched off'); } : undefined), push: makePush(db, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }),
    secret: env.SESSION_SECRET ?? localSecret(dir), allowedDomain: env.ALLOWED_EMAIL_DOMAIN ?? 'uiu.ac.bd',
    secureCookie: online, behindProxy: online, demo: env.DEMO === '1',
  };
}

const kept = globalThis as { campusCruise?: Promise<Services> }; // survives hot reloads while developing
export function services() {
  kept.campusCruise ??= start().catch((e) => { kept.campusCruise = undefined; throw e; }); // try again on the next request
  return kept.campusCruise;
}
