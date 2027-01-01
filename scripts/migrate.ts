// Runs before every build: brings the online database up to date. Without DATABASE_URL there is nothing to do.
import { migrateOnline } from '../src/server/db/client.ts';

const url = process.env.DATABASE_URL;
if (url) {
  await migrateOnline(url);
  console.log('Database is up to date.');
}
