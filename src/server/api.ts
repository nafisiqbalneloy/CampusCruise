// The whole API, typed from end to end: the pages call it through hono/client and get these types.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { readToken } from './auth.ts';
import { type Env, type Services, userById } from './context.ts';
import { account, COOKIE } from './routes/account.ts';
import { admin } from './routes/admin.ts';
import { bookings } from './routes/bookings.ts';
import { maps } from './routes/maps.ts';
import { rides } from './routes/rides.ts';

/** The person behind a session cookie. Banned people are logged out at once. */
export async function userFrom(services: Pick<Services, 'db' | 'secret'>, token?: string) {
  const id = readToken(services.secret, token);
  const user = id ? await userById(services.db, id) : null;
  return user?.status === 'banned' ? null : user;
}

export const createApi = (services: Services) => new Hono<Env>().basePath('/api')
  .use(bodyLimit({ maxSize: 100_000, onError: (c) => c.json({ error: 'Request too large' }, 413) }))
  .use(async (c, next) => {
    for (const [key, value] of Object.entries(services)) c.set(key as keyof Services, value as never);
    c.set('user', await userFrom(services, getCookie(c, COOKIE)));
    c.header('Cache-Control', 'no-store');
    await next();
  })
  .onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message || 'Check what you typed' }, err.status);
    console.error(err);
    return c.json({ error: 'Something went wrong' }, 500);
  })
  .notFound((c) => c.json({ error: 'Unknown API route' }, 404))
  .route('/', account)
  .route('/', maps)
  .route('/', rides)
  .route('/', bookings)
  .route('/', admin);

export type Api = ReturnType<typeof createApi>;
