// The API from the outside: every test starts an empty database in memory and talks to it the way the pages do.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createApi } from '../src/server/api.ts';
import { openLocal } from '../src/server/db/client.ts';
import { type Ask, makeGeo } from '../src/server/geo.ts';
import { makePush, type PushOptions } from '../src/server/push.ts';
import { ensureAdmin } from '../src/server/services.ts';

async function boot({ demo = false, push, askMaps = async () => { throw new Error('no maps in tests'); } }: { demo?: boolean; push?: PushOptions; askMaps?: Ask } = {}) {
  const db = await openLocal();
  await ensureAdmin(db, 'admin@uiu.ac.bd', 'adminpass1');
  const api = createApi({ db, geo: makeGeo(db, askMaps), push: makePush(db, push), secret: 'test-secret', allowedDomain: 'uiu.ac.bd', secureCookie: false, behindProxy: false, demo });
  const client = () => {
    let cookie = '';
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await api.request(path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      // biome-ignore lint/suspicious/noExplicitAny: tests look at answers the way an outsider would
      return { status: res.status, data: await res.json() as any, headers: res.headers };
    };
    return { get: (p: string) => call('GET', p), post: (p: string, b = {}) => call('POST', p, b), put: (p: string, b: unknown) => call('PUT', p, b), patch: (p: string, b = {}) => call('PATCH', p, b) };
  };
  return { api, db, client };
}
type Ctx = Awaited<ReturnType<typeof boot>>;
type Client = ReturnType<Ctx['client']>;

const student = (n: number, extra = {}) => ({ name: `Student ${n}`, email: `s${n}@bscse.uiu.ac.bd`, password: 'password123', student_id: `011233${n}0${n}`, phone: '01700000000', ...extra });
const inAnHour = () => new Date(Date.now() + 3600e3).toISOString();

async function signedInStudent(ctx: Ctx, n: number) {
  const c = ctx.client();
  const r = await c.post('/api/register', student(n));
  assert.equal(r.status, 201);
  return { c, id: r.data.user.id as number };
}

async function approve(admin: Client, id: number) {
  const r = await admin.patch(`/api/admin/users/${id}`, { status: 'approved' });
  assert.equal(r.status, 200);
}

async function setup() {
  const ctx = await boot();
  const admin = ctx.client();
  assert.equal((await admin.post('/api/login', { email: 'admin@uiu.ac.bd', password: 'adminpass1' })).status, 200);
  const driver = await signedInStudent(ctx, 1);
  const rider = await signedInStudent(ctx, 2);
  await approve(admin, driver.id);
  await approve(admin, rider.id);
  assert.equal((await driver.c.post('/api/driver/apply', { model: 'Yamaha R15', plate: 'DHAKA-METRO-LA-1234', license_no: 'DL-998877' })).status, 201);
  assert.equal((await admin.patch(`/api/admin/drivers/${driver.id}`, { status: 'approved' })).status, 200);
  return { ctx, admin, driver, rider };
}

test('registration only accepts official UIU emails and starts as pending', async () => {
  const ctx = await boot();
  const c = ctx.client();
  const bad = await c.post('/api/register', student(1, { email: 'someone@gmail.com' }));
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /UIU email/);
  const ok = await c.post('/api/register', student(1));
  assert.equal(ok.status, 201);
  assert.equal(ok.data.user.status, 'pending');
  assert.equal((await c.post('/api/register', student(1))).status, 409);
  const rides = await c.get('/api/rides');
  assert.equal(rides.status, 403, 'pending users cannot use ride features');
});

test('login rejects wrong passwords and anonymous users get 401', async () => {
  const ctx = await boot();
  const c = ctx.client();
  assert.equal((await c.get('/api/me')).status, 401);
  assert.equal((await c.post('/api/login', { email: 'admin@uiu.ac.bd', password: 'nope' })).status, 401);
  assert.equal((await c.post('/api/login', { email: 'admin@uiu.ac.bd', password: 'adminpass1' })).status, 200);
  assert.equal((await c.get('/api/me')).data.user.role, 'admin');
});

