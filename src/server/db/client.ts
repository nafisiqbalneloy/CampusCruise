// PostgreSQL everywhere. Online it is the database behind DATABASE_URL. On your own computer and in the tests it is
// PGlite, a full Postgres that runs inside Node, so there is nothing to install.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
const migrationsFolder = join(process.cwd(), 'drizzle');

/** Opens the online database. Its tables are brought up to date by `npm run build`. */
export async function openOnline(url: string): Promise<Db> {
  const [{ Pool }, { drizzle }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres')]);
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
  pool.on('error', (e) => console.error('Database connection:', e.message)); // Neon closes idle connections; the pool opens new ones
  return drizzle(pool, { schema }) as unknown as Db;
}

/** Opens a database inside Node: in `dir`, or in memory when there is none. */
export async function openLocal(dir?: string): Promise<Db> {
  if (dir) mkdirSync(dir, { recursive: true });
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([import('@electric-sql/pglite'), import('drizzle-orm/pglite'), import('drizzle-orm/pglite/migrator')]);
  const db = drizzle(new PGlite(dir), { schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}

export async function migrateOnline(url: string) {
  const [{ Client }, { drizzle }, { migrate }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres'), import('drizzle-orm/node-postgres/migrator')]);
  // Straight to the database, not through Neon's shared pool: a pooled connection outlives this build and would keep the lock.
  const client = new Client({ connectionString: url.replace('-pooler.', '.') });
  await client.connect();
  try {
    await client.query("SET lock_timeout = '90s'"); // fail with a message instead of waiting for ever
    await client.query('SELECT pg_advisory_lock(4166)'); // two builds at once take turns
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}
