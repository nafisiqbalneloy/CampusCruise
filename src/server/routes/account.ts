import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import * as input from '../../lib/schemas.ts';
import { hashPassword, makeToken, verifyPassword } from '../auth.ts';
import { allow, approved, body, type Ctx, type Env, fail, ipOf, loggedIn, ratingOf, userById, vehicleOf } from '../context.ts';
import { pushSubs, routines, users, vehicles } from '../db/schema.ts';
import { addDemo } from '../demo.ts';
import { PUSH_SERVICES } from '../push.ts';

export const COOKIE = 'cc_session';
const startSession = (c: Ctx, userId: number) =>
  setCookie(c, COOKIE, makeToken(c.var.secret, userId), { path: '/', httpOnly: true, sameSite: 'Lax', maxAge: 7 * 24 * 3600, secure: c.var.secureCookie });

/** Everything the app needs to know about the person using it. */
export async function whoIs({ db }: Pick<Env['Variables'], 'db'>, user: NonNullable<Env['Variables']['user']>) {
  const [vehicle, rating, classes] = await Promise.all([
    vehicleOf(db, user.id), ratingOf(db, user.id),
    db.select({ weekday: routines.weekday, time: routines.time, place: routines.place }).from(routines).where(eq(routines.user_id, user.id)).orderBy(routines.weekday, routines.time),
  ]);
  return { user, vehicle, rating, routines: classes };
}
export type Me = Awaited<ReturnType<typeof whoIs>>;

export const account = new Hono<Env>()
  .post('/register', body(input.register), async (c) => {
    const { db, allowedDomain } = c.var, b = c.req.valid('json');
    if (!await allow(db, `register ${ipOf(c)}`, 10, 60)) throw fail(429, 'Too many sign-ups, try again later');
    const domain = b.email.split('@')[1] ?? '';
    if (!/^[^\s@]+@[^\s@]+$/.test(b.email) || !(domain === allowedDomain || domain.endsWith(`.${allowedDomain}`))) throw fail(400, `Use your official UIU email (…@${allowedDomain})`);
    const { password, ...person } = b;
    const [row] = await db.insert(users).values({ ...person, pass_hash: hashPassword(password) }).onConflictDoNothing({ target: users.email }).returning({ id: users.id });
    if (!row) throw fail(409, 'That email is already registered');
    startSession(c, row.id);
    return c.json({ user: await userById(db, row.id) }, 201);
  })
  .post('/login', body(input.login), async (c) => {
    const { db } = c.var, { email, password } = c.req.valid('json');
    if (!await allow(db, `login ${ipOf(c)} ${email}`, 10, 15)) throw fail(429, 'Too many attempts, try again in a few minutes');
    const [user] = await db.select({ id: users.id, pass_hash: users.pass_hash, status: users.status }).from(users).where(eq(users.email, email));
    if (!user || !verifyPassword(password, user.pass_hash)) throw fail(401, 'Wrong email or password');
    if (user.status === 'banned') throw fail(403, 'This account has been suspended');
    startSession(c, user.id);
    return c.json({ user: await userById(db, user.id) });
  })
  .post('/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  })
  // A live site nobody can enter shows nothing, so visitors may look around as a made-up rider or driver.
  .post('/demo', body(input.demo), async (c) => {
    const { db, geo, demo } = c.var;
    if (!demo) throw fail(404, 'Not found');
    if (!await allow(db, `demo ${ipOf(c)}`, 30, 15)) throw fail(429, 'Too many tries, wait a few minutes');
    const id = (await addDemo(db, geo))[c.req.valid('json').as];
    startSession(c, id);
    return c.json({ user: await userById(db, id) });
  })
  .get('/me', loggedIn, async (c) => c.json(await whoIs(c.var, c.var.me)))
  .put('/me', loggedIn, body(input.profile), async (c) => {
    await c.var.db.update(users).set(c.req.valid('json')).where(eq(users.id, c.var.me.id));
    return c.json({ user: await userById(c.var.db, c.var.me.id) });
  })
  .put('/me/pay', loggedIn, body(input.payment), async (c) => {
    await c.var.db.update(users).set({ pay_with: c.req.valid('json').method }).where(eq(users.id, c.var.me.id));
    return c.json({ ok: true });
  })
  .post('/driver/apply', approved, body(input.bike), async (c) => {
    const { db, me } = c.var, bike = { ...c.req.valid('json'), status: 'pending' as const };
    await db.insert(vehicles).values({ user_id: me.id, ...bike }).onConflictDoUpdate({ target: vehicles.user_id, set: bike });
    return c.json({ vehicle: await vehicleOf(db, me.id) }, 201);
  })
  .put('/routines', approved, body(input.routines), async (c) => {
    const { db, me } = c.var, list = c.req.valid('json').routines;
    await db.transaction(async (tx) => {
      await tx.delete(routines).where(eq(routines.user_id, me.id));
      if (list.length) await tx.insert(routines).values(list.map((r) => ({ ...r, user_id: me.id })));
    });
    return c.json({ ok: true });
  })
  .get('/push', (c) => c.json({ key: c.var.push.key }))
  .post('/push', loggedIn, body(input.pushSub), async (c) => {
    const { db, me, push } = c.var, { sub } = c.req.valid('json');
    if (!push.key || !PUSH_SERVICES.test(sub.endpoint)) throw fail(400, 'This browser can’t get notifications');
    const row = { user_id: me.id, sub: JSON.stringify(sub) };
    await db.insert(pushSubs).values({ endpoint: sub.endpoint, ...row }).onConflictDoUpdate({ target: pushSubs.endpoint, set: row });
    return c.json({ ok: true }, 201);
  })
  .post('/push/off', loggedIn, body(input.pushOff), async (c) => {
    await c.var.db.delete(pushSubs).where(and(eq(pushSubs.endpoint, c.req.valid('json').endpoint), eq(pushSubs.user_id, c.var.me.id)));
    return c.json({ ok: true });
  });