test('forged or tampered session cookies are rejected', async () => {
  const ctx = await boot();
  const res = await ctx.api.request('/api/me', { headers: { Cookie: 'cc_session=1.99999999999999.AAAA' } });
  assert.equal(res.status, 401);
});

test('non-admins cannot reach admin routes; only approved drivers can post rides', async () => {
  const { rider } = await setup();
  assert.equal((await rider.c.get('/api/admin/stats')).status, 403);
  const r = await rider.c.post('/api/rides', { origin: 'A', destination: 'B', depart_at: inAnHour(), seats: 2, fare: 50 });
  assert.equal(r.status, 403);
});

test('full ride lifecycle: post, search, book, accept, negotiate, pay, track, finish, rate', async () => {
  const { driver, rider } = await setup();

  const posted = await driver.c.post('/api/rides', { origin: 'Aftabnagar', destination: 'UIU Campus', depart_at: inAnHour(), seats: 2, fare: 60, note: 'Leaving from the gate' });
  assert.equal(posted.status, 201);
  const rideId = posted.data.ride.id;
  assert.equal(posted.data.ride.seats_left, 2);

  const found = await rider.c.get('/api/rides?to=UIU&max_fare=100');
  assert.equal(found.data.rides.length, 1);
  assert.equal((await rider.c.get('/api/rides?to=Nowhere')).data.rides.length, 0);

  assert.equal((await driver.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 })).status, 400, 'driver cannot book own ride');
  const booked = await rider.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 });
  assert.equal(booked.status, 201);
  assert.equal(booked.data.booking.fare, 60);
  const bookingId = booked.data.booking.id;
  assert.equal((await rider.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 })).status, 409, 'no duplicate requests');

  assert.equal((await rider.c.post(`/api/bookings/${bookingId}/pay`, { method: 'bkash' })).status, 400, 'cannot pay before acceptance');
  assert.equal((await rider.c.patch(`/api/bookings/${bookingId}`, { action: 'accept' })).status, 403, 'rider cannot accept');
  assert.equal((await driver.c.patch(`/api/bookings/${bookingId}`, { action: 'accept' })).status, 200);
  assert.equal((await rider.c.get(`/api/rides/${rideId}`)).data.ride.seats_left, 1);

  // fare negotiation
  const offer = await rider.c.post(`/api/bookings/${bookingId}/messages`, { body: 'Can you do 50?', offer: 50 });
  assert.equal(offer.status, 201);
  assert.equal((await rider.c.post(`/api/messages/${offer.data.id}/accept`)).status, 400, 'cannot accept own offer');
  assert.equal((await driver.c.post(`/api/messages/${offer.data.id}/accept`)).data.fare, 50);
  const chat = await rider.c.get(`/api/bookings/${bookingId}/messages`);
  assert.equal(chat.data.fare, 50);
  assert.equal(chat.data.messages.length, 1);

  // the rider says how, and it counts once the driver has the money
  const paid = await rider.c.post(`/api/bookings/${bookingId}/pay`, { method: 'rocket' });
  assert.equal(paid.data.booking.pay_method, 'rocket');
  assert.equal(paid.data.booking.pay_status, 'unpaid', 'choosing a way to pay is not paying');
  assert.equal((await rider.c.patch(`/api/bookings/${bookingId}`, { action: 'paid' })).status, 403, 'riders cannot mark themselves as paid');
  assert.equal((await driver.c.patch(`/api/bookings/${bookingId}`, { action: 'paid' })).data.booking.pay_status, 'paid');
  assert.equal((await rider.c.post(`/api/bookings/${bookingId}/pay`, { method: 'cash' })).status, 400, 'already paid');
  assert.equal((await driver.c.post(`/api/messages/${offer.data.id}/accept`)).status, 400, 'fare locked after payment');

  // live tracking only once the ride has started
  assert.equal((await driver.c.post(`/api/rides/${rideId}/location`, { lat: 23.8, lng: 90.4 })).status, 400);
  assert.equal((await driver.c.patch(`/api/rides/${rideId}`, { action: 'start' })).status, 200);
  assert.equal((await driver.c.post(`/api/rides/${rideId}/location`, { lat: 23.81, lng: 90.42 })).status, 200);
  const loc = await rider.c.get(`/api/rides/${rideId}/location`);
  assert.equal(loc.data.location.lat, 23.81);
  assert.equal((await driver.c.post(`/api/rides/${rideId}/location`, { lat: 999, lng: 0 })).status, 400);

  // SOS from a rider on the ride
  const sos = await rider.c.post('/api/sos', { ride_id: rideId, lat: 23.8, lng: 90.4, message: 'Test alert' });
  assert.equal(sos.status, 201);

  // rating needs a finished ride
  assert.equal((await rider.c.post(`/api/rides/${rideId}/ratings`, { to_id: driver.id, stars: 5 })).status, 400);
  assert.equal((await driver.c.patch(`/api/rides/${rideId}`, { action: 'finish' })).status, 200);
  const rated = await rider.c.post(`/api/rides/${rideId}/ratings`, { to_id: driver.id, stars: 5, comment: 'Safe ride' });
  assert.equal(rated.status, 201);
  assert.equal(rated.data.rating.avg, 5);
  assert.equal((await rider.c.post(`/api/rides/${rideId}/ratings`, { to_id: driver.id, stars: 4 })).status, 409);
  assert.equal((await driver.c.post(`/api/rides/${rideId}/ratings`, { to_id: rider.id, stars: 4 })).status, 201);

});

