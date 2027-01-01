import { asc, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Hono } from 'hono';
import * as input from '../../lib/schemas.ts';
import { admin as adminOnly, body, type Env, fail, idOf, userById } from '../context.ts';
import { complaints, rides, sos, users, vehicles } from '../db/schema.ts';

export const admin = new Hono<Env>()
  .use('/admin/*', adminOnly)
  .get('/admin/stats', async (c) => {
    const n = (from: unknown, where = sql`true`) => sql<number>`(SELECT COUNT(*)::int FROM ${from} WHERE ${where})`;
    const [stats] = await c.var.db.select({
      users: n(users, sql`role = 'student'`), pending_users: n(users, sql`status = 'pending'`), pending_drivers: n(vehicles, sql`status = 'pending'`),
      rides: n(rides), completed: n(rides, sql`status = 'done'`), open_complaints: n(complaints, sql`status = 'open'`), open_sos: n(sos, sql`resolved = 0`),
    }).from(sql`(SELECT 1) AS one`);
    return c.json(stats!);
  })
  .get('/admin/users', async (c) => c.json({
    users: await c.var.db.select({ id: users.id, name: users.name, email: users.email, student_id: users.student_id, phone: users.phone, status: users.status, is_demo: users.is_demo, created_at: users.created_at })
      .from(users).where(eq(users.role, 'student')).orderBy(sql`array_position(ARRAY['pending','approved','rejected','banned'], ${users.status})`, desc(users.id)).limit(200),
  }))
  .patch('/admin/users/:id', body(input.userStatus), async (c) => {
    const { db, push } = c.var, id = idOf(c), { status } = c.req.valid('json'), user = await userById(db, id);
    if (!user || user.role === 'admin') throw fail(404, 'User not found');
    await db.update(users).set({ status }).where(eq(users.id, id));
    if (status === 'approved' && user.status !== 'approved') await push.tell([id], 'You’re verified', 'You can find and offer rides now.', '/');
    return c.json({ user: { ...user, status } });
  })
  .get('/admin/drivers', async (c) => c.json({
    drivers: await c.var.db.select({ user_id: vehicles.user_id, name: users.name, student_id: users.student_id, model: vehicles.model, plate: vehicles.plate, license_no: vehicles.license_no, status: vehicles.status })
      .from(vehicles).innerJoin(users, eq(users.id, vehicles.user_id)).orderBy(desc(sql`${vehicles.status} = 'pending'`), desc(vehicles.created_at)).limit(200),
  }))
  .patch('/admin/drivers/:id', body(input.driverStatus), async (c) => {
    const done = await c.var.db.update(vehicles).set(c.req.valid('json')).where(eq(vehicles.user_id, idOf(c))).returning({ id: vehicles.user_id });
    if (!done.length) throw fail(404, 'Driver profile not found');
    return c.json({ ok: true });
  })
  .get('/admin/complaints', async (c) => {
    const by = alias(users, 'by'), about = alias(users, 'about');
    return c.json({
      complaints: await c.var.db.select({ id: complaints.id, body: complaints.body, status: complaints.status, created_at: complaints.created_at, ride_id: complaints.ride_id, from_name: by.name, against_name: about.name, against_id: about.id })
        .from(complaints).innerJoin(by, eq(by.id, complaints.from_id)).innerJoin(about, eq(about.id, complaints.against_id)).orderBy(desc(sql`${complaints.status} = 'open'`), desc(complaints.id)).limit(200),
    });
  })
  .patch('/admin/complaints/:id', async (c) => {
    await c.var.db.update(complaints).set({ status: 'resolved' }).where(eq(complaints.id, idOf(c)));
    return c.json({ ok: true });
  })
  .get('/admin/sos', async (c) => c.json({
    sos: await c.var.db.select({ id: sos.id, ride_id: sos.ride_id, lat: sos.lat, lng: sos.lng, message: sos.message, resolved: sos.resolved, created_at: sos.created_at, name: users.name, phone: users.phone })
      .from(sos).innerJoin(users, eq(users.id, sos.user_id)).orderBy(asc(sos.resolved), desc(sos.id)).limit(100),
  }))
  .patch('/admin/sos/:id', async (c) => {
    await c.var.db.update(sos).set({ resolved: 1 }).where(eq(sos.id, idOf(c)));
    return c.json({ ok: true });
  });
