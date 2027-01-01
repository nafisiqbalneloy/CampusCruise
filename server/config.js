// Settings come from the environment, so nothing secret lives in the code.
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createApp, loadSecret, ensureAdmin } from './app.js';

const env = process.env;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = env.DATA_DIR || join(root, 'data');
export const database = env.DATABASE_URL ? { url: env.DATABASE_URL } : { dir: join(dataDir, 'pg') };

export async function start() {
  const online = Boolean(env.VERCEL);
  if (online && !(env.DATABASE_URL && env.SESSION_SECRET && env.ADMIN_PASSWORD)) throw new Error('Set DATABASE_URL, SESSION_SECRET and ADMIN_PASSWORD');
  const app = await createApp({
    database,
    publicDir: join(root, 'public'),
    secret: loadSecret(dataDir),
    allowedDomain: env.ALLOWED_EMAIL_DOMAIN || 'uiu.ac.bd',
    secureCookie: online || env.NODE_ENV === 'production',
    behindProxy: online,
    demo: env.DEMO === '1',
  });
  const email = env.ADMIN_EMAIL || 'admin@uiu.ac.bd';
  const password = await ensureAdmin(app.db, { email, password: env.ADMIN_PASSWORD });
  return { ...app, firstLogin: password && { email, password } };
}