test('drivers see what they earned and what is still to collect', async () => {
  const { driver, rider } = await setup();
  assert.equal((await rider.c.get('/api/my/earnings')).status, 403, 'drivers only');
  assert.equal((await rider.c.put('/api/me/pay', { method: 'nagad' })).status, 200);
  assert.equal((await rider.c.put('/api/me/pay', { method: 'gold' })).status, 400);
  const trip = async (fare: number, paid: boolean, finish = true) => {
    const ride = (await driver.c.post('/api/rides', { origin: 'Badda', destination: 'UIU Campus', depart_at: new Date().toISOString(), seats: 1, fare })).data.ride.id;
    const b = (await rider.c.post(`/api/rides/${ride}/bookings`, { seats: 1 })).data.booking;
    assert.equal(b.pay_method, 'nagad', 'starts with how they usually pay');
    await driver.c.patch(`/api/bookings/${b.id}`, { action: 'accept' });
    await driver.c.patch(`/api/rides/${ride}`, { action: 'start' });
    if (finish) await driver.c.patch(`/api/rides/${ride}`, { action: 'finish' });
    if (paid) await driver.c.patch(`/api/bookings/${b.id}`, { action: 'paid' });
  };
  await trip(60, true); await trip(40, true); await trip(50, false); await trip(70, false, false);
  const { data } = await driver.c.get('/api/my/earnings');
  assert.deepEqual([data.today, data.week, data.month, data.total, data.due], [100, 100, 100, 100, 50]);
  assert.equal(data.days.length, 7);
  assert.equal(data.trips.length, 3, 'rides still on the road are not counted yet');
});

