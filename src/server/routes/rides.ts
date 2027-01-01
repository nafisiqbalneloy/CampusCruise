import { and, desc, eq, gt, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { isoDay, parse } from '../../lib/format.ts';
import { decode, nearRoad, type Point } from '../../lib/geo.ts';
import * as input from '../../lib/schemas.ts';
import { approved, body, bookingById, driver, type Env, fail, firstName, idOf, isOnRide, query, ratingOf, rideById, rideFor } from '../context.ts';
import { bookings, bookingView, locations, ratings, rides as rideTable, type Ride, rideView, routines, users, utcNow } from '../db/schema.ts';

const WALK = 1500; // metres someone would go to meet the bike
const point = (lat?: number | null, lng?: number | null): Point | null => (lat == null || lng == null ? null : { lat, lng });
const roadOf = (r: Ride): Point[] | null => {
  if (r.path) return decode(r.path);
  const from = point(r.o_lat, r.o_lng), to = point(r.d_lat, r.d_lng);
  return from && to ? [from, to] : null;
};
const has = (text: string, part: string) => text.toLowerCase().includes(part.trim().toLowerCase());
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const openSeats = and(eq(rideView.status, 'open'), gt(rideView.seats_left, 0));

export const rides = new Hono<Env>()
  .get('/rides', approved, query(input.rideSearch), async (c) => {
    const { db, me } = c.var, q = c.req.valid('query');
    const start = point(q.from_lat, q.from_lng), end = point(q.to_lat, q.to_lng);
    const rows = await db.select().from(rideView).where(and(
      openSeats, eq(rideView.demo, me.is_demo), gte(rideView.depart_at, utcNow('-30 minutes')),
      q.date ? eq(sql`to_char(${rideView.depart_at}::timestamp + interval '6 hours', 'YYYY-MM-DD')`, q.date) : undefined,
      q.max_fare === undefined ? undefined : lte(rideView.fare, q.max_fare),
    )).orderBy(rideView.depart_at).limit(200);
    const found: (Ride & { walk?: number })[] = [];
    for (const r of rows) {
      const road = start || end ? roadOf(r) : null;
      const on = start && road ? nearRoad(start, road) : null, off = end && road ? nearRoad(end, road) : null;
      // With points: the bike must pass near both, in the right order. Without: compare names.
      if (q.from && !(on ? on.metres <= WALK : has(r.origin, q.from))) continue;
      if (q.to && !(off ? off.metres <= WALK : has(r.destination, q.to))) continue;
      if (on && off && on.at >= off.at) continue;
      found.push(on ? { ...r, walk: Math.round(on.metres / 10) * 10 } : r);
      if (found.length === 100) break;
    }
    return c.json({ rides: found });
  })
  // Rides near the person's saved class times: same weekday, within an hour, going to or from that place.
  .get('/rides/recommended', approved, async (c) => {
    const { db, me } = c.var;
    const classes = await db.select().from(routines).where(eq(routines.user_id, me.id));
    if (!classes.length) return c.json({ rides: [] as (Ride & { match: number })[], noClasses: true as boolean });
    const rows = await db.select().from(rideView).where(and(openSeats, ne(rideView.driver_id, me.id), eq(rideView.demo, me.is_demo), gte(rideView.depart_at, utcNow()))).orderBy(rideView.depart_at).limit(200);
    const scored = rows.flatMap((r) => {
      const dhaka = new Date(Date.parse(`${r.depart_at.replace(' ', 'T')}Z`) + 6 * 3600_000); // class times are in Dhaka time
      const scores = classes.filter((k) => has(r.destination, k.place) || has(r.origin, k.place)).map((k) => {
        const apart = Math.abs(dhaka.getUTCHours() * 60 + dhaka.getUTCMinutes() - minutes(k.time));
        return 2 + (dhaka.getUTCDay() === k.weekday ? 1 : 0) + (apart <= 60 ? 2 - apart / 60 : 0);
      });
      const best = Math.max(0, ...scores);
      return best >= 3 ? [{ ...r, match: Math.round(best * 20) }] : [];
    });
    return c.json({ rides: scored.sort((a, b) => b.match - a.match).slice(0, 10), noClasses: false as boolean });
  })
  .post('/rides', driver, body(input.newRide), async (c) => {
    const { db, geo, me } = c.var, b = c.req.valid('json');
    if (b.depart_at.getTime() < Date.now() - 5 * 60_000) throw fail(400, 'Pick a departure time in the future');
    const start = point(b.o_lat, b.o_lng), end = point(b.d_lat, b.d_lng);
    const road = start && end ? await geo.road(start, end) : null;
    if (road && road.km > 80) throw fail(400, 'That is too far for a campus ride');
    const [row] = await db.insert(rideTable).values({ ...b, ...road, driver_id: me.id, depart_at: b.depart_at.toISOString().slice(0, 19).replace('T', ' ') }).returning({ id: rideTable.id });
    return c.json({ ride: (await rideById(db, row!.id))! }, 201);
  })
  .get('/rides/:id', approved, async (c) => {
    const { db, me } = c.var, ride = await rideFor(db, me, idOf(c));
    if (!ride) throw fail(404, 'Ride not found');
    const mine = ride.driver_id === me.id;
    const rows = await db.select().from(bookingView).where(and(eq(bookingView.ride_id, ride.id), mine ? undefined : eq(bookingView.rider_id, me.id))).orderBy(bookingView.id);
    return c.json({ ride, bookings: mine ? rows : [], booking: mine ? null : rows[0] ?? null });
  })
  .patch('/rides/:id', driver, body(input.rideAction), async (c) => {
    const { db, me, push } = c.var, id = idOf(c), { action } = c.req.valid('json');
    const ride = await rideById(db, id);
    if (!ride || ride.driver_id !== me.id) throw fail(404, 'Ride not found');
    const [needs, next] = ({ start: ['open', 'started'], finish: ['started', 'done'], cancel: ['open', 'cancelled'] } as const)[action];
    const told = await db.transaction(async (tx) => {
      const [now] = await tx.select({ status: rideTable.status }).from(rideTable).where(eq(rideTable.id, id)).for('update');
      if (now!.status !== needs) throw fail(400, `Ride is ${now!.status}; cannot ${action}`);
      const people = await tx.select({ id: bookings.id, rider_id: bookings.rider_id }).from(bookings)
        .where(and(eq(bookings.ride_id, id), inArray(bookings.status, action === 'cancel' ? ['pending', 'accepted'] : ['accepted'])));
      await tx.update(rideTable).set({ status: next }).where(eq(rideTable.id, id));
      if (action === 'cancel') await tx.update(bookings).set({ status: 'cancelled' }).where(and(eq(bookings.ride_id, id), inArray(bookings.status, ['pending', 'accepted'])));
      if (action === 'start') await tx.update(bookings).set({ status: 'rejected' }).where(and(eq(bookings.ride_id, id), eq(bookings.status, 'pending')));
      return people;
    });
    const [title, text] = { start: ['Your ride has started', 'Follow the bike on the map.'], finish: ['You’ve arrived', 'How was the ride?'], cancel: ['Your ride was cancelled', `${ride.origin} to ${ride.destination}`] }[action] as [string, string];
    await Promise.all(told.map((p) => push.tell([p.rider_id], title, text, `/trip/${p.id}`)));
    return c.json({ ride: (await rideById(db, id))! });
  })
  .post('/rides/:id/bookings', approved, body(input.newBooking), async (c) => {
    const { db, me, push } = c.var, b = c.req.valid('json'), ride = await rideFor(db, me, idOf(c));
    if (ride?.status !== 'open') throw fail(404, 'This ride is no longer open');
    if (ride.driver_id === me.id) throw fail(400, 'You cannot book your own ride');
    if (b.seats > ride.seats_left) throw fail(400, 'Not enough seats left');
    const meet = point(b.p_lat, b.p_lng);
    if (meet && !b.pickup) throw fail(400, 'Pickup place is required');
    if (meet && ride.path && nearRoad(meet, decode(ride.path)).metres > 3000) throw fail(400, 'That pickup is too far from this route. Pick a spot closer to the line.');
    const fresh = { seats: b.seats, pay_method: me.pay_with, fare: ride.fare * b.seats, pickup: meet ? b.pickup : null, p_lat: meet?.lat ?? null, p_lng: meet?.lng ?? null };
    // Asking again after a "no" or a cancellation reuses the same booking.
    const [row] = await db.insert(bookings).values({ ride_id: ride.id, rider_id: me.id, ...fresh }).onConflictDoUpdate({
      target: [bookings.ride_id, bookings.rider_id],
      set: { ...fresh, status: 'pending', pay_status: 'unpaid', txn_id: null },
      setWhere: inArray(bookings.status, ['rejected', 'cancelled']),
    }).returning({ id: bookings.id });
    if (!row) throw fail(409, 'You already requested this ride');
    await push.tell([ride.driver_id], `${firstName(me.name)} wants a seat`, `${fresh.pickup ?? ride.origin} to ${ride.destination}`, `/ride/${ride.id}`);
    return c.json({ booking: (await bookingById(db, row.id))! }, 201);
  })
  .post('/rides/:id/location', approved, body(input.spot), async (c) => {
    const { db, me } = c.var, ride = await rideById(db, idOf(c));
    if (!ride || ride.driver_id !== me.id) throw fail(404, 'Ride not found');
    if (ride.status !== 'started') throw fail(400, 'Start the ride before sharing your location');
    const here = { ...c.req.valid('json'), updated_at: utcNow() };
    await db.insert(locations).values({ ride_id: ride.id, ...here }).onConflictDoUpdate({ target: locations.ride_id, set: here });
    return c.json({ ok: true });
  })
  .get('/rides/:id/location', approved, async (c) => {
    const { db, me } = c.var, ride = await rideById(db, idOf(c));
    if (!ride || !await isOnRide(db, me, ride)) throw fail(404, 'Ride not found');
    const [here] = ride.status === 'started' ? await db.select({ lat: locations.lat, lng: locations.lng, updated_at: locations.updated_at }).from(locations).where(eq(locations.ride_id, ride.id)) : [];
    return c.json({ status: ride.status, location: here ?? null });
  })
  .post('/rides/:id/ratings', approved, body(input.newRating), async (c) => {
    const { db, me } = c.var, b = c.req.valid('json'), ride = await rideById(db, idOf(c));
    if (ride?.status !== 'done') throw fail(400, 'You can rate once the ride is finished');
    if (!await isOnRide(db, me, ride)) throw fail(403, 'You were not on this ride');
    // Riders rate the driver; the driver rates people who rode.
    const isDriver = me.id === ride.driver_id;
    const [seat] = isDriver ? await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.ride_id, ride.id), eq(bookings.rider_id, b.to_id), eq(bookings.status, 'accepted'))) : [];
    if (isDriver ? !seat : b.to_id !== ride.driver_id) throw fail(400, 'You cannot rate that person for this ride');
    const added = await db.insert(ratings).values({ ...b, ride_id: ride.id, from_id: me.id }).onConflictDoNothing().returning({ id: ratings.id });
    if (!added.length) throw fail(409, 'You already rated this person for this ride');
    return c.json({ rating: await ratingOf(db, b.to_id) }, 201);
  })
  .get('/my/rides', approved, async (c) => {
    const { db, me } = c.var;
    const mine = await db.select().from(rideView).where(eq(rideView.driver_id, me.id)).orderBy(desc(rideView.depart_at)).limit(50);
    const asked = mine.length ? await db.select().from(bookingView).where(inArray(bookingView.ride_id, mine.map((r) => r.id))).orderBy(bookingView.id) : [];
    return c.json({ rides: mine.map((r) => ({ ...r, bookings: asked.filter((b) => b.ride_id === r.id) })) });
  })
  // Finished rides only. A day is a day in Dhaka.
  .get('/my/earnings', driver, async (c) => {
    const trips = await c.var.db.select({
      id: bookings.id, ride_id: bookings.ride_id, rider: users.name, origin: rideTable.origin, destination: rideTable.destination,
      depart_at: rideTable.depart_at, fare: bookings.fare, pay_method: bookings.pay_method, pay_status: bookings.pay_status,
    }).from(bookings).innerJoin(rideTable, eq(rideTable.id, bookings.ride_id)).innerJoin(users, eq(users.id, bookings.rider_id))
      .where(and(eq(rideTable.driver_id, c.var.me.id), eq(rideTable.status, 'done'), eq(bookings.status, 'accepted'))).orderBy(desc(rideTable.depart_at), desc(bookings.id));
    const sum = (list: typeof trips) => list.reduce((n, t) => n + t.fare, 0);
    const paid = trips.filter((t) => t.pay_status === 'paid'), on = (t: (typeof trips)[number]) => isoDay(parse(t.depart_at));
    const days = Array.from({ length: 7 }, (_, i) => { const day = isoDay(new Date(Date.now() - (6 - i) * 864e5)); return { day, amount: sum(paid.filter((t) => on(t) === day)) }; });
    return c.json({
      today: days[6]!.amount, week: days.reduce((n, d) => n + d.amount, 0), month: sum(paid.filter((t) => on(t).slice(0, 7) === days[6]!.day.slice(0, 7))), total: sum(paid),
      due: sum(trips.filter((t) => t.pay_status !== 'paid')), days, trips: trips.slice(0, 50),
    });
  });
