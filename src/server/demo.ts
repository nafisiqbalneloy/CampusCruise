// Made-up students and rides, for `npm run seed` and for the "look around" buttons on the live site.
import { randomBytes } from 'node:crypto';
import { and, count, eq, gt, inArray } from 'drizzle-orm';
import { hashPassword } from './auth.ts';
import type { Db } from './db/client.ts';
import { bookings, rides, rideView, users, utcNow, vehicles } from './db/schema.ts';
import type { Geo } from './geo.ts';

const SPOTS = { 'UIU Campus': [23.7975, 90.4497], Aftabnagar: [23.766, 90.429], Rampura: [23.7612, 90.4208], Badda: [23.7806, 90.4267], 'Gulshan 2': [23.7947, 90.4143] } as const;
type Spot = keyof typeof SPOTS;
type Who = 'rider' | 'driver' | 'other';

const PEOPLE: Record<Who, { name: string; email: string; sid: string; bike?: [string, string, string] }> = {
  rider: { name: 'Arif Ahmed', email: 'demo.rider@bscse.uiu.ac.bd', sid: '0112330101' },
  driver: { name: 'Rahat Ahmed', email: 'demo.driver@bscse.uiu.ac.bd', sid: '0112330103', bike: ['Yamaha R15', 'DHAKA-METRO-LA-8842', 'DL-100200'] },
  other: { name: 'Sabrina Khan', email: 'demo.driver2@bscse.uiu.ac.bd', sid: '0112330102', bike: ['Honda CB Hornet', 'DHAKA-METRO-LA-5521', 'DL-300400'] },
};
const RIDES: [Who, Spot, Spot, hours: number, seats: number, fare: number, note: string][] = [
  ['driver', 'Aftabnagar', 'UIU Campus', 2, 2, 60, 'Meeting at the main gate, helmet provided.'],
  ['other', 'Rampura', 'UIU Campus', 3, 2, 45, 'Leaving right after class.'],
  ['driver', 'Badda', 'UIU Campus', 4, 1, 50, ''],
  ['other', 'UIU Campus', 'Gulshan 2', 6, 1, 70, ''],
];
const HISTORY = [[6, 60, 'cash', true], [4, 60, 'bkash', true], [3, 55, 'cash', true], [2, 60, 'nagad', true], [1, 60, 'rocket', false]] as const;
const point = (s: Spot) => ({ lat: SPOTS[s][0], lng: SPOTS[s][1] });

/** Creates the people if needed, and posts new rides once most of the old ones have left. */
export async function addDemo(db: Db, geo: Geo, password = randomBytes(24).toString('hex')) {
  const ids = {} as Record<Who, number>;
  for (const key of ['rider', 'driver', 'other'] as const) {
    const p = PEOPLE[key];
    const [row] = await db.insert(users)
      .values({ name: p.name, email: p.email, pass_hash: hashPassword(password), student_id: p.sid, phone: '01700000000', status: 'approved', is_demo: true })
      .onConflictDoUpdate({ target: users.email, set: { name: p.name, phone: '01700000000', is_demo: true } }).returning({ id: users.id });
    ids[key] = row!.id;
    if (p.bike) await db.insert(vehicles).values({ user_id: row!.id, model: p.bike[0], plate: p.bike[1], license_no: p.bike[2], status: 'approved' }).onConflictDoNothing();
  }
  const [open] = await db.select({ n: count() }).from(rideView)
    .where(and(eq(rideView.status, 'open'), gt(rideView.seats_left, 0), gt(rideView.depart_at, utcNow('30 minutes')), inArray(rideView.driver_id, [ids.driver, ids.other])));
  if (open!.n < 3) {
    for (const [who, from, to, hours, seats, fare, note] of RIDES) {
      const quarter = 15 * 60_000;
      const at = new Date(Math.ceil((Date.now() + hours * 3600_000) / quarter) * quarter);
      const a = point(from), b = point(to), road = await geo.road(a, b);
      await db.insert(rides).values({
        driver_id: ids[who], origin: from, destination: to, depart_at: at.toISOString().slice(0, 19).replace('T', ' '), seats, fare,
        note: `${note} This is a demo ride, not a real trip.`.trim(), o_lat: a.lat, o_lng: a.lng, d_lat: b.lat, d_lng: b.lng, ...road,
      });
    }
  }
  const [past] = await db.select({ n: count() }).from(rides).where(and(eq(rides.driver_id, ids.driver), eq(rides.status, 'done'), gt(rides.depart_at, utcNow('-3 days'))));
  if (!past!.n) {
    const a = point('Aftabnagar'), b = point('UIU Campus'), road = await geo.road(a, b);
    for (const [daysAgo, fare, pay_method, paid] of HISTORY) {
      const [ride] = await db.insert(rides).values({
        driver_id: ids.driver, origin: 'Aftabnagar', destination: 'UIU Campus', depart_at: utcNow(`-${daysAgo} days`), seats: 2, fare, status: 'done',
        note: 'This is a demo ride, not a real trip.', o_lat: a.lat, o_lng: a.lng, d_lat: b.lat, d_lng: b.lng, ...road,
      }).returning({ id: rides.id });
      await db.insert(bookings).values({ ride_id: ride!.id, rider_id: ids.rider, fare, status: 'accepted', pay_method, pay_status: paid ? 'paid' : 'unpaid' });
    }
  }
  return ids;
}
