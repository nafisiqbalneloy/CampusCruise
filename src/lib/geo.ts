// Distances and roads. Used by the pages and by the server.
export type Point = { lat: number; lng: number };

const rad = (d: number) => (d * Math.PI) / 180;

export function metres(a: Point, b: Point) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

/** Google's encoded polyline, which is also what OSRM sends. */
export function decode(text: string): Point[] {
  const out: Point[] = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => { let b: number, shift = 0, n = 0; do { b = text.charCodeAt(i++) - 63; n |= (b & 31) << shift; shift += 5; } while (b >= 32); return n & 1 ? ~(n >> 1) : n >> 1; };
  while (i < text.length) { lat += next(); lng += next(); out.push({ lat: lat / 1e5, lng: lng / 1e5 }); }
  return out;
}

/** How far a point is from a road, and how far along the road (in pieces) the nearest spot is. */
export function nearRoad(p: Point, road: Point[]) {
  let best = { metres: Infinity, at: 0 };
  const kx = Math.cos(rad(p.lat));
  for (let i = 0; i < road.length - 1; i++) {
    const a = road[i] as Point, b = road[i + 1] as Point;
    const ax = (a.lng - p.lng) * kx, ay = a.lat - p.lat, dx = (b.lng - a.lng) * kx, dy = b.lat - a.lat;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const m = metres(p, { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });
    if (m < best.metres) best = { metres: m, at: i + t };
  }
  return best;
}


/** Metres left on a road, from one spot (as nearRoad gives it) to another. */
export function along(road: Point[], from: number, to = road.length - 1) {
  const spot = (at: number) => { const i = Math.min(Math.floor(at), road.length - 2), t = at - i, a = road[i] as Point, b = road[i + 1] as Point; return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }; };
  if (road.length < 2 || from >= to) return 0;
  const points = [spot(from), ...road.slice(Math.floor(from) + 1, Math.ceil(to)), spot(to)];
  return points.reduce((sum, p, i) => (i ? sum + metres(points[i - 1] as Point, p) : 0), 0);
}
