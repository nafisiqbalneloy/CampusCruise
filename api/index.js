// Vercel runs this for every /api request; the pages in public/ are served as plain files.
import { start } from '../server/config.js';

let app;
export default async function handler(req, res) {
  app ||= start();
  try {
    await (await app).handler(req, res);
  } catch (e) {
    app = null; // try the database again on the next request
    console.error(e);
    if (!res.headersSent) { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); res.end('{"error":"CampusCruise can’t reach its database. Try again in a minute."}'); }
  }
}
