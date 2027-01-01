import { randomBytes } from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import * as input from '../../lib/schemas.ts';
import { approved, body, bookingById, bookingFor, type Env, fail, firstName, idOf, isOnRide, rideById, userById } from '../context.ts';
import { type Booking, bookings as table, bookingView, complaints, messages, ratings, rides, sos, users } from '../db/schema.ts';

const closed = (b: Booking) => b.status === 'rejected' || b.status === 'cancelled';

export const bookings = new Hono<Env>()
  .get('/my/bookings', approved, async (c) => {
    const { db, me } = c.var;
    const [mine, rated] = await Promise.all([
      db.select().from(bookingView).where(eq(bookingView.rider_id, me.id)).orderBy(desc(bookingView.id)).limit(50),
      db.select({ ride_id: ratings.ride_id, to_id: ratings.to_id }).from(ratings).where(eq(ratings.from_id, me.id)),
    ]);
    return c.json({ bookings: mine, rated });
  })
  // One trip with everything its page needs. Phone numbers are shared only once a seat is confirmed.
  .get('/bookings/:id', approved, async (c) => {
    const { db, me } = c.var, booking = await bookingFor(db, me, idOf(c));
    const other = me.id === booking.rider_id ? booking.ride.driver_id : booking.rider_id;
    const phone = booking.status === 'accepted' && booking.ride.status !== 'done' ? ((await userById(db, other))?.phone ?? '') : '';
    return c.json({ booking, phone });
  })
  .patch('/bookings/:id', approved, body(input.bookingAction), async (c) => {
    const { db, me, push } = c.var, { action } = c.req.valid('json');
    const { id, rider_id, ride } = await bookingFor(db, me, idOf(c));
    if (action === 'cancel' ? me.id !== rider_id : me.id !== ride.driver_id) throw fail(403, action === 'cancel' ? 'Only the rider can cancel' : 'Only the driver can do that');
    await db.transaction(async (tx) => {
      // Holding the ride row means two requests can't take the same last seat.
      await tx.select({ id: rides.id }).from(rides).where(eq(rides.id, ride.id)).for('update');
      const [now] = await tx.select().from(bookingView).where(eq(bookingView.id, id));
      const { status, seats, pay_method, pay_status, ride: trip } = now!;
      const set = (values: Partial<typeof table.$inferInsert>) => tx.update(table).set(values).where(eq(table.id, id));
      if (action === 'accept') {
        if (status !== 'pending' || trip.status !== 'open') throw fail(400, 'This request can no longer be accepted');
        if (seats > trip.seats_left) throw fail(400, 'Not enough seats left');
        await set({ status: 'accepted' });
      } else if (action === 'reject') {
        if (status !== 'pending') throw fail(400, 'Only pending requests can be rejected');
        await set({ status: 'rejected' });
      } else if (action === 'cancel') {
        if (closed(now!) || trip.status === 'started' || trip.status === 'done') throw fail(400, 'This booking cannot be cancelled now');
        await set({ status: 'cancelled' });
      } else {
        if (status !== 'accepted' || pay_method !== 'cash' || pay_status === 'paid') throw fail(400, 'No cash payment to confirm');
        await set({ pay_status: 'paid' });
      }
    });
    const name = firstName(me.name);
    if (action === 'accept') await push.tell([rider_id], `${name} said yes`, 'Your seat is confirmed. Open the trip to chat and pay.', `/trip/${id}`);
    if (action === 'reject') await push.tell([rider_id], `${name} can’t take you`, 'Have a look at the other rides.', `/trip/${id}`);
    if (action === 'cancel') await push.tell([ride.driver_id], `${name} cancelled`, `${ride.origin} to ${ride.destination}`, `/ride/${ride.id}`);
    return c.json({ booking: (await bookingById(db, id))! });
  })
  .get('/bookings/:id/messages', approved, async (c) => {
    const { db, me } = c.var, b = await bookingFor(db, me, idOf(c));
    const list = await db.select({ id: messages.id, sender_id: messages.sender_id, sender: users.name, body: messages.body, offer: messages.offer, accepted: messages.accepted, created_at: messages.created_at })
      .from(messages).innerJoin(users, eq(users.id, messages.sender_id)).where(eq(messages.booking_id, b.id)).orderBy(asc(messages.id));
    return c.json({ messages: list, fare: b.fare });
  })
  .post('/bookings/:id/messages', approved, body(input.newMessage), async (c) => {
    const { db, me, push } = c.var, { offer, ...m } = c.req.valid('json'), b = await bookingFor(db, me, idOf(c));
    if (closed(b)) throw fail(400, 'This chat is closed');
    if (!m.body && offer === undefined) throw fail(400, 'Write a message first');
    const text = m.body || `Proposed fare: ৳${offer}`;
    const [row] = await db.insert(messages).values({ booking_id: b.id, sender_id: me.id, body: text, offer }).returning({ id: messages.id });
    await push.tell([me.id === b.rider_id ? b.ride.driver_id : b.rider_id], `${firstName(me.name)}${offer === undefined ? '' : ` offers ৳${offer}`}`, text, `/trip/${b.id}`);
    return c.json({ id: row!.id }, 201);
  })
  .post('/messages/:id/accept', approved, async (c) => {
    const { db, me } = c.var;
    const [m] = await db.select().from(messages).where(eq(messages.id, idOf(c)));
    if (m?.offer == null) throw fail(404, 'Offer not found');
    const offer = m.offer, b = await bookingFor(db, me, m.booking_id);
    if (closed(b)) throw fail(400, 'This chat is closed');
    if (m.sender_id === me.id) throw fail(400, 'The other person has to accept your offer');
    if (b.pay_status === 'paid') throw fail(400, 'Already paid; the fare can no longer change');
    await db.transaction(async (tx) => {
      await tx.update(messages).set({ accepted: 1 }).where(eq(messages.id, m.id));
      await tx.update(table).set({ fare: offer }).where(eq(table.id, b.id));
    });
    return c.json({ fare: offer });
  })
  // Payments are a demo: no real money moves. bKash and Nagad get a made-up transaction number.
  .post('/bookings/:id/pay', approved, body(input.payment), async (c) => {
    const { db, me } = c.var, { method } = c.req.valid('json'), b = await bookingFor(db, me, idOf(c));
    if (me.id !== b.rider_id) throw fail(403, 'Only the rider pays');
    if (b.status !== 'accepted') throw fail(400, 'Pay after the driver accepts your request');
    if (b.pay_status === 'paid') throw fail(400, 'Already paid');
    await db.update(table).set(method === 'cash' ? { pay_method: 'cash' } : { pay_method: method, pay_status: 'paid', txn_id: `SBX-${randomBytes(5).toString('hex').toUpperCase()}` }).where(eq(table.id, b.id));
    return c.json({ booking: (await bookingById(db, b.id))! });
  })
  .post('/sos', approved, body(input.sos), async (c) => {
    const { db, me, push } = c.var, b = c.req.valid('json');
    if (b.ride_id) {
      const ride = await rideById(db, b.ride_id);
      if (!ride || !await isOnRide(db, me, ride)) throw fail(403, 'You are not on that ride');
    }
    const [row] = await db.insert(sos).values({ ...b, user_id: me.id }).returning({ id: sos.id });
    if (!me.is_demo) {
      const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
      await push.tell(admins.map((a) => a.id), `SOS from ${me.name}`, me.phone ? `Call ${me.phone} now.` : 'Open the admin page now.', '/admin');
    }
    return c.json({ id: row!.id }, 201);
  })
  .post('/complaints', approved, body(input.complaint), async (c) => {
    const { db, me } = c.var, b = c.req.valid('json');
    if (b.against_id === me.id || !await userById(db, b.against_id)) throw fail(400, 'Pick a valid person to report');
    const [row] = await db.insert(complaints).values({ ...b, from_id: me.id }).returning({ id: complaints.id });
    return c.json({ id: row!.id }, 201);
  });
