// Fills your local database with demo students, two drivers and a few rides.
import { openDb } from './db.js';
import { addDemo } from './demo.js';
import { makeGeo } from './geo.js';
import { database } from './config.js';

if (database.url) { console.error('DATABASE_URL is set. The demo password is public, so seed only your local database.'); process.exit(1); }
const db = await openDb(database);
await addDemo(db, makeGeo(db), 'password123');
await db.close();
console.log('Done. Log in with password123 as demo.rider@bscse.uiu.ac.bd (rider) or demo.driver@bscse.uiu.ac.bd (driver).');
