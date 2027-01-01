// Fills your local database with demo students, two drivers and a few rides.
import { openLocal } from '../src/server/db/client.ts';
import { addDemo } from '../src/server/demo.ts';
import { makeGeo } from '../src/server/geo.ts';

if (process.env.DATABASE_URL) {
  console.error('DATABASE_URL is set. The demo password is public, so seed only your local database.');
  process.exit(1);
}
const db = await openLocal(`${process.env.DATA_DIR ?? './data'}/pg`);
await addDemo(db, makeGeo(db), 'password123');
console.log('Done. Log in with password123 as demo.rider@bscse.uiu.ac.bd (rider) or demo.driver@bscse.uiu.ac.bd (driver).');
process.exit(0);