test('seats cannot be oversold and cash payments need driver confirmation', async () => {
  const { ctx, admin, driver, rider } = await setup();
  const third = await signedInStudent(ctx, 3);
  await approve(admin, third.id);
  const { data } = await driver.c.post('/api/rides', { origin: 'Badda', destination: 'UIU Campus', depart_at: inAnHour(), seats: 1, fare: 40 });
  const rideId = data.ride.id;
  const b1 = (await rider.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 })).data.booking.id;
  const b2 = (await third.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 })).data.booking.id;
  assert.equal((await driver.c.patch(`/api/bookings/${b1}`, { action: 'accept' })).status, 200);
  assert.equal((await driver.c.patch(`/api/bookings/${b2}`, { action: 'accept' })).status, 400, 'last seat already taken');

  await rider.c.post(`/api/bookings/${b1}/pay`, { method: 'cash' });
  let mine = (await rider.c.get('/api/my/bookings')).data.bookings[0];
  assert.equal(mine.pay_status, 'unpaid');
  await driver.c.patch(`/api/bookings/${b1}`, { action: 'paid' });
  mine = (await rider.c.get('/api/my/bookings')).data.bookings[0];
  assert.equal(mine.pay_status, 'paid');
});

test('cancelling a ride cancels its bookings; strangers cannot read someone else\'s chat', async () => {
  const { ctx, admin, driver, rider } = await setup();
  const stranger = await signedInStudent(ctx, 4);
  await approve(admin, stranger.id);
  const rideId = (await driver.c.post('/api/rides', { origin: 'X', destination: 'UIU', depart_at: inAnHour(), seats: 2, fare: 30 })).data.ride.id;
  const bid = (await rider.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 })).data.booking.id;
  assert.equal((await stranger.c.get(`/api/bookings/${bid}/messages`)).status, 403);
  assert.equal((await driver.c.patch(`/api/rides/${rideId}`, { action: 'cancel' })).status, 200);
  assert.equal((await rider.c.get('/api/my/bookings')).data.bookings[0].status, 'cancelled');
});

test('smart matching recommends rides that fit the saved class routine', async () => {
  const { driver, rider } = await setup();
  const when = new Date(Date.now() + 2 * 3600e3);
  const dhaka = new Date(when.getTime() + 6 * 3600e3); // class times are saved in Dhaka time
  const hh = String(dhaka.getUTCHours()).padStart(2, '0');
  const mm = String(dhaka.getUTCMinutes()).padStart(2, '0');
  await driver.c.post('/api/rides', { origin: 'Mirpur', destination: 'UIU Campus', depart_at: when.toISOString(), seats: 2, fare: 70 });
  await driver.c.post('/api/rides', { origin: 'Sylhet', destination: 'Chittagong', depart_at: when.toISOString(), seats: 2, fare: 900 });
  assert.equal((await rider.c.get('/api/rides/recommended')).data.rides.length, 0);
  const saved = await rider.c.put('/api/routines', { routines: [{ weekday: dhaka.getUTCDay(), time: `${hh}:${mm}`, place: 'UIU' }] });
  assert.equal(saved.status, 200);
  const rec = (await rider.c.get('/api/rides/recommended')).data.rides;
  assert.equal(rec.length, 1);
  assert.equal(rec[0].destination, 'UIU Campus');
  assert.ok(rec[0].match >= 60);
  assert.equal((await rider.c.put('/api/routines', { routines: [{ weekday: 1, time: '9am', place: 'UIU' }] })).status, 400);
});

test('complaints and SOS reach the admin dashboard', async () => {
  const { admin, driver, rider } = await setup();
  assert.equal((await rider.c.post('/api/complaints', { against_id: driver.id, body: 'Driver was rude at pickup' })).status, 201);
  assert.equal((await rider.c.post('/api/complaints', { against_id: rider.id, body: 'Reporting myself is invalid' })).status, 400);
  await rider.c.post('/api/sos', { message: 'Need help' });
  const stats = (await admin.get('/api/admin/stats')).data;
  assert.equal(stats.open_complaints, 1);
  assert.equal(stats.open_sos, 1);
  const list = (await admin.get('/api/admin/complaints')).data.complaints;
  await admin.patch(`/api/admin/complaints/${list[0].id}`);
  assert.equal((await admin.get('/api/admin/stats')).data.open_complaints, 0);
});

test('banned students lose access immediately', async () => {
  const { admin, rider } = await setup();
  assert.equal((await rider.c.get('/api/rides')).status, 200);
  await admin.patch(`/api/admin/users/${rider.id}`, { status: 'banned' });
  assert.equal((await rider.c.get('/api/rides')).status, 401);
});

