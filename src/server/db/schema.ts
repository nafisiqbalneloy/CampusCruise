// The database. Times are UTC text, 'YYYY-MM-DD HH:MM:SS', which sorts and compares correctly.
import { sql } from 'drizzle-orm';
import { boolean, doublePrecision, index, integer, json, pgTable, pgView, text, timestamp, unique } from 'drizzle-orm/pg-core';

export const utcNow = (shift = '0') => sql<string>`utc_now(${shift}::interval)`;

export const PAY_METHODS = ['cash', 'bkash', 'nagad', 'rocket'] as const;

const id = () => integer().generatedByDefaultAsIdentity().primaryKey();
const created = () => text().notNull().default(sql`utc_now()`);

export const users = pgTable('users', {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  pass_hash: text().notNull(),
  student_id: text().notNull(),
  phone: text().notNull().default(''),
  role: text({ enum: ['student', 'admin'] }).notNull().default('student'),
  status: text({ enum: ['pending', 'approved', 'rejected', 'banned'] }).notNull().default('pending'),
  created_at: created(),
  is_demo: boolean().notNull().default(false),
  pay_with: text({ enum: PAY_METHODS }).notNull().default('cash'), // how they usually pay a driver
});

export const vehicles = pgTable('vehicles', {
  user_id: integer().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  model: text().notNull(),
  plate: text().notNull(),
  license_no: text().notNull(),
  status: text({ enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  created_at: created(),
});

export const routines = pgTable('routines', {
  id: id(),
  user_id: integer().notNull().references(() => users.id, { onDelete: 'cascade' }),
  weekday: integer().notNull(),
  time: text().notNull(),
  place: text().notNull(),
});

const rideColumns = {
  origin: text().notNull(),
  destination: text().notNull(),
  depart_at: text().notNull(),
  seats: integer().notNull(),
  fare: integer().notNull(),
  note: text().notNull().default(''),
  status: text({ enum: ['open', 'started', 'done', 'cancelled'] }).notNull().default('open'),
  created_at: created(),
  o_lat: doublePrecision(),
  o_lng: doublePrecision(),
  d_lat: doublePrecision(),
  d_lng: doublePrecision(),
  km: doublePrecision(),
  mins: integer(),
  path: text(), // the road, as an encoded polyline
};

export const rides = pgTable('rides', { id: id(), driver_id: integer().notNull().references(() => users.id), ...rideColumns },
  (t) => [index('idx_rides_status_depart').on(t.status, t.depart_at)]);

const bookingColumns = {
  seats: integer().notNull().default(1),
  fare: integer().notNull(),
  status: text({ enum: ['pending', 'accepted', 'rejected', 'cancelled'] }).notNull().default('pending'),
  pay_method: text({ enum: PAY_METHODS }),
  pay_status: text({ enum: ['unpaid', 'paid'] }).notNull().default('unpaid'),
  txn_id: text(), // for the day payments happen inside the app
  created_at: created(),
  pickup: text(),
  p_lat: doublePrecision(),
  p_lng: doublePrecision(),
};

export const bookings = pgTable('bookings', {
  id: id(),
  ride_id: integer().notNull().references(() => rides.id),
  rider_id: integer().notNull().references(() => users.id),
  ...bookingColumns,
}, (t) => [unique('bookings_ride_id_rider_id_key').on(t.ride_id, t.rider_id), index('idx_bookings_rider').on(t.rider_id)]);

export const messages = pgTable('messages', {
  id: id(),
  booking_id: integer().notNull().references(() => bookings.id, { onDelete: 'cascade' }),
  sender_id: integer().notNull().references(() => users.id),
  body: text().notNull(),
  offer: integer(),
  accepted: integer().notNull().default(0),
  created_at: created(),
}, (t) => [index('idx_messages_booking').on(t.booking_id)]);

export const locations = pgTable('locations', {
  ride_id: integer().primaryKey().references(() => rides.id, { onDelete: 'cascade' }),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  updated_at: created(),
});

export const sos = pgTable('sos', {
  id: id(),
  user_id: integer().notNull().references(() => users.id),
  ride_id: integer().references(() => rides.id),
  lat: doublePrecision(),
  lng: doublePrecision(),
  message: text().notNull().default(''),
  resolved: integer().notNull().default(0),
  created_at: created(),
});

export const ratings = pgTable('ratings', {
  id: id(),
  ride_id: integer().notNull().references(() => rides.id),
  from_id: integer().notNull().references(() => users.id),
  to_id: integer().notNull().references(() => users.id),
  stars: integer().notNull(),
  comment: text().notNull().default(''),
  created_at: created(),
}, (t) => [unique('ratings_ride_id_from_id_to_id_key').on(t.ride_id, t.from_id, t.to_id), index('idx_ratings_to').on(t.to_id)]);

export const complaints = pgTable('complaints', {
  id: id(),
  from_id: integer().notNull().references(() => users.id),
  against_id: integer().notNull().references(() => users.id),
  ride_id: integer().references(() => rides.id),
  body: text().notNull(),
  status: text({ enum: ['open', 'resolved'] }).notNull().default('open'),
  created_at: created(),
});

/** Tries per key, counted here so limits hold however many copies of the server are running. */
export const attempts = pgTable('attempts', { key: text().primaryKey(), n: integer().notNull(), resets_at: timestamp({ withTimezone: true }).notNull() });
export const geoCache = pgTable('geo_cache', { key: text().primaryKey(), body: text().notNull(), created_at: created() });
export const pushSubs = pgTable('push_subs', {
  endpoint: text().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: 'cascade' }),
  sub: text().notNull(),
}, (t) => [index('idx_push_user').on(t.user_id)]);

// What the app shows for a person, a ride and a booking, each in one query. The SQL is in the first migration.
export type Rating = { avg: number | null; n: number };
export type Person = { id: number; name: string; rating: Rating };

export const personView = pgView('person_view', { id: integer().notNull(), is_demo: boolean().notNull(), person: json().$type<Person>().notNull() }).existing();

export const rideView = pgView('ride_view', {
  id: integer().notNull(),
  driver_id: integer().notNull(),
  ...rideColumns,
  seats_left: integer().notNull(),
  demo: boolean().notNull(),
  driver: json().$type<Person>().notNull(),
  vehicle: json().$type<{ model: string; plate: string } | null>(),
}).existing();
export type Ride = typeof rideView.$inferSelect;

export const bookingView = pgView('booking_view', {
  id: integer().notNull(),
  ride_id: integer().notNull(),
  rider_id: integer().notNull(),
  ...bookingColumns,
  ride: json().$type<Ride>().notNull(),
  rider: json().$type<Person>().notNull(),
}).existing();
export type Booking = typeof bookingView.$inferSelect;
