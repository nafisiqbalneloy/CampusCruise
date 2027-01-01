// What every API route works with, and the checks they share.
import { zValidator } from '@hono/zod-validator';
import { and, eq, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodType } from 'zod';
import type { Db } from './db/client.ts';
import { attempts, bookings, bookingView, personView, type Ride, rideView, users, vehicles } from './db/schema.ts';
import type { Geo } from './geo.ts';
import type { Push } from './push.ts';

export type Services = { db: Db; geo: Geo; push: Push; secret: string; allowedDomain: string; secureCookie: boolean; demo: boolean; behindProxy: boolean };
export type User = NonNullable<Awaited<ReturnType<typeof userById>>>;
export type Env = { Variables: Services & { user: User | null } };
export type Ctx = Context<Env>;

export const fail = (status: ContentfulStatusCode, message: string) => new HTTPException(status, { message });

// ---------- who is asking ----------
const PUBLIC_USER = { id: users.id, name: users.name, email: users.email, student_id: users.student_id, phone: users.phone, role: users.role, status: users.status, is_demo: users.is_demo, pay_with: users.pay_with, created_at: users.created_at };
export const userById = async (db: Db, id: number) => (await db.select(PUBLIC_USER).from(users).where(eq(users.id, id)))[0] ?? null;
export const vehicleOf = async (db: Db, id: number) =>
  (await db.select({ model: vehicles.model, plate: vehicles.plate, license_no: vehicles.license_no, status: vehicles.status }).from(vehicles).where(eq(vehicles.user_id, id)))[0] ?? null;
export const ratingOf = async (db: Db, id: number) => (await db.select({ person: personView.person }).from(personView).where(eq(personView.id, id)))[0]!.person.rating;

type Known = { Variables: Env['Variables'] & { me: User } };
const gate = (check: (c: Ctx, user: User) => void | Promise<void>) => createMiddleware<Known>(async (c, next) => {
  const user = c.var.user;
  if (!user) throw fail(401, 'Please log in');
  await check(c as unknown as Ctx, user);
  c.set('me', user);
  await next();
});
const mustBeApproved = (user: User) => { if (user.status !== 'approved') throw fail(403, 'Your account is waiting for admin verification'); };

export const loggedIn = gate(() => {});
export const approved = gate((_, user) => mustBeApproved(user));
export const admin = gate((_, user) => { if (user.role !== 'admin') throw fail(403, 'Admins only'); });
export const driver = gate(async (c, user) => {
  mustBeApproved(user);
  if ((await vehicleOf(c.var.db, user.id))?.status !== 'approved') throw fail(403, 'You need an approved driver profile to do this');
});

// ---------- input ----------
const firstProblem = (result: { success: boolean; error?: { issues: readonly { message: string }[] } }) => {
  if (!result.success) throw fail(400, result.error?.issues[0]?.message ?? 'Check what you typed');
};
export const body = <T extends ZodType>(schema: T) => zValidator('json', schema, firstProblem);
export const query = <T extends ZodType>(schema: T) => zValidator('query', schema, firstProblem);
export const idOf = (c: Context) => {
  const id = c.req.param('id') ?? '';
  if (!/^\d{1,9}$/.test(id)) throw fail(404, 'Not found');
  return Number(id);
};
export const ipOf = (c: Ctx) => (c.var.behindProxy && c.req.header('x-forwarded-for')?.split(',')[0]?.trim()) || 'local';
export const firstName = (name: string) => name.split(' ')[0] ?? name;

/** Counts a try. False once there were more than `max` in that many minutes. */
export async function allow(db: Db, key: string, max: number, minutes: number) {
  const later = sql`now() + ${minutes}::int * interval '1 minute'`;
  const [row] = await db.insert(attempts).values({ key, n: 1, resets_at: later }).onConflictDoUpdate({
    target: attempts.key,
    set: {
      n: sql`CASE WHEN ${attempts.resets_at} < now() THEN 1 ELSE ${attempts.n} + 1 END`,
      resets_at: sql`CASE WHEN ${attempts.resets_at} < now() THEN excluded.resets_at ELSE ${attempts.resets_at} END`,
    },
  }).returning({ n: attempts.n });
  return row!.n <= max;
}

// ---------- rides and bookings ----------
export const rideById = async (db: Db, id: number) => (await db.select().from(rideView).where(eq(rideView.id, id)))[0] ?? null;
export const bookingById = async (db: Db, id: number) => (await db.select().from(bookingView).where(eq(bookingView.id, id)))[0] ?? null;

/** Visitors trying the demo and real students never see each other's rides. */
export async function rideFor(db: Db, user: User, id: number) {
  const ride = await rideById(db, id);
  return ride && ride.demo === user.is_demo ? ride : null;
}
export async function isOnRide(db: Db, user: User, ride: Ride) {
  if (user.id === ride.driver_id) return true;
  const [seat] = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.ride_id, ride.id), eq(bookings.rider_id, user.id), eq(bookings.status, 'accepted')));
  return Boolean(seat);
}
export async function bookingFor(db: Db, user: User, id: number) {
  const booking = await bookingById(db, id);
  if (!booking) throw fail(404, 'Booking not found');
  if (user.id !== booking.rider_id && user.id !== booking.ride.driver_id) throw fail(403, 'Not your booking');
  return booking;
}
