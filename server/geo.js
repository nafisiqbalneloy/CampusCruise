// Places, roads and distances, from OpenStreetMap. Answers are kept in the database, so the free services behind
// this (Nominatim, Photon, OSRM) are asked for each place or road only once.
import { metres } from '../public/geo-math.js';

const AGENT = 'CampusCruise/2.0 (+https://campuscruise-ten.vercel.app)';
const DHAKA = { w: 90.25, n: 23.95, e: 90.6, s: 23.6 };
export function makeGeo(db, ask = fetch) {
  const json = async (url) => {
    const res = await ask(url, { headers: { 'User-Agent': AGENT, Referer: 'https://campuscruise-ten.vercel.app/', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
    return res.json();
  };
  const cached = async (key, work) => {
    const row = await db.get('SELECT body FROM geo_cache WHERE key=?', key);
    if (row) return JSON.parse(row.body);
    const value = await work();
    await db.run('INSERT INTO geo_cache (key,body) VALUES (?,?) ON CONFLICT (key) DO NOTHING', key, JSON.stringify(value));
    return value;
  };
  const firstThatWorks = async (...tries) => {
    let last;
    for (const t of tries) { try { return await t(); } catch (e) { last = e; console.error('Map service:', e.message); } }
    throw last;
  };
  const inDhaka = (p) => p.lat > DHAKA.s && p.lat < DHAKA.n && p.lng > DHAKA.w && p.lng < DHAKA.e;
  const fromPhoton = (data) => data.features.map(({ properties: p, geometry: g }) => ({ name: p.name || p.street || p.district, area: [p.street, p.district, p.city].filter((x) => x && x !== p.name).slice(0, 2).join(', '), lat: g.coordinates[1], lng: g.coordinates[0] })).filter((p) => p.name);
  const fromNominatim = (p) => { const parts = p.display_name.split(', '); return { name: p.name || parts[0], area: parts.slice(1, 3).join(', '), lat: Number(p.lat), lng: Number(p.lon) }; };

  return {
    search: (q) => cached(`search ${q.toLowerCase()}`, () => firstThatWorks(
      async () => (await json(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=bd&bounded=1&viewbox=${DHAKA.w},${DHAKA.n},${DHAKA.e},${DHAKA.s}&q=${encodeURIComponent(q)}`)).map(fromNominatim),
      async () => fromPhoton(await json(`https://photon.komoot.io/api/?lang=en&limit=8&lat=23.79&lon=90.42&q=${encodeURIComponent(q)}`)).filter(inDhaka).slice(0, 6))),
    at: ({ lat, lng }) => cached(`at ${lat.toFixed(4)},${lng.toFixed(4)}`, () => firstThatWorks(
      async () => fromNominatim(await json(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${lat}&lon=${lng}`)),
      async () => fromPhoton(await json(`https://photon.komoot.io/reverse?lang=en&lat=${lat}&lon=${lng}`))[0])),
    /** Distance, rough time for a bike in Dhaka traffic (22 km/h), and the road. Without the road service, a straight line. */
    async road(from, to) {
      const key = `bike road ${[from, to].map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(' ')}`;
      const shape = (m, path) => { const km = Math.round(m / 100) / 10; return { km, mins: Math.max(1, Math.round((km / 22) * 60)), path }; };
      try {
        return await cached(key, async () => {
          // Bike roads first: they keep off the elevated expressway, where two-wheelers aren't allowed. Car roads if that service is down.
          const trip = `/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=polyline`;
          const d = await firstThatWorks(() => json(`https://routing.openstreetmap.de/routed-bike${trip}`), () => json(`https://router.project-osrm.org${trip}`));
          if (!d.routes?.[0]) throw new Error('no road found');
          return shape(d.routes[0].distance, d.routes[0].geometry);
        });
      } catch (e) {
        console.error('Road service:', e.message);
        return shape(metres(from, to) * 1.35, null);
      }
    },
  };
}
