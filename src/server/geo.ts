// Places, roads and distances, from OpenStreetMap. Answers are kept in the database, so the free services behind
// this (Nominatim, Photon, OSRM) are asked for each place or road only once.
import { eq } from 'drizzle-orm';
import { metres, type Point } from '../lib/geo.ts';
import type { Place } from '../lib/places.ts';
import type { Db } from './db/client.ts';
import { geoCache } from './db/schema.ts';

export type Ask = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
export type Road = { km: number; mins: number; path: string | null };

const SITE = 'https://campuscruise-ten.vercel.app';
const DHAKA = { w: 90.25, n: 23.95, e: 90.6, s: 23.6 };

type Nominatim = { name?: string; display_name: string; lat: string; lon: string };
type Photon = { features: { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } }[] };
type Osrm = { routes?: { distance: number; geometry: string; legs?: { steps: { name: string }[] }[] }[] };
const EXPRESSWAY = /এলিভেটেড|elevated|expressway/i; // two-wheelers aren't allowed up there

export type Geo = ReturnType<typeof makeGeo>;

export function makeGeo(db: Db, ask: Ask = fetch) {
  const json = async <T>(url: string): Promise<T> => {
    const res = await ask(url, { headers: { 'User-Agent': `CampusCruise/2.0 (+${SITE})`, Referer: `${SITE}/`, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
    return res.json() as Promise<T>;
  };
  const cached = async <T>(key: string, work: () => Promise<T>): Promise<T> => {
    const [row] = await db.select().from(geoCache).where(eq(geoCache.key, key));
    if (row) return JSON.parse(row.body) as T;
    const value = await work();
    if (value !== undefined) await db.insert(geoCache).values({ key, body: JSON.stringify(value) }).onConflictDoNothing();
    return value;
  };
  const firstThatWorks = async <T>(...tries: (() => Promise<T>)[]): Promise<T> => {
    let last: unknown;
    for (const t of tries) {
      try { return await t(); } catch (e) { last = e; console.error('Map service:', (e as Error).message); }
    }
    throw last;
  };
  const inDhaka = (p: Point) => p.lat > DHAKA.s && p.lat < DHAKA.n && p.lng > DHAKA.w && p.lng < DHAKA.e;
  const fromPhoton = (data: Photon): Place[] => data.features.flatMap(({ properties: p, geometry: g }) => {
    const name = p.name || p.street || p.district;
    return name ? [{ name, area: [p.street, p.district, p.city].filter((x) => x && x !== p.name).slice(0, 2).join(', '), lat: g.coordinates[1], lng: g.coordinates[0] }] : [];
  });
  const fromNominatim = (p: Nominatim): Place => {
    const parts = p.display_name.split(', ');
    return { name: p.name || parts[0] || '', area: parts.slice(1, 3).join(', '), lat: Number(p.lat), lng: Number(p.lon) };
  };

  return {
    search: (q: string) => cached(`search ${q.toLowerCase()}`, () => firstThatWorks(
      async () => (await json<Nominatim[]>(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=bd&bounded=1&viewbox=${DHAKA.w},${DHAKA.n},${DHAKA.e},${DHAKA.s}&q=${encodeURIComponent(q)}`)).map(fromNominatim),
      async () => fromPhoton(await json<Photon>(`https://photon.komoot.io/api/?lang=en&limit=8&lat=23.79&lon=90.42&q=${encodeURIComponent(q)}`)).filter(inDhaka).slice(0, 6))),
    at: ({ lat, lng }: Point) => cached<Place | undefined>(`at ${lat.toFixed(4)},${lng.toFixed(4)}`, () => firstThatWorks<Place | undefined>(
      async () => fromNominatim(await json<Nominatim>(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${lat}&lon=${lng}`)),
      async () => fromPhoton(await json<Photon>(`https://photon.komoot.io/reverse?lang=en&lat=${lat}&lon=${lng}`))[0])),
    /** Distance, rough time for a bike in Dhaka traffic (22 km/h), and the road. Without the road service, a straight line. */
    async road(from: Point, to: Point): Promise<Road> {
      const shape = (m: number, path: string | null): Road => { const km = Math.round(m / 100) / 10; return { km, mins: Math.max(1, Math.round((km / 22) * 60)), path }; };
      try {
        return await cached(`ride road ${[from, to].map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(' ')}`, async () => {
          // Motorbikes take the main roads, like cars, but not the elevated expressway. When the car's way uses it, the bicycle's way keeps off it.
          const route = async (host: string, more = '') => {
            const d = await json<Osrm>(`https://${host}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=polyline${more}`);
            if (!d.routes?.[0]) throw new Error('no road found');
            return d.routes[0];
          };
          const bicycle = () => route('routing.openstreetmap.de/routed-bike'), car = () => route('router.project-osrm.org', '&steps=true');
          const main = await firstThatWorks(car, () => route('routing.openstreetmap.de/routed-car', '&steps=true'), bicycle);
          const banned = main.legs?.some((leg) => leg.steps.some((step) => EXPRESSWAY.test(step.name)));
          const best = banned ? await bicycle().catch(() => main) : main;
          return shape(best.distance, best.geometry);
        });
      } catch (e) {
        console.error('Road service:', (e as Error).message);
        return shape(metres(from, to) * 1.35, null);
      }
    },
  };
}
