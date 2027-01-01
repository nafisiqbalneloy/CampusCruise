// CampusCruise front end: vanilla ES modules, hash routing, no inline scripts or styles (strict CSP).
import { PLACES } from '/places.js?v=9';
import { metres, decode, nearRoad, along } from '/geo-math.js?v=9';

const $ = (sel) => document.querySelector(sel);
const app = $('#app');
let me = null; // { user, vehicle, rating, routines }
let timers = [];

// ---------- small helpers ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

const ICONS = {
  find: 'M10.500 4a6.500 6.500 0 1 1 0 13a6.500 6.500 0 0 1 0-13ZM15.300 15.300L20 20',
  trips: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4ZM14 6.500v2M14 11v2M14 15.500v2',
  drive: 'M6.500 19a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5ZM18 19a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5ZM9 16.500h5.500c1 0 1.500-.6 1.300-1.600L14 6h-2.500M3.500 13c0-2 1.500-3 3.500-3h3c1.500 0 2 1 2 3',
  profile: 'M12 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8ZM4.500 20c.7-3.700 3.500-5.500 7.500-5.500s6.800 1.800 7.500 5.500',
  swap: 'M8 20V5M4 9l4-4l4 4M16 4v15M12 15l4 4l4-4',
  back: 'M19 12H5M11 6l-6 6l6 6',
  pin: 'M12 21c4.500-5 6.500-8.200 6.500-11a6.500 6.500 0 0 0-13 0c0 2.800 2 6 6.500 11ZM12 7.800a2.200 2.200 0 1 1 0 4.400a2.200 2.200 0 0 1 0-4.400Z',
  send: 'M5 12h13M12 5.500l6.500 6.500l-6.500 6.500',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  here: 'M12 5a7 7 0 1 1 0 14a7 7 0 0 1 0-14ZM12 2v3M12 19v3M2 12h3M19 12h3M12 10.500a1.500 1.500 0 1 1 0 3a1.500 1.500 0 0 1 0-3Z',
  map: 'M9 4L3.500 6.500V20L9 17.500l6 2.500l5.500-2.500V4L15 6.500ZM9 4v13.500M15 6.500V20',
  call: 'M6 3.500h3l1.700 4.500l-2.200 1.600a12 12 0 0 0 5.900 5.900l1.600-2.200l4.500 1.700v3c0 1.200-.9 2-2 2C10.500 19.500 4 13 4 5.500c0-1.100.8-2 2-2Z',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15ZM10 20.500h4',
  flag: 'M6 21V4h11l-2 4l2 4H6',
};
const SOLID = {
  seat: 'M12 3a4 4 0 1 1 0 8a4 4 0 0 1 0-8ZM4.500 21c0-5 2.700-8 7.500-8s7.500 3 7.500 8Z',
  star: 'M12 2.500l2.900 6.100l6.600.9l-4.800 4.600l1.200 6.600L12 17.500l-5.900 3.200l1.200-6.600L2.500 9.500l6.600-.9Z',
};
function icon(name, cls = 'i') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name] || SOLID[name]);
  svg.append(path);
  return svg;
}

const money = (n) => `৳${n}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const parse = (s) => new Date(s.replace(' ', 'T') + 'Z');
const toLocalInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const clock = (d) => d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
function day(d) {
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return { '-1': 'yesterday', 0: 'today', 1: 'tomorrow' }[days] || d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
const when = (s) => `${clock(parse(s))} ${day(parse(s))}`;

let toastTimer;
function toast(msg, isErr = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
}

async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('No connection. Check your internet and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && me) { me = null; location.hash = '#/login'; }
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}). Try again.`);
  return data;
}

// Runs an action from a button or form, blocks double taps, and shows the result.
const act = (fn, ok) => async (e) => {
  e?.preventDefault();
  const el = e?.currentTarget;
  const btn = el?.tagName === 'FORM' ? el.querySelector('[type=submit]') : el;
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try { await fn(e); if (ok) toast(ok); } catch (err) { toast(err.message, true); } finally { if (btn) btn.disabled = false; }
};
const every = (ms, fn) => timers.push(setInterval(fn, ms));
let maps = []; // functions that take a page's maps down
const clearTimers = () => { timers.forEach(clearInterval); timers = []; maps.forEach((off) => off()); maps = []; };
const reload = () => route(true);

// ---------- form parts ----------
const newId = () => 'f' + Math.random().toString(36).slice(2, 8);
function field(label, props = {}, tag = 'input') {
  const id = newId();
  const el = h(tag, { id, ...props });
  return { el, node: h('div', {}, h('label', { for: id }, label), el) };
}
function stepper(label, { value, min = 0, max = 5000, step = 1 }) {
  const id = newId();
  const el = h('input', { id, type: 'number', inputmode: 'numeric', min, max, value });
  const move = (by) => () => { el.value = Math.min(max, Math.max(min, (Number(el.value) || 0) + by)); };
  return { el, node: h('div', {}, h('label', { for: id }, label), h('div', { class: 'stepper' },
    h('button', { type: 'button', 'aria-label': `Less: ${label}`, onclick: move(-step) }, '−'), el,
    h('button', { type: 'button', 'aria-label': `More: ${label}`, onclick: move(step) }, '+'))) };
}
function sheet(title, ...kids) {
  const d = h('dialog', { 'aria-label': title, onclose: () => d.remove(), onclick: (e) => { if (e.target === d) d.close(); } },
    h('div', { class: 'in stack' }, h('div', { class: 'row between' }, h('h2', {}, title),
      h('button', { class: 'quiet', type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, icon('close'))), ...kids));
  document.body.append(d);
  d.showModal();
  return d;
}
// Asks before anything that can't be taken back.
function confirmSheet(title, text, yes, fn, ok) {
  const d = sheet(title, h('p', {}, text),
    h('button', { class: 'block', onclick: act(async () => { await fn(); d.close(); }, ok) }, yes),
    h('button', { class: 'plain block', onclick: () => d.close() }, 'Go back'));
}

// ---------- maps and places ----------
/** A box that turns into a map. ready() gets the drawing helpers from map.js. */
function mapBox(ready, { cls = '', still = true, label = 'Map' } = {}) {
  const el = h('div', { class: `map ${cls}`, role: 'region', 'aria-label': label });
  import('/map.js?v=9').then(({ fillMap }) => maps.push(fillMap(el, ready, { still }))).catch(() => el.replaceChildren(h('p', { class: 'soft' }, 'The map didn’t load. Check your internet.')));
  return el;
}
const spot = (r, k) => (r[`${k}_lat`] == null ? null : { lat: r[`${k}_lat`], lng: r[`${k}_lng`] });
const drive = (r) => (r.km == null ? '' : `${r.km} km, about ${r.mins} min`);
const whereAmI = (ms) => new Promise((res) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { timeout: ms, enableHighAccuracy: true }) : res(null)));
const nearest = (p) => PLACES.map((x) => ({ ...x, away: metres(p, x) })).sort((a, b) => a.away - b.away)[0];
/** The name of a spot. Still works when the map service is down. */
async function nameSpot(p) {
  const near = nearest(p);
  if (near.away < 120) return { ...near, ...p };
  try { const { place } = await api('GET', `/places/at?lat=${p.lat}&lng=${p.lng}`); if (place?.name) return { name: place.name.slice(0, 90), area: place.area, ...p }; } catch { /* named after the nearest place below */ }
  return { name: `Near ${near.name}`, area: '', ...p };
}

