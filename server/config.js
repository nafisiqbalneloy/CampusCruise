// Settings come from the environment, so nothing secret lives in the code.
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createApp, loadSecret, ensureAdmin } from './app.js';
import { addDemo } from './demo.js';

const env = process.env;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = env.DATA_DIR || join(root, 'data');
// Online without DATABASE_URL the app still opens, on a database in memory: visitors can look around, nobody can sign up.
export const temporary = Boolean(env.VERCEL) && !env.DATABASE_URL;
export const database = env.DATABASE_URL ? { url: env.DATABASE_URL } : temporary ? {} : { dir: join(dataDir, 'pg') };

export async function start() {
  const online = Boolean(env.VERCEL);
  if (online && !(env.SESSION_SECRET && env.ADMIN_PASSWORD)) throw new Error('Set SESSION_SECRET and ADMIN_PASSWORD');
  let shared;
  const app = await createApp({
    beforeReply: temporary ? () => shared.save() : undefined,
    database,
    publicDir: join(root, 'public'),
    secret: loadSecret(dataDir),
    allowedDomain: env.ALLOWED_EMAIL_DOMAIN || 'uiu.ac.bd',
    secureCookie: online || env.NODE_ENV === 'production',
    behindProxy: online,
    push: { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
    demo: env.DEMO === '1' || temporary,
    temporary,
  });
  const email = env.ADMIN_EMAIL || 'admin@uiu.ac.bd';
  const password = await ensureAdmin(app.db, { email, password: env.ADMIN_PASSWORD });
  if (temporary) {
    await addDemo(app.db, app.geo); // the same people get the same ids in every copy
    shared = (await import('./preview.js')).sharePreview(app.db);
    app.handler = shared.wrap(app.handler);
  }
  return { ...app, firstLogin: password && { email, password } };
}
