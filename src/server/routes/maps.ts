import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import * as input from '../../lib/schemas.ts';
import { allow, approved, type Env, fail, query } from '../context.ts';

// The map services are free and shared, so one person can't use them without end.
const limited = createMiddleware<{ Variables: Env['Variables'] & { me: { id: number } } }>(async (c, next) => {
  if (!await allow(c.var.db, `map ${c.var.me.id}`, 120, 60)) throw fail(429, 'Too many map searches. Wait a little.');
  await next();
});
const answer = async <T>(work: Promise<T>) => {
  try { return await work; } catch { throw fail(503, 'The map search isn’t answering. Put the pin on the map instead.'); }
};

export const maps = new Hono<Env>()
  .get('/places', approved, query(input.placeSearch), limited, async (c) => c.json({ places: await answer(c.var.geo.search(c.req.valid('query').q)) }))
  .get('/places/at', approved, query(input.spot), limited, async (c) => c.json({ place: (await answer(c.var.geo.at(c.req.valid('query')))) ?? null }))
  .get('/road', approved, query(input.roadEnds), limited, async (c) => {
    const q = c.req.valid('query');
    const road = await c.var.geo.road({ lat: q.from_lat, lng: q.from_lng }, { lat: q.to_lat, lng: q.to_lng });
    return c.json({ road: { ...road, fare: Math.max(20, Math.round((10 + road.km * 5) / 5) * 5) } });
  });
