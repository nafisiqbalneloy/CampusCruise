// Preview mode only (online, no DATABASE_URL yet). Vercel may run several copies of the server, each with its own
// database in memory, so the copies share their data through Vercel's runtime cache. The cache can be emptied at any
// time, which is why sign-up stays closed until a real database is connected.
import { getCache } from '@vercel/functions';

const KEY = 'campuscruise-preview-1';
const TABLES = ['users', 'vehicles', 'routines', 'rides', 'bookings', 'messages', 'locations', 'sos', 'ratings', 'complaints'];
const WITH_ID = TABLES.filter((t) => !['vehicles', 'locations'].includes(t));

export function sharePreview(db) {
  let version = null, queue = Promise.resolve();

  async function load() {
    const saved = await getCache().get(KEY);
    if (!saved || saved.version === version) return;
    await db.tx(async (t) => {
      await t.run(`TRUNCATE ${TABLES.join(', ')}`);
      for (const table of TABLES) await t.run(`INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table}, ?::json)`, JSON.stringify(saved.rows[table]));
      for (const table of WITH_ID) await t.get(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM ${table}`);
    });
    version = saved.version;
  }

  async function save() {
    const rows = {};
    for (const table of TABLES) rows[table] = await db.all(`SELECT * FROM ${table}`);
    const next = `${Date.now()}-${Math.random()}`;
    await getCache().set(KEY, { version: next, rows }, { ttl: 7 * 24 * 3600 });
    version = next;
  }

  /** One request at a time: fetch the shared data, then answer. */
  const wrap = (handler) => (req, res) => {
    const job = queue.then(async () => {
      await load().catch((e) => console.error('Preview data could not be read:', e.message));
      await handler(req, res);
    });
    queue = job.catch(() => {});
    return job;
  };
  return { wrap, save };
}
