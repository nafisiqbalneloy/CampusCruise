import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, normalize, extname, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDb } from './db.js';
import { openDemo } from './demo.js';
import { makeGeo } from './geo.js';
import { decode, nearRoad } from '../public/geo-math.js';
import { makePush } from './push.js';
import { hashPassword, verifyPassword, makeToken, readToken, parseCookies } from './auth.js';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = m => new HttpError(400, m);
const forbidden = m => new HttpError(403, m);
const notFound = (m = 'Not found') => new HttpError(404, m);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

const str = (v, name, { min = 1, max = 200 } = {}) => {
  if (typeof v !== 'string') throw bad(`${name} is required`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw bad(`${name} must be ${min}-${max} characters`);
  return s;
};
const int = (v, name, min, max) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} must be a whole number from ${min} to ${max}`);
  return n;
};

export async function createApp({ database = {}, publicDir, secret, allowedDomain = 'uiu.ac.bd', secureCookie = false, demo = false, temporary = false, beforeReply, behindProxy = false, push: pushKeys, askMaps } = {}) {
  const db = await openDb(database);
  const geo = makeGeo(db, askMaps), push = makePush(db, pushKeys);
  const q = {
    userById: id => db.get('SELECT id,name,email,student_id,phone,role,status,is_demo,created_at FROM users WHERE id=?', id),
    userByEmail: email => db.get('SELECT * FROM users WHERE email=?', email),
    vehicle: id => db.get('SELECT model,plate,license_no,status FROM vehicles WHERE user_id=?', id),
    ride: id => db.get('SELECT * FROM ride_view WHERE id=?', id),
    booking: id => db.get('SELECT * FROM booking_view WHERE id=?', id),
    rating: async id => (await db.get('SELECT person FROM person_view WHERE id=?', id)).person.rating,
  };

  /** Counts tries in the database, so the limit holds however many copies of the server are running. */
  const allow = async (key, max, minutes) => (await db.get(`INSERT INTO attempts (key,n,resets_at) VALUES (?,1,now() + ?::int * interval '1 minute')
    ON CONFLICT (key) DO UPDATE SET n=CASE WHEN attempts.resets_at < now() THEN 1 ELSE attempts.n+1 END,
      resets_at=CASE WHEN attempts.resets_at < now() THEN excluded.resets_at ELSE attempts.resets_at END RETURNING n`, key, minutes)).n <= max;

  function setSession(res, userId) {
    const flags = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secureCookie ? '; Secure' : ''}`;
    res.setHeader('Set-Cookie', `cc_session=${makeToken(secret, userId)}; ${flags}`);
  }

  const needUser = ctx => { if (!ctx.user) throw new HttpError(401, 'Please log in'); return ctx.user; };
  const needApproved = ctx => {
    const u = needUser(ctx);
    if (u.status !== 'approved') throw forbidden('Your account is waiting for admin verification');
    return u;
  };
  const needAdmin = ctx => {
    const u = needUser(ctx);
    if (u.role !== 'admin') throw forbidden('Admins only');
    return u;
  };
  const needDriver = async ctx => {
    const u = needApproved(ctx);
    const v = await q.vehicle(u.id);
    if (!v || v.status !== 'approved') throw forbidden('You need an approved driver profile to do this');
    return u;
  };
  const participant = async (user, ride) => {
    if (user.id === ride.driver_id) return true;
    return !!await db.get("SELECT 1 FROM bookings WHERE ride_id=? AND rider_id=? AND status='accepted'", ride.id, user.id);
  };
  const bookingAccess = async (user, id) => {
    const b = await q.booking(id);
    if (!b) throw notFound('Booking not found');
    const ride = b.ride;
    if (user.id !== b.rider_id && user.id !== ride.driver_id) throw forbidden('Not your booking');
    return { b, ride };
  };

  /** A point on the map, or null when none was sent. */
  const point = (lat, lng) => {
    if (lat == null || lat === '' || lng == null || lng === '') return null;
    const p = { lat: Number(lat), lng: Number(lng) };
    if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180)) throw bad('That spot is not on the map');
    return p;
  };
  // Visitors trying the demo and real students never see each other's rides.
  const rideFor = async (user, id) => { const r = await q.ride(Number(id)); return r && r.demo === user.is_demo ? r : null; };
  const first = name => name.split(' ')[0];

  // ---------- routes ----------
  const routes = [];
  const route = (method, path, handler) => {
    const keys = [];
    const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler });
  };

  // --- auth & profile ---
  route('POST', '/api/register', async ctx => {
    if (temporary) throw forbidden('Sign-up isn’t open yet. Use “Try as rider” or “Try as driver” for now.');
    if (!await allow(`register ${ctx.ip}`, 10, 60)) throw new HttpError(429, 'Too many sign-ups, try again later');
    const b = ctx.body;
    const email = str(b.email, 'Email', { max: 120 }).toLowerCase();
    const domain = email.split('@')[1] || '';
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || !(domain === allowedDomain || domain.endsWith('.' + allowedDomain))) {
      throw bad(`Use your official UIU email (…@${allowedDomain})`);
    }
    const password = str(b.password, 'Password', { min: 8, max: 100 });
    if (await q.userByEmail(email)) throw new HttpError(409, 'That email is already registered');
    const { id } = await db.get('INSERT INTO users (name,email,pass_hash,student_id,phone) VALUES (?,?,?,?,?) RETURNING id', 
      str(b.name, 'Name', { max: 80 }), email, hashPassword(password),
      str(b.student_id, 'Student ID', { min: 5, max: 20 }), String(b.phone || '').trim().slice(0, 20));
    setSession(ctx.res, id);
    return { status: 201, data: { user: await q.userById(id) } };
  });

  route('POST', '/api/login', async ctx => {
    const email = str(ctx.body.email, 'Email').toLowerCase();
    if (!await allow(`login ${ctx.ip} ${email}`, 10, 15)) throw new HttpError(429, 'Too many attempts, try again in a few minutes');
    const u = await q.userByEmail(email);
    if (!u || !verifyPassword(String(ctx.body.password || ''), u.pass_hash)) throw new HttpError(401, 'Wrong email or password');
    if (u.status === 'banned') throw forbidden('This account has been suspended');
    setSession(ctx.res, u.id);
    return { data: { user: await q.userById(u.id) } };
  });

  // A live site nobody can enter shows nothing, so visitors may look around as a made-up rider or driver.
  route('GET', '/api/demo', () => ({ data: { on: demo, temporary } }));
  route('POST', '/api/demo', async ctx => {
    if (!demo) throw notFound();
    if (!await allow(`demo ${ctx.ip}`, 30, 15)) throw new HttpError(429, 'Too many tries, wait a few minutes');
    const id = await openDemo(db, geo, ctx.body.as === 'driver' ? 'driver' : 'rider');
    setSession(ctx.res, id);
    return { data: { user: await q.userById(id) } };
  });

  route('POST', '/api/logout', async ctx => {
    ctx.res.setHeader('Set-Cookie', 'cc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return { data: { ok: true } };
  });

  route('GET', '/api/me', async ctx => {
    const u = needUser(ctx);
    return { data: { user: u, vehicle: await q.vehicle(u.id) || null, rating: await q.rating(u.id),
      routines: await db.all('SELECT weekday,time,place FROM routines WHERE user_id=? ORDER BY weekday,time', u.id) } };
  });

  route('PUT', '/api/me', async ctx => {
    const u = needUser(ctx);
    await db.run('UPDATE users SET name=?, phone=? WHERE id=?', 
      str(ctx.body.name, 'Name', { max: 80 }), String(ctx.body.phone || '').trim().slice(0, 20), u.id);
    return { data: { user: await q.userById(u.id) } };
  });

  route('POST', '/api/driver/apply', async ctx => {
    const u = needApproved(ctx);
    const b = ctx.body;
    const v = [str(b.model, 'Bike model', { max: 60 }), str(b.plate, 'Plate number', { max: 30 }), str(b.license_no, 'Licence number', { max: 40 })];
    await db.run(`INSERT INTO vehicles (user_id,model,plate,license_no,status) VALUES (?,?,?,?, 'pending')
      ON CONFLICT(user_id) DO UPDATE SET model=excluded.model, plate=excluded.plate, license_no=excluded.license_no, status='pending'`, u.id, ...v);
    return { status: 201, data: { vehicle: await q.vehicle(u.id) } };
  });

  route('PUT', '/api/routines', async ctx => {
    const u = needApproved(ctx);
    const list = Array.isArray(ctx.body.routines) ? ctx.body.routines.slice(0, 14) : [];
    await db.tx(async t => {
      await t.run('DELETE FROM routines WHERE user_id=?', u.id);
      for (const r of list) {
        const time = str(r.time, 'Time', { max: 5 });
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad('Time must look like 09:30');
        await t.run('INSERT INTO routines (user_id,weekday,time,place) VALUES (?,?,?,?)', u.id, int(r.weekday, 'Weekday', 0, 6), time, str(r.place, 'Place', { max: 80 }));
      }
    });
    return { data: { ok: true } };
  });

  // --- maps ---
  const mapAnswer = async work => { try { return await work(); } catch { throw new HttpError(503, 'The map search isn’t answering. Put the pin on the map instead.'); } };
  route('GET', '/api/places', async ctx => {
    const u = needApproved(ctx);
    if (!await allow(`map ${u.id}`, 120, 60)) throw new HttpError(429, 'Too many map searches. Wait a little.');
    const places = await mapAnswer(() => geo.search(str(ctx.query.q, 'Place', { min: 2, max: 80 })));
    return { data: { places } };
  });
  route('GET', '/api/places/at', async ctx => {
    const u = needApproved(ctx), p = point(ctx.query.lat, ctx.query.lng);
    if (!p) throw bad('Pick a spot on the map');
    if (!await allow(`map ${u.id}`, 120, 60)) throw new HttpError(429, 'Too many map searches. Wait a little.');
    return { data: { place: await mapAnswer(() => geo.at(p)) } };
  });
  route('GET', '/api/road', async ctx => {
    const u = needApproved(ctx), a = point(ctx.query.from_lat, ctx.query.from_lng), b = point(ctx.query.to_lat, ctx.query.to_lng);
    if (!a || !b) throw bad('Pick both places');
    if (!await allow(`map ${u.id}`, 120, 60)) throw new HttpError(429, 'Too many map searches. Wait a little.');
    const road = await geo.road(a, b);
    return { data: { road: { ...road, fare: Math.max(20, Math.round((10 + road.km * 5) / 5) * 5) } } };
  });

  // --- notifications ---
  route('GET', '/api/push', () => ({ data: { key: push.key } }));
  route('POST', '/api/push', async ctx => {
    const u = needUser(ctx), sub = ctx.body.sub;
    if (!push.valid(sub)) throw bad('This browser can’t get notifications');
    await db.run('INSERT INTO push_subs (endpoint,user_id,sub) VALUES (?,?,?) ON CONFLICT (endpoint) DO UPDATE SET user_id=excluded.user_id, sub=excluded.sub', sub.endpoint, u.id, JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }));
    return { status: 201, data: { ok: true } };
  });
  route('POST', '/api/push/off', async ctx => {
    const u = needUser(ctx);
    await db.run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', String(ctx.body.endpoint || ''), u.id);
    return { data: { ok: true } };
  });

  // --- rides ---
  route('GET', '/api/rides', async ctx => {
    needApproved(ctx);
    const { from = '', to = '', date = '', max_fare = '' } = ctx.query;
    const u = ctx.user, start = point(ctx.query.from_lat, ctx.query.from_lng), end = point(ctx.query.to_lat, ctx.query.to_lng);
    let sql = "SELECT * FROM ride_view WHERE status='open' AND seats_left > 0 AND depart_at >= utc_now('-30 minutes') AND demo=?";
    const args = [u.is_demo];
    if (date) { sql += " AND to_char(depart_at::timestamp + interval '6 hours','YYYY-MM-DD')=?"; args.push(date); }
    if (max_fare) { sql += ' AND fare<=?'; args.push(int(max_fare, 'Max fare', 0, 100000)); }
    sql += ' ORDER BY depart_at LIMIT 200';
    const has = (text, part) => text.toLowerCase().includes(String(part).trim().toLowerCase());
    const WALK = 1500; // metres someone would go to meet the bike
    const rides = [];
    for (const r of await db.all(sql, ...args)) {
      const road = r.o_lat == null ? null : r.path ? decode(r.path) : [{ lat: r.o_lat, lng: r.o_lng }, { lat: r.d_lat, lng: r.d_lng }];
      const on = start && road && nearRoad(start, road), off = end && road && nearRoad(end, road);
      // With points: the bike must pass near both, in the right order. Without: compare names.
      if (from && !(on ? on.metres <= WALK : has(r.origin, from))) continue;
      if (to && !(off ? off.metres <= WALK : has(r.destination, to))) continue;
      if (on && off && on.at >= off.at) continue;
      rides.push(on ? { ...r, walk: Math.round(on.metres / 10) * 10 } : r);
      if (rides.length === 100) break;
    }
    return { data: { rides } };
  });

  // Smart matching: rides near the user's saved class routine (same weekday, ±60 min, destination/origin matches the place).
  route('GET', '/api/rides/recommended', async ctx => {
    const u = needApproved(ctx);
    const routines = await db.all('SELECT weekday,time,place FROM routines WHERE user_id=?', u.id);
    if (!routines.length) return { data: { rides: [], hint: 'Add your class routine in Profile to get matches' } };
    const rides = await db.all("SELECT * FROM ride_view WHERE status='open' AND seats_left > 0 AND driver_id<>? AND demo=? AND depart_at >= utc_now() ORDER BY depart_at LIMIT 200", u.id, u.is_demo);
    const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const scored = [];
    for (const r of rides) {
      const d = new Date(Date.parse(r.depart_at.replace(' ', 'T') + 'Z') + 6 * 3600e3); // Dhaka time, like the class times
      let best = 0;
      for (const rt of routines) {
        const place = rt.place.toLowerCase();
        if (!r.destination.toLowerCase().includes(place) && !r.origin.toLowerCase().includes(place)) continue;
        let s = 2;
        if (d.getUTCDay() === rt.weekday) s += 1;
        const diff = Math.abs(minutes(`${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`) - minutes(rt.time));
        if (diff <= 60) s += 2 - diff / 60;
        if (s > best) best = s;
      }
      if (best >= 3) scored.push({ ...r, match: Math.round(best * 20) });
    }
    scored.sort((a, b) => b.match - a.match);
    return { data: { rides: scored.slice(0, 10) } };
  });

  route('POST', '/api/rides', async ctx => {
    const u = await needDriver(ctx);
    const b = ctx.body;
    const when = new Date(String(b.depart_at));
    if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 5 * 60000) throw bad('Pick a departure time in the future');
    const start = point(b.o_lat, b.o_lng), end = point(b.d_lat, b.d_lng);
    const origin = str(b.origin, 'Pickup', { max: 100 }), destination = str(b.destination, 'Destination', { max: 100 });
    const seats = int(b.seats, 'Seats', 1, 3), fare = int(b.fare, 'Fare', 0, 5000);
    const road = start && end ? await geo.road(start, end) : {};
    if (road.km > 80) throw bad('That is too far for a campus ride');
    const { id } = await db.get('INSERT INTO rides (driver_id,origin,destination,depart_at,seats,fare,note,o_lat,o_lng,d_lat,d_lng,km,mins,path) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id',
      u.id, origin, destination, when.toISOString().slice(0, 19).replace('T', ' '), seats, fare, String(b.note || '').trim().slice(0, 200),
      start?.lat ?? null, start?.lng ?? null, end?.lat ?? null, end?.lng ?? null, road.km ?? null, road.mins ?? null, road.path ?? null);
    return { status: 201, data: { ride: await q.ride(id) } };
  });

  route('GET', '/api/rides/:id', async ctx => {
    const u = needApproved(ctx);
    const r = await rideFor(u, ctx.params.id);
    if (!r) throw notFound('Ride not found');
    const out = { ride: r };
    if (u.id === r.driver_id) {
      out.bookings = await db.all('SELECT * FROM booking_view WHERE ride_id=? ORDER BY id', r.id);
    } else {
      const mine = await db.get('SELECT * FROM booking_view WHERE ride_id=? AND rider_id=?', r.id, u.id);
      out.booking = mine || null;
    }
    return { data: out };
  });

  route('PATCH', '/api/rides/:id', async ctx => {
    const u = await needDriver(ctx);
    const r = await q.ride(Number(ctx.params.id));
    if (!r || r.driver_id !== u.id) throw notFound('Ride not found');
    const action = ctx.body.action;
    const next = { start: ['open', 'started'], finish: ['started', 'done'], cancel: ['open', 'cancelled'] }[action];
    if (!next) throw bad('Unknown action');
    if (r.status !== next[0]) throw bad(`Ride is ${r.status}; cannot ${action}`);
    const told = await db.all(`SELECT id,rider_id FROM bookings WHERE ride_id=? AND status ${action === 'cancel' ? "IN ('pending','accepted')" : "='accepted'"}`, r.id);
    await db.tx(async t => {
      const now = await t.get('SELECT status FROM rides WHERE id=? FOR UPDATE', r.id);
      if (now.status !== next[0]) throw bad(`Ride is ${now.status}; cannot ${action}`);
      await t.run('UPDATE rides SET status=? WHERE id=?', next[1], r.id);
      if (action === 'cancel') await t.run("UPDATE bookings SET status='cancelled' WHERE ride_id=? AND status IN ('pending','accepted')", r.id);
      if (action === 'start') await t.run("UPDATE bookings SET status='rejected' WHERE ride_id=? AND status='pending'", r.id);
    });
    const news = { start: ['Your ride has started', 'Follow the bike on the map.'], finish: ['You’ve arrived', 'How was the ride?'], cancel: ['Your ride was cancelled', `${r.origin} to ${r.destination}`] }[action];
    for (const p of told) await push.tell([p.rider_id], news[0], news[1], `/#/chat/${p.id}`);
    return { data: { ride: await q.ride(r.id) } };
  });

  route('POST', '/api/rides/:id/bookings', async ctx => {
    const u = needApproved(ctx);
    const r = await rideFor(u, ctx.params.id);
    if (!r || r.status !== 'open') throw notFound('This ride is no longer open');
    if (r.driver_id === u.id) throw bad('You cannot book your own ride');
    const seats = int(ctx.body.seats ?? 1, 'Seats', 1, 3);
    if (seats > r.seats_left) throw bad('Not enough seats left');
    const existing = await db.get('SELECT id,status FROM bookings WHERE ride_id=? AND rider_id=?', r.id, u.id);
    if (existing && ['pending', 'accepted'].includes(existing.status)) throw new HttpError(409, 'You already requested this ride');
    const meet = point(ctx.body.p_lat, ctx.body.p_lng), pickup = meet ? str(ctx.body.pickup, 'Pickup place', { max: 100 }) : null;
    if (meet && r.path && nearRoad(meet, decode(r.path)).metres > 3000) throw bad('That pickup is too far from this route. Pick a spot closer to the line.');
    let id;
    if (existing) {
      await db.run("UPDATE bookings SET status='pending', seats=?, fare=?, pay_method=NULL, pay_status='unpaid', txn_id=NULL, pickup=?, p_lat=?, p_lng=? WHERE id=?", seats, r.fare * seats, pickup, meet?.lat ?? null, meet?.lng ?? null, existing.id);
      id = existing.id;
    } else {
      ({ id } = await db.get('INSERT INTO bookings (ride_id,rider_id,seats,fare,pickup,p_lat,p_lng) VALUES (?,?,?,?,?,?,?) RETURNING id', r.id, u.id, seats, r.fare * seats, pickup, meet?.lat ?? null, meet?.lng ?? null));
    }
    await push.tell([r.driver_id], `${first(u.name)} wants a seat`, `${pickup || r.origin} to ${r.destination}`, `/#/ride/${r.id}`);
    return { status: 201, data: { booking: await q.booking(id) } };
  });

  route('POST', '/api/rides/:id/location', async ctx => {
    const u = needApproved(ctx);
    const r = await q.ride(Number(ctx.params.id));
    if (!r || r.driver_id !== u.id) throw notFound('Ride not found');
    if (r.status !== 'started') throw bad('Start the ride before sharing your location');
    const lat = Number(ctx.body.lat), lng = Number(ctx.body.lng);
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) throw bad('Invalid coordinates');
    await db.run(`INSERT INTO locations (ride_id,lat,lng,updated_at) VALUES (?,?,?,utc_now())
      ON CONFLICT(ride_id) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,updated_at=excluded.updated_at`, r.id, lat, lng);
    return { data: { ok: true } };
  });

  route('GET', '/api/rides/:id/location', async ctx => {
    const u = needApproved(ctx);
    const r = await q.ride(Number(ctx.params.id));
    if (!r || !await participant(u, r)) throw notFound('Ride not found');
    return { data: { status: r.status, location: (r.status === 'started' && await db.get('SELECT lat,lng,updated_at FROM locations WHERE ride_id=?', r.id)) || null } };
  });

  route('POST', '/api/rides/:id/ratings', async ctx => {
    const u = needApproved(ctx);
    const r = await q.ride(Number(ctx.params.id));
    if (!r || r.status !== 'done') throw bad('You can rate once the ride is finished');
    if (!await participant(u, r)) throw forbidden('You were not on this ride');
    const toId = int(ctx.body.to_id, 'Person', 1, 1e9);
    const toOk = toId === r.driver_id
      ? u.id !== r.driver_id
      : u.id === r.driver_id && await db.get("SELECT 1 FROM bookings WHERE ride_id=? AND rider_id=? AND status='accepted'", r.id, toId);
    if (!toOk) throw bad('You cannot rate that person for this ride');
    try {
      await db.run('INSERT INTO ratings (ride_id,from_id,to_id,stars,comment) VALUES (?,?,?,?,?)', 
        r.id, u.id, toId, int(ctx.body.stars, 'Stars', 1, 5), String(ctx.body.comment || '').trim().slice(0, 300));
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'You already rated this person for this ride');
      throw e;
    }
    return { status: 201, data: { rating: await q.rating(toId) } };
  });

  // --- my stuff ---
  route('GET', '/api/my/rides', async ctx => {
    const u = needApproved(ctx);
    const rides = await db.all('SELECT * FROM ride_view WHERE driver_id=? ORDER BY depart_at DESC LIMIT 50', u.id);
    const bookings = await db.all('SELECT * FROM booking_view WHERE ride_id = ANY(?) ORDER BY id', rides.map(r => r.id));
    return { data: { rides: rides.map(r => ({ ...r, bookings: bookings.filter(b => b.ride_id === r.id) })) } };
  });

  route('GET', '/api/my/bookings', async ctx => {
    const u = needApproved(ctx);
    const rows = await db.all('SELECT * FROM booking_view WHERE rider_id=? ORDER BY id DESC LIMIT 50', u.id);
    const rated = await db.all('SELECT ride_id,to_id FROM ratings WHERE from_id=?', u.id);
    return { data: { bookings: rows, rated } };
  });

  // --- bookings, chat, payment ---
  route('PATCH', '/api/bookings/:id', async ctx => {
    const u = needApproved(ctx);
    const { b, ride } = await bookingAccess(u, Number(ctx.params.id));
    const action = ctx.body.action;
    if (['accept', 'reject', 'cash_received'].includes(action) && u.id !== ride.driver_id) throw forbidden('Only the driver can do that');
    if (action === 'cancel' && u.id !== b.rider_id) throw forbidden('Only the rider can cancel');
    await db.tx(async t => {
      // Holding the ride row means two requests can't take the same last seat.
      await t.get('SELECT id FROM rides WHERE id=? FOR UPDATE', ride.id);
      const cur = await t.get('SELECT * FROM booking_view WHERE id=?', b.id), trip = cur.ride;
      if (action === 'accept') {
        if (cur.status !== 'pending' || trip.status !== 'open') throw bad('This request can no longer be accepted');
        if (cur.seats > trip.seats_left) throw bad('Not enough seats left');
        await t.run("UPDATE bookings SET status='accepted' WHERE id=?", b.id);
      } else if (action === 'reject') {
        if (cur.status !== 'pending') throw bad('Only pending requests can be rejected');
        await t.run("UPDATE bookings SET status='rejected' WHERE id=?", b.id);
      } else if (action === 'cancel') {
        if (!['pending', 'accepted'].includes(cur.status) || ['started', 'done'].includes(trip.status)) throw bad('This booking cannot be cancelled now');
        await t.run("UPDATE bookings SET status='cancelled' WHERE id=?", b.id);
      } else if (action === 'cash_received') {
        if (cur.status !== 'accepted' || cur.pay_method !== 'cash' || cur.pay_status === 'paid') throw bad('No cash payment to confirm');
        await t.run("UPDATE bookings SET pay_status='paid' WHERE id=?", b.id);
      } else throw bad('Unknown action');
    });
    const news = { accept: [b.rider_id, `${first(u.name)} said yes`, 'Your seat is confirmed. Open the trip to chat and pay.'], reject: [b.rider_id, `${first(u.name)} can’t take you`, 'Have a look at the other rides.'],
      cancel: [ride.driver_id, `${first(u.name)} cancelled`, `${ride.origin} to ${ride.destination}`] }[action];
    if (news) await push.tell([news[0]], news[1], news[2], action === 'cancel' ? `/#/ride/${ride.id}` : `/#/chat/${b.id}`);
    return { data: { booking: await q.booking(b.id) } };
  });

  // One trip with everything its page needs. Phone numbers are shared only once a seat is confirmed.
  route('GET', '/api/bookings/:id', async ctx => {
    const u = needApproved(ctx);
    const { b, ride } = await bookingAccess(u, Number(ctx.params.id));
    const other = u.id === b.rider_id ? ride.driver_id : b.rider_id;
    const phone = b.status === 'accepted' && ride.status !== 'done' ? (await q.userById(other)).phone : '';
    return { data: { booking: b, phone } };
  });

  route('GET', '/api/bookings/:id/messages', async ctx => {
    const u = needApproved(ctx);
    const { b } = await bookingAccess(u, Number(ctx.params.id));
    const messages = await db.all('SELECT m.id,m.sender_id,u.name AS sender,m.body,m.offer,m.accepted,m.created_at FROM messages m JOIN users u ON u.id=m.sender_id WHERE booking_id=? ORDER BY m.id', b.id);
    return { data: { messages, fare: b.fare } };
  });

  route('POST', '/api/bookings/:id/messages', async ctx => {
    const u = needApproved(ctx);
    const { b } = await bookingAccess(u, Number(ctx.params.id));
    if (['rejected', 'cancelled'].includes(b.status)) throw bad('This chat is closed');
    const offer = ctx.body.offer == null || ctx.body.offer === '' ? null : int(ctx.body.offer, 'Offer', 0, 5000 * 3);
    const body = offer != null && !ctx.body.body ? `Proposed fare: ৳${offer}` : str(ctx.body.body, 'Message', { max: 500 });
    const { id } = await db.get('INSERT INTO messages (booking_id,sender_id,body,offer) VALUES (?,?,?,?) RETURNING id', b.id, u.id, body, offer);
    await push.tell([u.id === b.rider_id ? b.ride.driver_id : b.rider_id], `${first(u.name)}${offer == null ? '' : ` offers ৳${offer}`}`, body, `/#/chat/${b.id}`);
    return { status: 201, data: { id } };
  });

  route('POST', '/api/messages/:id/accept', async ctx => {
    const u = needApproved(ctx);
    const m = await db.get('SELECT * FROM messages WHERE id=?', Number(ctx.params.id));
    if (!m || m.offer == null) throw notFound('Offer not found');
    const { b } = await bookingAccess(u, m.booking_id);
    if (['rejected', 'cancelled'].includes(b.status)) throw bad('This chat is closed');
    if (m.sender_id === u.id) throw bad('The other person has to accept your offer');
    if (b.pay_status === 'paid') throw bad('Already paid; the fare can no longer change');
    await db.tx(async t => {
      await t.run('UPDATE messages SET accepted=1 WHERE id=?', m.id);
      await t.run('UPDATE bookings SET fare=? WHERE id=?', m.offer, b.id);
    });
    return { data: { fare: m.offer } };
  });

  // Payments are a SANDBOX: no real money moves. bKash/Nagad get a fake transaction id.
  route('POST', '/api/bookings/:id/pay', async ctx => {
    const u = needApproved(ctx);
    const { b } = await bookingAccess(u, Number(ctx.params.id));
    if (u.id !== b.rider_id) throw forbidden('Only the rider pays');
    if (b.status !== 'accepted') throw bad('Pay after the driver accepts your request');
    if (b.pay_status === 'paid') throw bad('Already paid');
    const method = ctx.body.method;
    if (!['bkash', 'nagad', 'cash'].includes(method)) throw bad('Choose bKash, Nagad or cash');
    if (method === 'cash') {
      await db.run("UPDATE bookings SET pay_method='cash' WHERE id=?", b.id);
    } else {
      await db.run("UPDATE bookings SET pay_method=?, pay_status='paid', txn_id=? WHERE id=?", method, 'SBX-' + randomBytes(5).toString('hex').toUpperCase(), b.id);
    }
    return { data: { booking: await q.booking(b.id) } };
  });

  // --- safety ---
  route('POST', '/api/sos', async ctx => {
    const u = needApproved(ctx);
    const rideId = ctx.body.ride_id ? Number(ctx.body.ride_id) : null;
    if (rideId) {
      const r = await q.ride(rideId);
      if (!r || !await participant(u, r)) throw forbidden('You are not on that ride');
    }
    const lat = Number.isFinite(Number(ctx.body.lat)) ? Number(ctx.body.lat) : null;
    const lng = Number.isFinite(Number(ctx.body.lng)) ? Number(ctx.body.lng) : null;
    const { id } = await db.get('INSERT INTO sos (user_id,ride_id,lat,lng,message) VALUES (?,?,?,?,?) RETURNING id', u.id, rideId, lat, lng, String(ctx.body.message || '').trim().slice(0, 200));
    if (!u.is_demo) await push.tell((await db.all("SELECT id FROM users WHERE role='admin'")).map(a => a.id), `SOS from ${u.name}`, u.phone ? `Call ${u.phone} now.` : 'Open the admin page now.', '/#/admin');
    return { status: 201, data: { id } };
  });

  route('POST', '/api/complaints', async ctx => {
    const u = needApproved(ctx);
    const against = int(ctx.body.against_id, 'Person', 1, 1e9);
    if (against === u.id || !await q.userById(against)) throw bad('Pick a valid person to report');
    const { id } = await db.get('INSERT INTO complaints (from_id,against_id,ride_id,body) VALUES (?,?,?,?) RETURNING id', 
      u.id, against, ctx.body.ride_id ? Number(ctx.body.ride_id) : null, str(ctx.body.body, 'Details', { min: 10, max: 600 }));
    return { status: 201, data: { id } };
  });

  // --- admin ---
  route('GET', '/api/admin/stats', async ctx => {
    needAdmin(ctx);
    const n = async sql => (await db.get(sql)).n;
    return { data: {
      users: await n("SELECT COUNT(*)::int AS n FROM users WHERE role='student'"),
      pending_users: await n("SELECT COUNT(*)::int AS n FROM users WHERE status='pending'"),
      pending_drivers: await n("SELECT COUNT(*)::int AS n FROM vehicles WHERE status='pending'"),
      rides: await n('SELECT COUNT(*)::int AS n FROM rides'),
      completed: await n("SELECT COUNT(*)::int AS n FROM rides WHERE status='done'"),
      open_complaints: await n("SELECT COUNT(*)::int AS n FROM complaints WHERE status='open'"),
      open_sos: await n('SELECT COUNT(*)::int AS n FROM sos WHERE resolved=0'),
    } };
  });

  route('GET', '/api/admin/users', async ctx => {
    needAdmin(ctx);
    const status = ctx.query.status;
    const rows = status
      ? await db.all("SELECT id,name,email,student_id,phone,status,created_at FROM users WHERE role='student' AND status=? ORDER BY id DESC LIMIT 200", status)
      : await db.all("SELECT id,name,email,student_id,phone,status,created_at FROM users WHERE role='student' ORDER BY id DESC LIMIT 200");
    return { data: { users: rows } };
  });

  route('PATCH', '/api/admin/users/:id', async ctx => {
    const admin = needAdmin(ctx);
    const id = Number(ctx.params.id);
    if (id === admin.id) throw bad('You cannot change your own status');
    const status = ctx.body.status;
    if (!['approved', 'rejected', 'banned', 'pending'].includes(status)) throw bad('Invalid status');
    const t = await q.userById(id);
    if (!t || t.role === 'admin') throw notFound('User not found');
    await db.run('UPDATE users SET status=? WHERE id=?', status, id);
    if (status === 'approved' && t.status !== 'approved') await push.tell([id], 'You’re verified', 'You can find and offer rides now.', '/#/');
    return { data: { user: await q.userById(id) } };
  });

  route('GET', '/api/admin/drivers', async ctx => {
    needAdmin(ctx);
    const rows = await db.all('SELECT v.user_id,u.name,u.student_id,v.model,v.plate,v.license_no,v.status FROM vehicles v JOIN users u ON u.id=v.user_id ORDER BY (v.status=\'pending\') DESC, v.created_at DESC LIMIT 200');
    return { data: { drivers: rows } };
  });

  route('PATCH', '/api/admin/drivers/:id', async ctx => {
    needAdmin(ctx);
    const status = ctx.body.status;
    if (!['approved', 'rejected'].includes(status)) throw bad('Invalid status');
    const r = await db.run('UPDATE vehicles SET status=? WHERE user_id=?', status, Number(ctx.params.id));
    if (!r.changes) throw notFound('Driver profile not found');
    return { data: { ok: true } };
  });

  route('GET', '/api/admin/complaints', async ctx => {
    needAdmin(ctx);
    const rows = await db.all(`SELECT c.id,c.body,c.status,c.created_at,c.ride_id,f.name AS from_name,a.name AS against_name,a.id AS against_id
      FROM complaints c JOIN users f ON f.id=c.from_id JOIN users a ON a.id=c.against_id ORDER BY (c.status='open') DESC, c.id DESC LIMIT 200`);
    return { data: { complaints: rows } };
  });

  route('PATCH', '/api/admin/complaints/:id', async ctx => {
    needAdmin(ctx);
    await db.run("UPDATE complaints SET status='resolved' WHERE id=?", Number(ctx.params.id));
    return { data: { ok: true } };
  });

  route('GET', '/api/admin/sos', async ctx => {
    needAdmin(ctx);
    const rows = await db.all('SELECT s.id,s.ride_id,s.lat,s.lng,s.message,s.resolved,s.created_at,u.name,u.phone FROM sos s JOIN users u ON u.id=s.user_id ORDER BY s.resolved, s.id DESC LIMIT 100');
    return { data: { sos: rows } };
  });

  route('PATCH', '/api/admin/sos/:id', async ctx => {
    needAdmin(ctx);
    await db.run('UPDATE sos SET resolved=1 WHERE id=?', Number(ctx.params.id));
    return { data: { ok: true } };
  });

  // ---------- http plumbing ----------
  const send = (res, status, data, extra = {}) => {
    const body = JSON.stringify(data);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra });
    res.end(body);
  };

  const readBody = req => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 100_000) { reject(new HttpError(413, 'Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(v && typeof v === 'object' ? v : {}); }
      catch { reject(bad('Invalid JSON')); }
    });
    req.on('error', reject);
  });

  async function handleApi(req, res, url) {
    const match = routes.find(r => r.method === req.method && r.re.test(url.pathname));
    if (!match) {
      if (routes.some(r => r.re.test(url.pathname))) throw new HttpError(405, 'Method not allowed');
      throw notFound('Unknown API route');
    }
    if (req.method !== 'GET' && !String(req.headers['content-type'] || '').startsWith('application/json') && Number(req.headers['content-length'] || 0) > 0) {
      throw new HttpError(415, 'Send JSON');
    }
    const m = url.pathname.match(match.re);
    const params = Object.fromEntries(match.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    if (params.id && !/^\d{1,9}$/.test(params.id)) throw notFound();
    const uid = readToken(secret, parseCookies(req.headers.cookie).cc_session);
    let user = uid ? await q.userById(uid) : null;
    if (user && user.status === 'banned') user = null;
    const body = req.method === 'GET' ? {} : await readBody(req);
    const ctx = { req, res, user, params, body, query: Object.fromEntries(url.searchParams), ip: (behindProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?' };
    const out = await match.handler(ctx);
    if (beforeReply && req.method !== 'GET') await beforeReply();
    send(res, out.status || 200, out.data);
  }

  function serveStatic(req, res, url) {
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    const rel = normalize(decodeURIComponent(p)).replace(/^([/\\])+/, '');
    const file = join(publicDir, rel);
    if (!file.startsWith(publicDir) || !existsSync(file) || !MIME[extname(file)]) {
      res.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)], 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
    res.end(readFileSync(file));
  }

  async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
      else throw new HttpError(405, 'Method not allowed');
    } catch (err) {
      const e = err instanceof URIError ? bad('That address is broken') : err;
      if (!(e instanceof HttpError)) console.error(e);
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent) send(res, status, { error: e instanceof HttpError ? e.message : 'Something went wrong' });
    }
  }

  return { handler, db, geo };
}

export function loadSecret(dataDir) {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const f = join(dataDir, 'session.secret');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  mkdirSync(dirname(f), { recursive: true });
  const s = randomBytes(32).toString('hex');
  writeFileSync(f, s, { mode: 0o600 });
  return s;
}

export async function ensureAdmin(db, { email, password }) {
  const row = await db.get("SELECT id FROM users WHERE role='admin' LIMIT 1");
  if (row) return null;
  const pw = password || randomBytes(6).toString('base64url');
  await db.run("INSERT INTO users (name,email,pass_hash,student_id,role,status) VALUES ('Admin',?,?, 'ADMIN', 'admin','approved')", email, hashPassword(pw));
  return password ? null : pw;
}