test('two requests accepted at the same moment cannot share the last seat', async () => {
  const { ctx, admin, driver, rider } = await setup();
  const third = await signedInStudent(ctx, 3);
  await approve(admin, third.id);
  const rideId = (await driver.c.post('/api/rides', { origin: 'Badda', destination: 'UIU Campus', depart_at: inAnHour(), seats: 1, fare: 40 })).data.ride.id;
  const ids: number[] = [];
  for (const p of [rider, third]) ids.push((await p.c.post(`/api/rides/${rideId}/bookings`, { seats: 1 })).data.booking.id);
  const results = await Promise.all(ids.map(id => driver.c.patch(`/api/bookings/${id}`, { action: 'accept' })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
});

test('wrong passwords are limited, and the demo opens only when it is switched on', async () => {
  const ctx = await boot();
  const c = ctx.client();
  for (let i = 0; i < 10; i++) assert.equal((await c.post('/api/login', { email: 'admin@uiu.ac.bd', password: 'nope' })).status, 401);
  assert.equal((await c.post('/api/login', { email: 'admin@uiu.ac.bd', password: 'adminpass1' })).status, 429);
  assert.equal((await c.post('/api/demo', { as: 'rider' })).status, 404);

  const open = await boot({ demo: true });
  const rider = open.client(), driver = open.client();
  assert.equal((await rider.post('/api/demo', { as: 'rider' })).status, 200);
  assert.ok((await rider.get('/api/rides')).data.rides.length >= 3);
  assert.equal((await driver.post('/api/demo', { as: 'driver' })).status, 200);
  assert.ok((await driver.get('/api/my/rides')).data.rides.length >= 1);
  assert.equal((await driver.get('/api/admin/stats')).status, 403);
  assert.equal((await rider.get('/api/rides/99999999999999')).status, 404);
});

// A made-up map service: one straight road, one place.
const road = '_y`pCq||fPaPv_@h@x@gTqJuTyBgXtAc_@i@w`BpPtN_CgGc|AwJa}AlC|\\hL{AxCiB'; // Aftabnagar to UIU, as OSRM sent it
const maps = { calls: 0, down: false };
const askMaps: Ask = async (url) => {
  maps.calls++;
  if (maps.down) throw new Error('down');
  const body = url.includes('/route/') ? { routes: [{ distance: 8497.4, geometry: road }] }
    : url.includes('/search') ? [{ name: 'Post Office', display_name: 'Post Office, Badda, Dhaka', lat: '23.78', lon: '90.426' }] : { name: 'Lake Road', display_name: 'Lake Road, Badda, Dhaka', lat: '23.78', lon: '90.426' };
  return { ok: true, status: 200, json: async () => body };
};
const OFF = { o_lat: 23.766, o_lng: 90.429, d_lat: 23.7975, d_lng: 90.4497 };

test('maps: roads, search on the way, pickups, demo kept apart, notifications', async () => {
  const sent: [string, { title: string }][] = [];
  const keys = { publicKey: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', privateKey: 'UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls', send: async (s: { endpoint: string }, text: string) => { sent.push([s.endpoint, JSON.parse(text)]); } };
  const ctx = await boot({ askMaps, push: keys, demo: true });
  const admin = ctx.client(); await admin.post('/api/login', { email: 'admin@uiu.ac.bd', password: 'adminpass1' });
  const driver = await signedInStudent(ctx, 1), rider = await signedInStudent(ctx, 2);
  for (const p of [driver, rider]) await approve(admin, p.id);
  await driver.c.post('/api/driver/apply', { model: 'R15', plate: 'DHAKA-METRO-LA-1234', license_no: 'DL-998877' });
  await admin.patch(`/api/admin/drivers/${driver.id}`, { status: 'approved' });

  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'x', auth: 'y' } };
  assert.equal((await driver.c.post('/api/push', { sub: { ...sub, endpoint: 'https://evil.example/x' } })).status, 400);
  assert.equal((await driver.c.post('/api/push', { sub })).status, 201);

  const r = await driver.c.post('/api/rides', { origin: 'Aftabnagar', destination: 'UIU Campus', depart_at: inAnHour(), seats: 2, fare: 50, ...OFF });
  assert.equal(r.status, 201); assert.equal(r.data.ride.km, 8.5); assert.ok(r.data.ride.path);

  const find = (a: number[], b: number[]) => rider.c.get(`/api/rides?from=x&to=y&from_lat=${a[0]}&from_lng=${a[1]}&to_lat=${b[0]}&to_lng=${b[1]}`);
  const mid = [23.7806, 90.4257], uiu = [23.7975, 90.4497];
  assert.equal((await find(mid, uiu)).data.rides.length, 1, 'passes on the way');
  assert.equal((await find(uiu, mid)).data.rides.length, 0, 'not the other way round');
  assert.equal((await find([23.874, 90.4006], uiu)).data.rides.length, 0, 'Uttara is nowhere near');

  const before = maps.calls;
  await rider.c.get('/api/places?q=post%20office'); const again = await rider.c.get('/api/places?q=Post%20Office');
  assert.equal(again.data.places[0].name, 'Post Office'); assert.equal(maps.calls, before + 1, 'asked once, then remembered');
  maps.down = true;
  assert.equal((await rider.c.get('/api/places?q=nowhere')).status, 503);
  const line = (await rider.c.get('/api/road?from_lat=23.7&from_lng=90.4&to_lat=23.8&to_lng=90.4')).data.road;
  assert.equal(line.path, null); assert.ok(line.km > 11);
  maps.down = false;

  const id = r.data.ride.id;
  assert.equal((await rider.c.post(`/api/rides/${id}/bookings`, { seats: 1, pickup: 'Uttara', p_lat: 23.874, p_lng: 90.4006 })).status, 400);
  const b = await rider.c.post(`/api/rides/${id}/bookings`, { seats: 1, pickup: 'Badda', p_lat: mid[0], p_lng: mid[1] });
  assert.equal(b.status, 201); assert.equal(b.data.booking.pickup, 'Badda');
  assert.equal(sent.length, 1); assert.match(sent[0]![1].title, /wants a seat/);
  const one = `/api/bookings/${b.data.booking.id}`;
  assert.equal((await rider.c.get(one)).data.phone, '', 'no phone number before the yes');
  await driver.c.patch(one, { action: 'accept' });
  assert.equal((await rider.c.get(one)).data.phone, '01700000000');

  const look = ctx.client(); await look.post('/api/demo', { as: 'rider' });
  const demo = (await look.get('/api/rides')).data.rides;
  assert.ok(demo.length >= 3 && demo.every((x: { demo: boolean }) => x.demo), 'visitors see only demo rides');
  assert.ok((await rider.c.get('/api/rides')).data.rides.every((x: { demo: boolean }) => !x.demo), 'students see only real rides');
  assert.equal((await look.get(`/api/rides/${id}`)).status, 404);
  assert.equal((await look.get(one)).status, 403);
});

test('roads keep to the main way, but never use the elevated expressway', async () => {
  let name = 'Airport Road';
  const ask: Ask = async (url) => ({ ok: true, status: 200, json: async () => ({ routes: [{ distance: url.includes('bike') ? 7000 : 9000, geometry: road, legs: [{ steps: [{ name }] }] }] }) });
  const geo = makeGeo(await openLocal(), ask), uiu = { lat: 23.7975, lng: 90.4497 };
  assert.equal((await geo.road({ lat: 23.87, lng: 90.4 }, uiu)).km, 9);
  name = 'ঢাকা এলিভেটেড এক্সপ্রেসওয়ে';
  assert.equal((await geo.road({ lat: 23.85, lng: 90.4 }, uiu)).km, 7);
});