/** Full-screen "pick a place": usual places, map search, your location, or a pin on the map. Resolves to a place, or null. */
function pickPlace(title, start, road) {
  return new Promise((done) => {
    let chosen = null, off = null;
    const body = h('div', { class: 'pickbody' });
    const d = h('dialog', { class: 'picker', 'aria-label': title, onclose: () => { off?.(); d.remove(); done(chosen); } },
      h('div', { class: 'row between pickhead' }, h('h2', {}, title), h('button', { class: 'quiet', type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, icon('close'))), body);
    const choose = (p) => { chosen = { name: p.name, area: p.area || '', lat: p.lat, lng: p.lng }; d.close(); };
    const item = (p, pic = 'pin') => h('li', {}, h('button', { class: 'place', type: 'button', onclick: () => choose(p) }, icon(pic), h('span', {}, h('b', {}, p.name), h('small', {}, p.area))));

    function list() {
      off?.(); off = null;
      const q = h('input', { type: 'search', 'aria-label': 'Search for a place', placeholder: 'Area, road or building', autocomplete: 'off', maxlength: 80, oninput: () => { found = null; draw(); } });
      const out = h('ul', { class: 'places' }), note = h('p', { class: 'soft', role: 'status' });
      const go = h('button', { class: 'plain block', type: 'submit' });
      let found = null;
      const draw = () => {
        const text = q.value.trim(), low = text.toLowerCase();
        const usual = PLACES.filter((p) => !low || `${p.name} ${p.area}`.toLowerCase().includes(low));
        out.replaceChildren(...usual.map((p) => item(p)), ...(found || []).filter((p) => !usual.some((x) => x.name === p.name)).map((p) => item(p)));
        go.hidden = text.length < 2 || Boolean(found);
        go.textContent = `Search the map for “${text}”`;
        note.textContent = found && !out.children.length ? 'Nothing found. Try a nearby road, or choose the spot on the map.' : '';
      };
      body.replaceChildren(h('form', { class: 'stack', onsubmit: act(async () => {
        const text = q.value.trim();
        if (text.length < 2) return;
        found = (await api('GET', `/places?q=${encodeURIComponent(text)}`)).places; draw();
      }) }, q, h('div', { class: 'grid2' },
        h('button', { class: 'plain', type: 'button', onclick: act(async () => { const p = await whereAmI(10000); if (!p) throw new Error('We can’t see your location. Allow it for this site, or choose on the map.'); choose(await nameSpot(p)); }) }, icon('here'), 'My location'),
        h('button', { class: 'plain', type: 'button', onclick: () => pinMode() }, icon('map'), 'Use the map')), go), note, out);
      draw();
    }
    function pinMode() {
      let m;
      const el = h('div', { class: 'map', role: 'region', 'aria-label': 'Move the map to your spot' });
      body.replaceChildren(h('div', { class: 'pinmap' }, el, h('div', { class: 'aim', 'aria-hidden': 'true' })),
        h('p', { class: 'soft' }, 'Move the map until the pin is on your spot.'),
        h('div', { class: 'grid2' }, h('button', { class: 'plain', type: 'button', onclick: list }, 'Back to list'),
          h('button', { type: 'button', onclick: act(async () => { if (!m) return; const c = m.raw.getCenter(); choose(await nameSpot({ lat: c.lat, lng: c.lng })); }) }, 'Use this spot')));
      import('/map.js?v=9').then(({ fillMap }) => { off = fillMap(el, (t) => {
        m = t;
        if (road) { t.road(road.path, spot(road, 'o'), spot(road, 'd')); t.fit(); }
        if (start) t.raw.setView([start.lat, start.lng], 16, { animate: false });
      }); }).catch(() => toast('The map didn’t load. Check your internet.', true));
    }
    document.body.append(d); d.showModal(); road ? pinMode() : list();
  });
}
/** Looks like a field, opens the place picker. */
function placeField(label, value, placeholder, change) {
  const id = newId(), text = h('span', {});
  const btn = h('button', { id, type: 'button', class: 'placefield', onclick: async () => { const p = await pickPlace(label, self.value); if (p) self.set(p), change?.(p); } }, text);
  const self = { value: null, btn, set(p) { self.value = p; text.textContent = p ? p.name : placeholder; btn.classList.toggle('none', !p); btn.setAttribute('aria-label', `${label}: ${p ? p.name : placeholder}`); } };
  self.set(value);
  self.node = h('div', {}, h('label', { for: id }, label), btn);
  return self;
}

// ---------- notifications ----------
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.open) { const u = new URL(e.data.open); if (u.origin === location.origin) location.hash = u.hash; } });
}
async function pushOn(ask) {
  const { key } = await api('GET', '/push');
  if (!key) throw new Error('Notifications aren’t set up on this site yet.');
  if (ask && await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
  const reg = await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await api('POST', '/push', { sub });
}
async function pushOff() {
  const sub = canPush && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) { await api('POST', '/push/off', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
}
/** Asks once, where it helps. On the profile page it also says when they are on. */
function notifyCard(why, always) {
  const box = h('div');
  const draw = () => {
    const on = canPush && Notification.permission === 'granted';
    if (!canPush) { box.replaceChildren(always ? h('div', { class: 'panel' }, h('h3', {}, 'Notifications'), h('p', {}, 'On iPhone, add CampusCruise to your Home Screen first. Then open it from there and turn them on here.')) : ''); return; }
    if (on && !always) return box.replaceChildren();
    box.replaceChildren(h('div', { class: 'panel stack' }, h('h3', {}, on ? 'Notifications are on' : 'Notifications'), h('p', {}, why),
      on ? null : h('button', { class: 'plain', onclick: act(async () => { await pushOn(true); draw(); }, 'Notifications are on') }, icon('bell'), 'Turn on notifications')));
  };
  draw();
  return box;
}

// ---------- shared pieces ----------
const STATUS = {
  pending: ['wait', 'Waiting'], accepted: ['ok', 'Confirmed'], rejected: ['bad', 'Declined'], cancelled: ['off', 'Cancelled'],
  open: ['ok', 'Open'], started: ['ok', 'On the road'], done: ['off', 'Arrived'],
  approved: ['ok', 'Approved'], banned: ['bad', 'Banned'], resolved: ['off', 'Resolved'],
};
const status = (key, text) => h('span', { class: 'status ' + (STATUS[key]?.[0] || 'off') }, text || STATUS[key]?.[1] || key);
const rated = (r) => (r && r.n ? `${r.avg} ★ (${r.n})` : 'no ratings yet');
const pic = (src, alt = '') => h('img', { src, alt });
const back = (href, text) => h('a', { class: 'back', href }, icon('back'), text);
const empty = (text, ...action) => h('div', { class: 'empty' }, pic('/scooter.svg'), h('p', {}, text), ...action);
const page = (...kids) => h('div', { class: 'wrap page' }, ...kids);

// Red ticket = to campus, navy ticket = from campus.
const direction = (r) => (/uiu|united international/i.test(r.destination) ? '' : /uiu|united international/i.test(r.origin) ? ' out' : ' other');
function ticket(r, { link = true, fare = r.fare, unit = 'a seat', foot } = {}) {
  const d = parse(r.depart_at);
  return h(link ? 'a' : 'div', { class: 'ticket' + direction(r), href: link ? `#/ride/${r.id}` : null },
    h('div', {},
      r.demo ? h('span', { class: 'demotag' }, 'Demo ride') : null,
      r.match ? h('span', { class: 'match' }, `${Math.min(99, r.match)}% match with your classes`) : null,
      h('time', { datetime: d.toISOString() }, clock(d), h('span', {}, day(d))),
      h('ol', { class: 'stops', 'aria-label': 'From and to' }, h('li', {}, r.origin), h('li', {}, r.destination)),
      r.km == null ? null : h('p', { class: 'by' }, r.walk > 50 ? `${drive(r)}. Passes ${r.walk < 1000 ? `${r.walk} m` : `${(r.walk / 1000).toFixed(1)} km`} from you` : drive(r)),
      h('p', { class: 'by' }, foot || r.driver.id === me.user.id ? 'You’re driving' : `${r.driver.name}, ${rated(r.driver.rating)}`)),
    h('div', { class: 'stub' },
      h('div', {}, h('div', { class: 'fare' }, money(fare)), h('small', {}, unit)),
      h('div', {}, h('div', { class: 'seats' }, Array.from({ length: r.seats }, (_, i) => icon('seat', i < r.seats_left ? '' : 'gone'))),
        h('small', {}, r.seats_left ? `${plural(r.seats_left, 'seat')} left` : 'Full'))));
}

const STAGES = ['Requested', 'Confirmed', 'On the road', 'Arrived'];
function progress(booking, ride) {
  const at = booking.status === 'pending' ? 0 : ride.status === 'done' ? 3 : ride.status === 'started' ? 2 : 1;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scooter = pic(at === 2 && !calm ? '/scooter-riding.svg' : '/scooter.svg');
  scooter.style.left = `${12.5 + at * 25}%`;
  return h('div', { class: 'progress' }, scooter, h('div', { class: 'lane' }),
    h('ol', {}, STAGES.map((s, i) => h('li', { 'aria-current': i === at ? 'step' : null }, s))));
}

// ---------- frame ----------
const logOut = act(async () => { stopSharing(); await pushOff().catch(() => {}); await api('POST', '/logout'); me = null; location.hash = '#/login'; });
const initials = (name) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const TITLES = { '': 'Find a ride', ride: 'Ride', chat: 'Your trip', rate: 'Rate the ride', trips: 'My trips', drive: 'Drive', profile: 'Profile', admin: 'Admin', login: 'Log in', register: 'Create an account' };
function renderChrome() {
  const now = location.hash || '#/', admin = me?.user.role === 'admin';
  const items = !me || admin ? [] : [['#/', 'find', 'Find'], ['#/trips', 'trips', 'My trips'], ['#/drive', 'drive', 'Drive'], ['#/profile', 'profile', 'Profile']];
  const links = (withIcon) => items.map(([href, name, text]) => h('a', { href, 'aria-current': now === href ? 'page' : null }, withIcon ? icon(name) : null, text));
  const end = !me ? h('a', { class: 'end', href: now === '#/register' ? '#/login' : '#/register' }, now === '#/register' ? 'Log in' : 'Sign up')
    : admin ? h('button', { class: 'quiet end', onclick: logOut }, 'Log out')
    : h('a', { class: 'me end', href: '#/profile', 'aria-label': `Your profile, ${me.user.name}` }, initials(me.user.name));
  $('#topbar').replaceChildren(h('div', { class: 'wrap' }, h('a', { href: !me ? '#/login' : admin ? '#/admin' : '#/', 'aria-label': 'CampusCruise home' }, pic('/lockup.svg?v=9', 'CampusCruise')),
    h('nav', { 'aria-label': 'Main' }, links(false)), end));
  $('#tabbar').replaceChildren(...links(true));
  const title = TITLES[me ? now.split('/')[1] || '' : now === '#/register' ? 'register' : 'login'];
  document.title = title ? `${title} | CampusCruise` : 'CampusCruise';
}

async function loadMe() {
  try { me = await api('GET', '/me'); } catch { me = null; }
  if (me && canPush && Notification.permission === 'granted') pushOn(false).catch(() => {});
}
const approved = () => me && me.user.status === 'approved';
const isDriver = () => approved() && me.vehicle && me.vehicle.status === 'approved';
function waiting() {
  const no = me.user.status === 'rejected';
  return page(h('div', { class: 'empty' }, pic('/scooter.svg'),
    h('h1', {}, no ? 'We couldn’t verify you' : 'Almost ready to ride'),
    h('p', {}, no ? 'Your student ID didn’t check out. Contact the CampusCruise admin to fix it.' : 'An admin is checking your student ID. You can find and offer rides as soon as that’s done.'),
    h('button', { class: 'plain', onclick: act(async () => { await loadMe(); await reload(); if (!approved()) toast('Still waiting for an admin.'); }) }, 'Check again')));
}

// ---------- log in and sign up ----------
function authPage(reg) {
  const f = {
    name: field('Full name', { autocomplete: 'name', required: true }),
    email: field('UIU email', { type: 'email', placeholder: 'you@bscse.uiu.ac.bd', autocomplete: 'email', required: true }),
    sid: field('Student ID', { inputmode: 'numeric', required: true }),
    phone: field('Phone', { type: 'tel', autocomplete: 'tel', placeholder: '01…' }),
    pw: field(reg ? 'Password (8 characters or more)' : 'Password', { type: 'password', minlength: reg ? 8 : null, required: true, autocomplete: reg ? 'new-password' : 'current-password' }),
  };
  const submit = act(async () => {
    await api('POST', reg ? '/register' : '/login', reg
      ? { name: f.name.el.value, email: f.email.el.value, student_id: f.sid.el.value, phone: f.phone.el.value, password: f.pw.el.value }
      : { email: f.email.el.value, password: f.pw.el.value });
    await loadMe();
    location.hash = me.user.role === 'admin' ? '#/admin' : '#/';
  });
  const demo = h('div', { class: 'stack' });
  const look = (as, text) => h('button', { class: 'plain', type: 'button', onclick: act(async () => { await api('POST', '/demo', { as }); await loadMe(); location.hash = '#/'; }) }, text);
  if (!reg) api('GET', '/demo').then(({ on, temporary }) => { if (on) demo.append(h('p', { class: 'sub' }, temporary ? 'This is a preview. Try it with a made-up student; what you add is cleared from time to time.' : 'Just looking? Try it with a made-up student.'), h('div', { class: 'grid2' }, look('rider', 'Try as rider'), look('driver', 'Try as driver'))); }).catch(() => {});
  return h('div', { class: 'door' },
    h('div', { class: 'sign' }, h('p', {}, 'Share a bike to campus with verified UIU students.')),
    h('div', { class: 'road' }, pic('/scooter.svg')),
    h('div', { class: 'form' }, h('form', { class: 'stack', onsubmit: submit },
      h('h1', {}, reg ? 'Create your account' : 'Log in'),
      ...(reg ? [f.name, f.email, f.sid, f.phone, f.pw] : [f.email, f.pw]).map((x) => x.node),
      h('button', { class: 'block', type: 'submit' }, reg ? 'Create account' : 'Log in'),
      h('p', {}, reg ? 'Already have an account? ' : 'New here? ', h('a', { href: reg ? '#/login' : '#/register' }, reg ? 'Log in' : 'Create an account')), demo)));
}

// ---------- find a ride ----------
const search = { from: null, to: null, date: '', max_fare: '' }; // kept while you look at a ride and come back
async function findPage() {
  if (!approved()) return waiting();
  const from = placeField('From', search.from, 'Where are you?', (p) => { search.from = p; run(); });
  const to = placeField('To', search.to, 'Where are you going?', (p) => { search.to = p; run(); });
  let m, rides = [], drawn = 0, fits = [];
  const trip = h('p', { class: 'tripfacts', role: 'status' });
  const map = mapBox((t) => { m = t; drawMap(); }, { label: 'Map of rides' });
  async function drawMap() {
    const turnNow = ++drawn, both = search.from && search.to;
    trip.textContent = '';
    if (m) {
      m.clear();
      for (const r of rides) { const o = spot(r, 'o'), d = spot(r, 'd'); if (!o) continue; if (!both) m.road(r.path, o, d, true); m.tag(both ? search.from && nearestOn(r) : o, money(r.fare), () => { location.hash = `#/ride/${r.id}`; }); }
      if (search.from) m.pin(search.from, 'start', search.from.name);
      if (search.to) m.pin(search.to, 'end', search.to.name);
      m.fit();
    }
    if (!both) return;
    const { road } = await api('GET', '/road?' + new URLSearchParams(points())).catch(() => ({}));
    if (!road || turnNow !== drawn) return;
    trip.textContent = `${drive(road)} by bike. Fair fare: around ৳${road.fare}.`;
    if (m) { m.road(road.path, search.from, search.to); m.fit(); }
  }
  // Where a ride passes closest to you, so its tag sits where you'd get on.
  const nearestOn = (r) => { const line = r.path ? decode(r.path) : [spot(r, 'o')]; return line.reduce((a, b) => (metres(search.from, b) < metres(search.from, a) ? b : a)); };
  const points = () => ({ ...(search.from && { from_lat: search.from.lat, from_lng: search.from.lng }), ...(search.to && { to_lat: search.to.lat, to_lng: search.to.lng }) });
  const list = h('div', { class: 'tickets' }), rec = h('div'), title = h('h2', { class: 'sub' }, 'Rides leaving soon'), days = h('div', { class: 'chips', role: 'group', 'aria-label': 'Day' });
  const pick = h('input', { type: 'date', 'aria-label': 'Date', value: search.date, onchange: () => { search.date = pick.value; drawDays(); run(); } });
  const fare = h('select', { 'aria-label': 'Highest fare', onchange: () => { search.max_fare = fare.value; run(); } },
    [['', 'Any fare'], ...[30, 50, 70, 100].map((n) => [n, `Up to ৳${n}`])].map(([v, t]) => h('option', { value: v, selected: String(v) === String(search.max_fare) }, t)));
  const iso = (n) => toLocalInput(new Date(Date.now() + n * 864e5)).slice(0, 10);

  async function run() {
    try {
      ({ rides } = await api('GET', '/rides?' + new URLSearchParams({ from: search.from?.name || '', to: search.to?.name || '', date: search.date, max_fare: search.max_fare, ...points() })));
      drawMap();
      const filtered = Object.values(search).some(Boolean), more = filtered ? rides : rides.filter((r) => !fits.includes(r.id));
      rec.hidden = filtered;
      title.textContent = filtered ? `${plural(rides.length, 'ride')} found` : 'Rides leaving soon';
      title.hidden = rides.length && !more.length;
      list.className = rides.length ? 'tickets' : '';
      list.replaceChildren(...(rides.length ? more.map((r) => ticket(r)) : [filtered
        ? empty('No ride passes there yet. Try another day or a nearby place.', h('button', { class: 'plain', onclick: () => { Object.assign(search, { from: null, to: null, date: '', max_fare: '' }); reload(); } }, 'Show all rides'))
        : empty('No rides posted right now. Got a bike?', h('a', { class: 'btn', href: '#/drive' }, 'Offer a ride'))]));
    } catch (err) { toast(err.message, true); }
  }
  let other = search.date && ![iso(0), iso(1)].includes(search.date);
  function drawDays() {
    const chip = (text, on, fn) => h('button', { type: 'button', 'aria-pressed': String(!!on), onclick: fn }, text);
    const set = (v) => () => { other = false; search.date = v; pick.value = v; drawDays(); run(); };
    days.replaceChildren(chip('Any day', !search.date && !other, set('')), chip('Today', search.date === iso(0), set(iso(0))), chip('Tomorrow', search.date === iso(1), set(iso(1))),
      chip('Date', other, () => { other = true; drawDays(); pick.focus(); }));
    pick.hidden = !other;
  }
  drawDays();
  api('GET', '/rides/recommended').then(({ rides, hint }) => {
    fits = rides.map((r) => r.id);
    if (rides.length) run();
    if (rides.length) rec.replaceChildren(h('h2', { class: 'sub' }, 'Fits your classes'), h('div', { class: 'tickets' }, rides.map((r) => ticket(r))));
    else if (hint) rec.replaceChildren(h('p', { class: 'sub' }, 'Add your class times and we’ll pick out rides that fit. ', h('a', { href: '#/profile' }, 'Add class times')));
  }).catch(() => {});
  run();

  return h('div', {},
    h('section', { class: 'where' },
      h('div', { class: 'wrap' }, h('h1', {}, h('span', {}, 'Where to,'), ` ${me.user.name.split(' ')[0]}?`),
        h('form', { class: 'trip', onsubmit: act(run) },
          h('div', { class: 'fromto' }, from.node, to.node,
            h('button', { class: 'swap', type: 'button', 'aria-label': 'Swap from and to', onclick: () => { [search.from, search.to] = [search.to, search.from]; from.set(search.from); to.set(search.to); run(); } }, icon('swap'))),
          days, pick,
          h('div', { class: 'grid2' }, fare, h('button', { type: 'submit' }, 'Find rides')))),
      h('div', { class: 'road' }, pic('/scooter.svg'))),
    h('div', { class: 'wrap results' }, h('div', { class: 'mapside' }, map, trip), h('div', {}, rec, title, list, h('div', { class: 'sub' }))));
}

// ---------- one ride ----------
/** The ride's road with its start, end and pickups. live: also follow the bike. */
function rideMap(ride, pickups = [], onReady) {
  const o = spot(ride, 'o'), d = spot(ride, 'd');
  if (!o) return null; // posted by name only, before the map
  return mapBox((m) => {
    const draw = (extra = []) => {
      m.clear(); m.road(ride.path, o, d); m.pin(o, 'start', ride.origin); m.pin(d, 'end', ride.destination);
      for (const p of [...pickups, ...extra]) m.pin(p, 'pickup', p.name);
      m.fit();
    };
    draw(); onReady?.(m, draw);
  }, { label: `Map from ${ride.origin} to ${ride.destination}` });
}
const navigate = (p, text) => h('a', { class: 'btn plain', href: `https://www.google.com/maps/dir/?api=1&travelmode=two-wheeler&destination=${p.lat},${p.lng}`, target: '_blank', rel: 'noopener noreferrer' }, icon('map'), text);
const pickupOf = (b) => (b.p_lat == null ? null : { lat: b.p_lat, lng: b.p_lng, name: `${b.rider.name.split(' ')[0]}: ${b.pickup}` });

async function ridePage(id) {
  const { ride, booking, bookings } = await api('GET', `/rides/${id}`);
  if (ride.driver_id === me.user.id) {
    resumeSharing([ride]);
    const seen = JSON.stringify(bookings.map((b) => [b.status, b.pay_status, b.fare]));
    every(8000, async () => { // a new request came in
      const now = await api('GET', `/rides/${id}`).catch(() => null);
      if (now && JSON.stringify(now.bookings.map((b) => [b.status, b.pay_status, b.fare])) !== seen && !document.querySelector('dialog')) reload();
    });
    return page(back('#/drive', 'Your rides'),
      h('div', { class: 'cols' }, h('div', { class: 'stack' }, rideMap(ride, bookings.filter((b) => ['pending', 'accepted'].includes(b.status)).map(pickupOf).filter(Boolean)), ticket(ride, { link: false }), rideControls(ride), ['open', 'started'].includes(ride.status) && spot(ride, 'd') ? navigate(spot(ride, 'd'), `Directions to ${ride.destination}`) : null),
        h('div', { class: 'stack' }, ride.status === 'open' ? notifyCard('We’ll tell you when someone asks for a seat.') : null, h('h2', {}, 'Who wants to ride'), ...(bookings.length ? bookings.map(bookingRow) : [h('p', { class: 'soft' }, 'No requests yet. You’ll see them here.')]))));
  }
  const side = h('div', { class: 'panel stack' });
  // You start with the place you searched from, if the bike passes it; otherwise the ride's own start.
  const o = spot(ride, 'o'), line = ride.path ? decode(ride.path) : o ? [o, spot(ride, 'd')] : null;
  let pickup = !o ? null : search.from && nearRoad(search.from, line).metres <= 1500 ? search.from : { ...o, name: ride.origin }, redraw;
  const pickName = h('b', {}, pickup?.name);
  const asking = !(booking && ['pending', 'accepted'].includes(booking.status));
  const map = rideMap(ride, asking ? [] : [booking].map(pickupOf).filter(Boolean), (m, draw) => { redraw = draw; if (asking && pickup && metres(pickup, o) > 50) draw([pickup]); });
  if (booking && ['pending', 'accepted'].includes(booking.status)) {
    side.append(h('div', { class: 'row between' }, h('h2', {}, 'Your request'), status(booking.status)),
      h('a', { class: 'btn block', href: `#/chat/${booking.id}` }, booking.status === 'accepted' ? 'Open trip' : `Chat with ${ride.driver.name.split(' ')[0]}`));
  } else if (ride.status === 'open' && ride.seats_left > 0) {
    const seats = stepper('Seats', { value: 1, min: 1, max: Math.min(3, ride.seats_left) });
    side.append(h('h2', {}, 'Ask for a seat'), h('p', {}, `${ride.driver.name.split(' ')[0]} sees your request and says yes or no. You can talk about the fare in chat.`), pickup ? h('div', { class: 'row between pickrow' }, h('div', {}, h('span', { class: 'soft' }, 'Pick me up at'), pickName), h('button', { class: 'plain', type: 'button', onclick: async () => {
        const p = await pickPlace('Where should they pick you up?', pickup, ride);
        if (!p) return;
        if (nearRoad(p, line).metres > 3000) return toast('That’s too far from this route. Pick a spot closer to the line.', true);
        pickup = p; pickName.textContent = p.name; redraw?.([p]);
      } }, 'Change')) : null, seats.node,
      h('button', { class: 'block', onclick: act(async () => { const r = await api('POST', `/rides/${id}/bookings`, { seats: Number(seats.el.value), ...(pickup && { pickup: pickup.name, p_lat: pickup.lat, p_lng: pickup.lng }) }); location.hash = `#/chat/${r.booking.id}`; }, 'Request sent') }, 'Send request'));
  } else side.append(h('h2', {}, ride.status === 'open' ? 'This ride is full' : 'This ride is closed'), h('a', { class: 'btn plain block', href: '#/' }, 'Find another ride'));
  return page(back('#/', 'All rides'),
    h('div', { class: 'cols' }, h('div', { class: 'stack' }, map, ticket(ride, { link: false }),
      h('div', { class: 'panel stack' }, h('h3', {}, 'About this ride'),
        ride.note ? h('p', {}, ride.note) : null,
        ride.vehicle ? h('p', {}, `Look for a ${ride.vehicle.model}, plate ${ride.vehicle.plate}.`) : null,
        reportButton(ride.driver_id, ride.id, ride.driver.name))),
      side));
}

function bookingRow(b) {
  const change = (action, ok) => act(async () => { await api('PATCH', `/bookings/${b.id}`, { action }); await reload(); }, ok);
  const pay = b.pay_status === 'paid' ? `paid by ${b.pay_method}` : b.pay_method === 'cash' ? 'paying cash' : 'not paid yet';
  return h('div', { class: 'panel stack' },
    h('div', { class: 'row between' }, h('h3', {}, b.rider.name), status(b.status)),
    h('p', { class: 'soft' }, `${plural(b.seats, 'seat')}, ${money(b.fare)}, ${pay}. Rider: ${rated(b.rider.rating)}`),
    b.pickup ? h('p', {}, icon('pin'), ` Pick up at ${b.pickup}`) : null,
    h('div', { class: 'row wrapped' },
      b.status === 'pending' ? [h('button', { onclick: change('accept', `${b.rider.name.split(' ')[0]} is in`) }, 'Accept'), h('button', { class: 'plain', onclick: change('reject', 'Request declined') }, 'Decline')] : null,
      b.pay_method === 'cash' && b.pay_status === 'unpaid' && b.status === 'accepted' ? h('button', { onclick: change('cash_received', 'Marked as paid') }, 'I got the cash') : null,
      !['rejected', 'cancelled'].includes(b.status) ? h('a', { class: 'btn plain', href: `#/chat/${b.id}` }, 'Chat') : null,
      b.status === 'accepted' && b.p_lat != null && ['open', 'started'].includes(b.ride.status) ? navigate({ lat: b.p_lat, lng: b.p_lng }, 'Go to pickup') : null,
      b.ride.status === 'done' && b.status === 'accepted' ? h('a', { class: 'btn plain', href: `#/rate/${b.ride.id}/${b.rider_id}` }, 'Rate rider') : null));
}

function reportButton(againstId, rideId, name) {
  return h('button', { class: 'quiet', onclick: () => {
    const body = field('What happened?', { rows: 4, required: true }, 'textarea');
    const d = sheet(`Report ${name}`, h('p', {}, 'Only the admins see this.'),
      h('form', { class: 'stack', onsubmit: act(async () => { await api('POST', '/complaints', { against_id: againstId, ride_id: rideId, body: body.el.value }); d.close(); }, 'Report sent to the admins') },
        body.node, h('button', { class: 'block', type: 'submit' }, 'Send report')));
  } }, icon('flag'), 'Report a problem');
}

// ---------- my trips ----------
async function tripsPage() {
  if (!approved()) return waiting();
  const { bookings, rated: done } = await api('GET', '/my/bookings');
  if (!bookings.length) return page(h('h1', {}, 'My trips'), empty('You haven’t asked for a ride yet.', h('a', { class: 'btn', href: '#/' }, 'Find a ride')));
  const live = (b) => ['pending', 'accepted'].includes(b.status) && !['done', 'cancelled'].includes(b.ride.status);
  const row = (b) => {
    const r = b.ride, needsRating = r.status === 'done' && b.status === 'accepted' && !done.some((x) => x.ride_id === r.id && x.to_id === r.driver_id);
    const off = ['cancelled', 'rejected'].includes(b.status);
    return h('div', {}, ticket(r, { link: false, fare: b.fare, unit: b.pay_status === 'paid' ? 'paid' : 'to pay' }),
      h('div', { class: 'ticket-foot row wrapped between' }, status(off || r.status === 'open' ? b.status : r.status),
        h('div', { class: 'row wrapped' }, needsRating ? h('a', { class: 'btn', href: `#/rate/${r.id}/${r.driver_id}` }, 'Rate driver') : null,
          off ? null : h('a', { class: 'btn' + (live(b) ? '' : ' plain'), href: `#/chat/${b.id}` }, 'Open trip'))));
  };
  const now = bookings.filter(live), past = bookings.filter((b) => !live(b));
  return page(h('h1', { class: 'head' }, 'My trips'),
    now.length ? h('div', { class: 'tickets' }, now.map(row)) : h('p', { class: 'soft' }, 'Nothing coming up. ', h('a', { href: '#/' }, 'Find a ride')),
    past.length ? [h('h2', { class: 'sub' }, 'Earlier'), h('div', { class: 'tickets' }, past.map(row))] : null);
}

// ---------- a trip: progress, chat, fare, payment, safety ----------
async function chatPage(id) {
  const [first, { booking: bk, phone }] = await Promise.all([api('GET', `/bookings/${id}/messages`), api('GET', `/bookings/${id}`)]);
  const ride = bk.ride, isRider = bk.rider_id === me.user.id;
  const other = (isRider ? ride.driver : bk.rider).name, closed = ['rejected', 'cancelled'].includes(bk.status);

  const list = h('div', { class: 'msgs', 'aria-live': 'polite' }), card = h('div');
  let shown = '';
  const render = ({ messages, fare }) => {
    const now = JSON.stringify([messages, fare]);
    if (now === shown) return;
    shown = now;
    card.replaceChildren(ticket(ride, { link: false, fare, unit: bk.pay_status === 'paid' ? 'paid' : `for ${plural(bk.seats, 'seat')}`, foot: isRider ? undefined : `With ${other}` }));
    list.replaceChildren(...(messages.length ? messages.map((m) => {
      const mine = m.sender_id === me.user.id, bare = m.offer != null && m.body === `Proposed fare: ৳${m.offer}`;
      return h('div', { class: 'msg' + (mine ? ' me' : '') }, bare ? (mine ? 'You offered' : `${m.sender.split(' ')[0]} offered`) : m.body,
        m.offer == null ? null : h('div', { class: 'offer' }, money(m.offer), m.accepted ? status('accepted', 'Agreed') : mine || closed || bk.pay_status === 'paid' ? null
          : h('button', { onclick: act(async () => { await api('POST', `/messages/${m.id}/accept`); await refresh(); }, 'Fare agreed') }, 'Accept')));
    }) : [h('p', { class: 'soft' }, `Say hi to ${other.split(' ')[0]}. Agree on a pickup spot and the fare.`)]));
    requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
  };
  const refresh = async () => render(await api('GET', `/bookings/${id}/messages`));
  render(first);
  if (!isRider) resumeSharing([ride]);
  const stage = `${bk.status}|${ride.status}|${bk.pay_status}`;
  every(4000, () => refresh().catch(() => {}));
  every(8000, async () => { // the other side accepted, started or finished: redraw the page, unless you're typing
    const { booking: b } = await api('GET', `/bookings/${id}`).catch(() => ({}));
    if (b && `${b.status}|${b.ride.status}|${b.pay_status}` !== stage && !text.value && !document.querySelector('dialog')) reload();
  });

  const text = h('input', { 'aria-label': 'Message', placeholder: `Message ${other.split(' ')[0]}`, maxlength: 500, autocomplete: 'off' });
  const say = (body, offer = '') => api('POST', `/bookings/${id}/messages`, { body, offer }).then(refresh);
  const offerSheet = () => {
    const fare = stepper('Total fare (৳)', { value: bk.fare, max: 15000, step: 5 });
    const d = sheet('Offer a fare', h('p', {}, `The fare changes only if ${other.split(' ')[0]} accepts.`), fare.node,
      h('button', { class: 'block', onclick: act(async () => { await say('', fare.el.value); d.close(); }, 'Offer sent') }, 'Send offer'));
  };
  const cancel = (title, button) => h('button', { class: 'quiet', onclick: () => confirmSheet(title, `${other.split(' ')[0]} will see that you cancelled.`, button,
    async () => { await api('PATCH', `/bookings/${id}`, { action: 'cancel' }); location.hash = '#/trips'; }, 'Cancelled') }, button);

  return page(back(isRider ? '#/trips' : `#/ride/${ride.id}`, isRider ? 'My trips' : 'This ride'),
    h('div', { class: 'cols tripcols' },
      h('div', { class: 'stack' },
        closed ? h('div', { class: 'panel' }, h('h2', {}, bk.status === 'rejected' ? `${ride.driver.name.split(' ')[0]} couldn’t take you` : 'This trip was cancelled'), isRider ? h('p', {}, h('a', { href: '#/' }, 'Find another ride')) : null)
          : [progress(bk, ride), liveMap(bk, isRider)],
        card),
      h('div', { class: 'panel stack' }, h('div', { class: 'row between' }, h('h2', {}, `Chat with ${other.split(' ')[0]}`), phone ? h('a', { class: 'btn plain', href: `tel:${phone}` }, icon('call'), 'Call') : null), list,
        closed ? h('p', { class: 'soft' }, 'This chat is closed.') : [
          h('form', { class: 'compose', onsubmit: act(async () => { const v = text.value.trim(); if (!v) return; await say(v); text.value = ''; }) }, text, h('button', { type: 'submit', 'aria-label': 'Send' }, icon('send'))),
          bk.pay_status === 'paid' ? null : h('button', { class: 'plain block', onclick: offerSheet }, 'Offer a different fare')]),
      h('div', { class: 'stack' },
        bk.status === 'accepted' ? [isRider ? paymentCard(bk) : rideControls(ride), ride.status === 'done' ? null : sosCard(ride)] : null,
        closed || ride.status === 'done' ? null : notifyCard(`We’ll tell you when ${other.split(' ')[0]} replies or the ride starts.`),
        isRider && bk.status === 'pending' ? cancel('Cancel your request?', 'Cancel request') : null,
        isRider && bk.status === 'accepted' && ride.status === 'open' ? cancel('Cancel your seat?', 'Cancel my seat') : null)));
}

function paymentCard(bk) {
  if (bk.pay_status === 'paid') return h('div', { class: 'panel' }, h('h3', {}, 'Paid'), h('p', {}, `By ${{ bkash: 'bKash', nagad: 'Nagad', cash: 'cash' }[bk.pay_method]}${bk.txn_id ? `, transaction ${bk.txn_id}` : ''}.`));
  if (bk.pay_method === 'cash') return h('div', { class: 'panel' }, h('h3', {}, 'Paying cash'), h('p', {}, `Give the driver ${money(bk.fare)}. They’ll mark it as paid.`));
  const pay = (m) => act(async () => { await api('POST', `/bookings/${bk.id}/pay`, { method: m }); await reload(); }, m === 'cash' ? 'You’re paying cash' : 'Payment recorded');
  return h('div', { class: 'panel stack' }, h('h3', {}, 'How will you pay?'),
    h('div', { class: 'row wrapped' }, h('button', { class: 'plain', onclick: pay('bkash') }, 'bKash'), h('button', { class: 'plain', onclick: pay('nagad') }, 'Nagad'), h('button', { class: 'plain', onclick: pay('cash') }, 'Cash')),
    h('p', { class: 'soft' }, 'bKash and Nagad are a demo here. No real money moves.'));
}

const mapLink = (lat, lng, text) => h('a', { class: 'btn plain', href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`, target: '_blank', rel: 'noopener noreferrer' }, icon('pin'), text);
/** The trip on the map. Once the ride starts, the bike moves along it and we say how long it needs. */
function liveMap(bk, isRider) {
  const ride = bk.ride, o = spot(ride, 'o'), d = spot(ride, 'd'), pick = pickupOf(bk);
  const say = h('p', { class: 'tripfacts', role: 'status' }), line = ride.path ? decode(ride.path) : o ? [o, d] : null;
  let m, bike, loc;
  const box = o && rideMap(ride, [pick].filter(Boolean), (map) => { m = map; place(); });
  const place = () => {
    if (!m || !loc) return;
    if (bike) bike.setLatLng([loc.lat, loc.lng]);
    else { bike = m.pin(loc, 'bike', isRider ? 'The bike' : 'You'); m.fit(); }
    if (!m.raw.getBounds().contains([loc.lat, loc.lng])) m.raw.panTo([loc.lat, loc.lng]);
  };
  const minutes = (away) => { const n = Math.round(away / 1000 / 22 * 60); return n < 1 ? 'less than a minute' : plural(n, 'minute'); };
  const talk = (s) => {
    if (s === 'done') return 'You’ve arrived.';
    if (s !== 'started') return `${drive(ride)}${o ? '. ' : ''}${bk.status === 'accepted' ? 'You can follow the bike here once the ride starts.' : ''}`;
    if (!loc) return isRider ? 'The ride has started. Waiting for the bike’s location.' : 'The ride has started. Share your location so your rider can see you.';
    const old = Math.round((Date.now() - parse(loc.updated_at)) / 60000);
    if (old >= 2) return `The bike was last seen here ${plural(old, 'minute')} ago.`;
    if (!line) return `Seen at ${when(loc.updated_at)}.`;
    const at = nearRoad(loc, line), stop = pick && nearRoad(pick, line);
    if (stop && at.at < stop.at && metres(loc, pick) > 80) return `The bike reaches your pickup in ${minutes(at.metres + along(line, at.at, stop.at) + stop.metres)}.`.replace('your', isRider ? 'your' : 'the');
    return `${minutes(at.metres + along(line, at.at))} to ${ride.destination}.`.replace(/^l/, 'L');
  };
  const poll = async () => {
    const r = await api('GET', `/rides/${ride.id}/location`);
    loc = r.location || loc; if (r.status === 'done') loc = null;
    say.textContent = talk(r.status); place();
  };
  say.textContent = talk(ride.status);
  if (bk.status === 'accepted' && ['open', 'started'].includes(ride.status)) { poll().catch(() => {}); every(5000, () => poll().catch(() => {})); }
  const link = () => (loc ? mapLink(loc.lat, loc.lng, 'Open map') : null);
  return h('div', { class: 'mapside' }, box, say, !isRider && pick && bk.status === 'accepted' && ride.status !== 'done' ? navigate(pick, 'Go to pickup') : !box ? link() : null);
}

function sosCard(ride) {
  return h('div', { class: 'panel sos stack' }, h('h3', {}, 'Feeling unsafe?'), h('p', {}, 'In danger right now? Call 999 first. This sends the admins your name and location.'),
    h('button', { class: 'block danger', onclick: () => confirmSheet('Send an SOS?', 'The CampusCruise admins get your name, this ride and your location.', 'Send SOS now', async () => {
      const pos = await whereAmI(4000);
      await api('POST', '/sos', { ride_id: ride.id, lat: pos?.lat, lng: pos?.lng, message: 'SOS from ride' });
    }, 'SOS sent. In danger? Call 999.') }, 'Send SOS'));
}

// ---------- rating ----------
async function ratePage(rideId, toId) {
  let val = 0;
  const row = h('div', { class: 'stars', role: 'group', 'aria-label': 'Stars' });
  const draw = () => row.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: n <= val ? 'on' : '', 'aria-label': plural(n, 'star'), 'aria-pressed': String(n === val), onclick: () => { val = n; draw(); } }, icon('star', ''))));
  draw();
  const comment = field('Anything to add? (optional)', { rows: 3 }, 'textarea');
  const mine = (await api('GET', `/rides/${rideId}`)).ride.driver_id === me.user.id;
  return page(back(mine ? `#/ride/${rideId}` : '#/trips', 'Back'),
    h('form', { class: 'panel stack', onsubmit: act(async () => {
      if (!val) throw new Error('Tap a star first.');
      await api('POST', `/rides/${rideId}/ratings`, { to_id: Number(toId), stars: val, comment: comment.el.value });
      location.hash = mine ? `#/ride/${rideId}` : '#/trips'; toast('Thanks for rating');
    }) }, h('h1', {}, 'How was the ride?'), row, comment.node, h('button', { class: 'block', type: 'submit' }, 'Send rating')));
}

// ---------- driving ----------
let sharing = null; // { rideId, watch }, kept while you move between pages
function stopSharing() { if (sharing) { navigator.geolocation.clearWatch(sharing.watch); sharing.lock?.release().catch(() => {}); } sharing = null; }
// Phones stop sending location when the screen turns off, so it stays on during a ride.
async function keepAwake() { const now = sharing; try { const lock = await navigator.wakeLock?.request('screen'); if (now && now === sharing) now.lock = lock; else lock?.release(); } catch { /* not allowed on this device */ } }
document.addEventListener('visibilitychange', () => { if (sharing && document.visibilityState === 'visible') keepAwake(); });
// After a refresh, carries on sharing for a ride that is under way.
async function resumeSharing(rides) {
  const r = rides.find((x) => x.status === 'started' && x.driver_id === me.user.id);
  if (!r || sharing || sessionStorage.getItem('quiet') === String(r.id)) return;
  const p = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
  if (p?.state === 'granted' && !sharing) { startSharing(r.id); reload(); }
}
function startSharing(rideId) {
  if (!navigator.geolocation) throw new Error('This device can’t share its location.');
  stopSharing();
  let last = 0;
  sharing = { rideId, watch: navigator.geolocation.watchPosition((p) => {
    if (Date.now() - last < 4000) return;
    last = Date.now();
    api('POST', `/rides/${rideId}/location`, { lat: p.coords.latitude, lng: p.coords.longitude }).catch(() => {});
  }, () => { stopSharing(); toast('Allow location for this site, then try again.', true); reload(); }, { enableHighAccuracy: true }) };
  keepAwake();
}

function rideControls(r) {
  const set = (action) => async () => { await api('PATCH', `/rides/${r.id}`, { action }); if (action === 'finish') stopSharing(); if (action === 'start') try { startSharing(r.id); } catch { /* no GPS: the ride still runs */ } await reload(); };
  const onAir = sharing?.rideId === r.id;
  if (r.status === 'open') return h('div', { class: 'row wrapped' }, h('button', { onclick: act(set('start'), 'Ride started. Your rider can see you on the map.') }, 'Start ride'),
    h('button', { class: 'quiet', onclick: () => confirmSheet('Cancel this ride?', 'Everyone who asked for a seat will see it’s cancelled.', 'Cancel ride', set('cancel'), 'Ride cancelled') }, 'Cancel ride'));
  if (r.status === 'started') return h('div', { class: 'row wrapped' }, h('button', { onclick: act(set('finish'), 'Ride finished') }, 'We’ve arrived'),
    h('button', { class: 'plain', onclick: act(async () => { if (onAir) { stopSharing(); sessionStorage.setItem('quiet', r.id); } else { sessionStorage.removeItem('quiet'); startSharing(r.id); } await reload(); }, onAir ? 'Location is off' : 'Sharing your location. Keep this app open.') }, icon('pin'), onAir ? 'Stop sharing location' : 'Share my location'));
  return null;
}

function offerRide() {
  const facts = h('p', { class: 'tripfacts', role: 'status' }, 'Pick both places to see the road and a fair fare.');
  let m, road, touched = false;
  const look = async () => {
    const a = from.value, b = to.value;
    if (!a || !b) return;
    facts.textContent = 'Finding the road…';
    try {
      ({ road } = await api('GET', `/road?from_lat=${a.lat}&from_lng=${a.lng}&to_lat=${b.lat}&to_lng=${b.lng}`));
      if (a !== from.value || b !== to.value) return;
      facts.textContent = `${drive(road)}. Fair fare: around ৳${road.fare}.`;
      if (!touched) fare.el.value = road.fare;
      paint();
    } catch (e) { facts.textContent = e.message; }
  };
  const paint = () => { if (m && road) { m.clear(); m.road(road.path, from.value, to.value); m.pin(from.value, 'start', from.value.name); m.pin(to.value, 'end', to.value.name); m.fit(24); } };
  const from = placeField('From', null, 'Choose a place', look), to = placeField('To', PLACES[0], 'Choose a place', look);
  const time = field('Leaving at', { type: 'datetime-local', required: true, min: toLocalInput(new Date()), value: toLocalInput(new Date(Math.ceil((Date.now() + 36e5) / 9e5) * 9e5)) });
  const seats = stepper('Seats', { value: 1, min: 1, max: 3 }), fare = stepper('Fare per seat (৳)', { value: 50, step: 5 });
  fare.node.addEventListener('click', () => { touched = true; }); fare.el.addEventListener('input', () => { touched = true; });
  const note = field('Note for riders (optional)', { placeholder: 'Main gate, spare helmet', maxlength: 200 });
  const d = sheet('Offer a ride', h('form', { class: 'stack', onsubmit: act(async () => {
    if (!from.value) throw new Error('Choose where you’re leaving from.');
    await api('POST', '/rides', { origin: from.value.name, destination: to.value.name, o_lat: from.value.lat, o_lng: from.value.lng, d_lat: to.value.lat, d_lng: to.value.lng, depart_at: new Date(time.el.value).toISOString(), seats: Number(seats.el.value), fare: Number(fare.el.value), note: note.el.value });
    d.close(); await reload();
  }, 'Ride posted') }, from.node, to.node, mapBox((t) => { m = t; paint(); }, { cls: 'small', label: 'The road' }), facts, time.node, h('div', { class: 'grid2' }, seats.node, fare.node), note.node, h('button', { class: 'block', type: 'submit' }, 'Post ride')));
}

async function drivePage() {
  if (!approved()) return waiting();
  if (!isDriver()) return driverApply();
  const { rides } = await api('GET', '/my/rides');
  resumeSharing(rides);
  const row = (r) => {
    const n = r.bookings.filter((b) => b.status === 'pending').length;
    return h('div', {}, ticket(r, { foot: r.status === 'open' ? (n ? `${plural(n, 'new request')}` : 'No new requests') : STATUS[r.status][1] }),
      ['open', 'started'].includes(r.status) ? h('div', { class: 'ticket-foot stack' }, n ? h('a', { class: 'btn block', href: `#/ride/${r.id}` }, `See ${plural(n, 'request')}`) : null, rideControls(r)) : null);
  };
  const live = rides.filter((r) => ['open', 'started'].includes(r.status)).sort((a, b) => (a.depart_at < b.depart_at ? -1 : 1)), past = rides.filter((r) => !live.includes(r));
  return page(h('div', { class: 'head' }, h('h1', {}, 'Your rides'), h('button', { onclick: offerRide }, icon('plus'), 'Offer a ride')),
    live.length ? h('div', { class: 'tickets' }, live.map(row)) : empty('Going to campus? Take someone along and split the cost.'),
    past.length ? [h('h2', { class: 'sub' }, 'Earlier'), h('div', { class: 'tickets' }, past.map(row))] : null);
}

function driverApply() {
  const v = me.vehicle;
  const model = field('Bike', { placeholder: 'Yamaha R15', required: true, value: v?.model }), plate = field('Number plate', { required: true, value: v?.plate, placeholder: 'DHAKA-METRO-LA-0000' }), lic = field('Driving licence number', { required: true, value: v?.license_no });
  return page(h('div', { class: 'cols' },
    h('div', { class: 'stack' }, h('h1', {}, 'Got a bike? Take someone along.'), h('p', {}, 'Tell us about your bike and licence. An admin checks them, then you can post rides and set your own fare.'),
      v ? h('div', { class: 'note' }, v.status === 'pending' ? 'We have your details. An admin is checking them now.' : 'Your details didn’t check out. Fix them and send again.') : null),
    h('form', { class: 'panel stack', onsubmit: act(async () => { await api('POST', '/driver/apply', { model: model.el.value, plate: plate.el.value, license_no: lic.el.value }); await loadMe(); await reload(); }, 'Sent to the admins') },
      model.node, plate.node, lic.node, h('button', { class: 'block', type: 'submit' }, v ? 'Send again' : 'Send to the admins'))));
}

// ---------- profile ----------
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function profilePage() {
  const u = me.user;
  const name = field('Name', { value: u.name, required: true, autocomplete: 'name' }), phone = field('Phone', { value: u.phone, type: 'tel', autocomplete: 'tel' });
  const rows = h('div', { class: 'stack' });
  const addRow = (r = { weekday: new Date().getDay(), time: '09:00', place: 'UIU' }) => {
    const weekday = h('select', { 'aria-label': 'Day' }, DAYS.map((d, i) => h('option', { value: i, selected: i === r.weekday }, d)));
    const time = h('input', { type: 'time', 'aria-label': 'Time', value: r.time }), place = h('input', { list: 'places', 'aria-label': 'Place', placeholder: 'Place', value: r.place });
    const row = h('div', { class: 'slot' }, weekday, time, place, h('button', { class: 'plain', type: 'button', 'aria-label': 'Remove', onclick: () => row.remove() }, icon('close')));
    row.read = () => ({ weekday: Number(weekday.value), time: time.value, place: place.value });
    rows.append(row);
  };
  me.routines.forEach((r) => addRow(r));
  const stamp = { approved: ['', 'Verified'], pending: [' wait', 'Waiting'], rejected: [' bad', 'Not verified'] }[u.status] || [' bad', u.status];
  return page(h('div', { class: 'cols' },
    h('div', { class: 'stack' },
      h('div', { class: 'idcard' }, h('div', { class: 'top' }, pic('/wordmark.svg', '')),
        h('div', { class: 'body' }, h('div', { class: 'initials', 'aria-hidden': 'true' }, initials(u.name)),
          h('div', {}, h('h1', {}, u.name), h('p', {}, `ID ${u.student_id}`), h('p', { class: 'soft' }, me.rating?.n ? `Rated ${rated(me.rating)}` : 'No ratings yet'), isDriver() ? h('p', { class: 'soft' }, `Drives a ${me.vehicle.model}`) : null)),
        h('span', { class: 'stamp' + stamp[0] }, stamp[1])),
      h('form', { class: 'panel stack', onsubmit: act(async () => { await api('PUT', '/me', { name: name.el.value, phone: phone.el.value }); await loadMe(); await reload(); }, 'Saved') },
        h('h2', {}, 'Your details'), name.node, phone.node, h('p', { class: 'soft' }, u.email), h('button', { class: 'block', type: 'submit' }, 'Save details'))),
    h('div', { class: 'stack' },
      approved() ? h('div', { class: 'panel stack' }, h('h2', {}, 'Class times'), h('p', {}, 'Add when and where you travel. We’ll pick out rides that fit.'), rows,
        h('div', { class: 'row wrapped' }, h('button', { class: 'plain', type: 'button', onclick: () => addRow() }, icon('plus'), 'Add a class'),
          h('button', { type: 'button', onclick: act(async () => { await api('PUT', '/routines', { routines: [...rows.children].map((r) => r.read()).filter((r) => r.place.trim()) }); await loadMe(); }, 'Class times saved') }, 'Save class times'))) : null,
      notifyCard('New requests, replies, and when your ride starts.', true),
      approved() && !isDriver() ? h('a', { class: 'btn plain block', href: '#/drive' }, 'Become a driver') : null,
      h('button', { class: 'quiet', onclick: logOut }, 'Log out'))));
}

// ---------- admin ----------
let adminTab = 'users';
async function adminPage() {
  if (me.user.role !== 'admin') return page(empty('This page is for admins.'));
  const body = h('div', { class: 'tickets' }), counts = h('div', { class: 'counts', role: 'group', 'aria-label': 'What to check' }), total = h('p', { class: 'soft' });
  const set = (path, s) => async () => { await api('PATCH', path, { status: s }); await draw(); };
  const card = (title, st, text, ...actions) => h('div', { class: 'panel stack' }, h('div', { class: 'row between' }, h('h3', {}, title), st), h('p', { class: 'soft' }, text), h('div', { class: 'row wrapped' }, ...actions));
  const views = {
    async users() {
      const { users } = await api('GET', '/admin/users'), rank = { pending: 0, approved: 1, rejected: 2, banned: 3 };
      return users.sort((a, b) => rank[a.status] - rank[b.status]).map((u) => card(u.name, status(u.status), `ID ${u.student_id}, ${u.email}${u.phone ? `, ${u.phone}` : ''}`,
        u.status !== 'approved' ? h('button', { onclick: act(set(`/admin/users/${u.id}`, 'approved'), `${u.name} approved`) }, u.status === 'banned' ? 'Lift ban' : 'Approve') : null,
        u.status === 'pending' ? h('button', { class: 'plain', onclick: act(set(`/admin/users/${u.id}`, 'rejected'), 'Rejected') }, 'Reject') : null,
        u.status === 'approved' ? h('button', { class: 'plain', onclick: () => confirmSheet(`Ban ${u.name}?`, 'They’re logged out straight away and can’t use CampusCruise until you lift the ban.', 'Ban student', set(`/admin/users/${u.id}`, 'banned'), `${u.name} banned`) }, 'Ban') : null));
    },
    async drivers() {
      const { drivers } = await api('GET', '/admin/drivers');
      return drivers.sort((a, b) => (b.status === 'pending') - (a.status === 'pending')).map((d) => card(d.name, status(d.status), `${d.model}, plate ${d.plate}, licence ${d.license_no}`,
        d.status !== 'approved' ? h('button', { onclick: act(set(`/admin/drivers/${d.user_id}`, 'approved'), `${d.name} can drive`) }, 'Approve') : null,
        d.status !== 'rejected' ? h('button', { class: 'plain', onclick: act(set(`/admin/drivers/${d.user_id}`, 'rejected'), 'Rejected') }, d.status === 'approved' ? 'Remove as driver' : 'Reject') : null));
    },
    async complaints() {
      const { complaints } = await api('GET', '/admin/complaints');
      return complaints.map((c) => card(`${c.from_name} reported ${c.against_name}`, status(c.status === 'open' ? 'pending' : 'resolved', c.status === 'open' ? 'New' : 'Resolved'), c.body,
        c.status === 'open' ? h('button', { onclick: act(async () => { await api('PATCH', `/admin/complaints/${c.id}`); await draw(); }, 'Resolved') }, 'Mark resolved') : null));
    },
    async sos() {
      const { sos } = await api('GET', '/admin/sos');
      return sos.map((s) => card(s.name, status(s.resolved ? 'resolved' : 'banned', s.resolved ? 'Handled' : 'Needs help'), `Sent at ${when(s.created_at)}. ${s.phone ? '' : 'No phone number.'}`,
        s.phone ? h('a', { class: 'btn', href: `tel:${s.phone}` }, `Call ${s.phone}`) : null,
        s.lat != null ? mapLink(s.lat, s.lng, 'Open map') : null,
        !s.resolved ? h('button', { class: 'plain', onclick: act(async () => { await api('PATCH', `/admin/sos/${s.id}`); await draw(); }, 'Marked as handled') }, 'Mark handled') : null));
    },
  };
  const none = { users: 'No students have signed up yet.', drivers: 'No one has applied to drive yet.', complaints: 'No reports.', sos: 'No SOS alerts.' };
  async function draw() {
    const [stats, rows] = await Promise.all([api('GET', '/admin/stats'), views[adminTab]()]);
    const tab = (key, n, text) => h('button', { class: n ? 'hot' : '', 'aria-pressed': String(adminTab === key), onclick: act(async () => { adminTab = key; await draw(); }) }, h('b', {}, n), text);
    counts.replaceChildren(tab('sos', stats.open_sos, 'SOS to answer'), tab('users', stats.pending_users, 'students to check'), tab('drivers', stats.pending_drivers, 'drivers to check'), tab('complaints', stats.open_complaints, 'open reports'));
    total.textContent = `${plural(stats.users, 'student')}, ${plural(stats.rides, 'ride')}, ${stats.completed} finished`;
    body.className = rows.length ? 'tickets' : '';
    body.replaceChildren(...(rows.length ? rows : [empty(none[adminTab])]));
  }
  await draw();
  every(15000, () => { if (!document.querySelector('dialog')) draw().catch(() => {}); });
  return page(h('div', { class: 'head' }, h('h1', {}, 'To check'), total), counts, body);
}

// ---------- router ----------
let turn = 0;
async function route(stay) {
  const mine = ++turn;
  clearTimers();
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const hash = location.hash.replace(/^#/, '') || '/';
  const [, a, b, c] = hash.split('/');
  if (!me) await loadMe();
  renderChrome();
  if (!me) { app.replaceChildren(authPage(hash === '/register')); return; }
  if (hash === '/login' || hash === '/register') { location.hash = me.user.role === 'admin' ? '#/admin' : '#/'; return; }
  let view;
  try {
    if (a === 'admin') view = await adminPage();
    else if (me.user.role === 'admin') { location.hash = '#/admin'; return; }
    else if (a === '') view = await findPage();
    else if (a === 'ride') view = await ridePage(b);
    else if (a === 'chat') view = await chatPage(b);
    else if (a === 'rate') view = await ratePage(b, c);
    else if (a === 'trips') view = await tripsPage();
    else if (a === 'drive') view = await drivePage();
    else if (a === 'profile') view = profilePage();
    else view = page(empty('There’s no page here.', h('a', { class: 'btn', href: '#/' }, 'Find a ride')));
  } catch (err) {
    view = page(empty(err.message, h('a', { class: 'btn', href: '#/' }, 'Find a ride')));
  }
  if (mine !== turn) return; // you moved on while this page was loading
  app.replaceChildren(view);
  if (stay !== true) window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => route());
route();
