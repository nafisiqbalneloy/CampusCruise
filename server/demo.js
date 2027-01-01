// Made-up students and rides, for `npm run seed` and for the "look around" buttons on the live site.
import { randomBytes } from 'node:crypto';
import { hashPassword } from './auth.js';

const PEOPLE = {
  rider: { name: 'Arif Ahmed', email: 'demo.rider@bscse.uiu.ac.bd', sid: '0112330101' },
  driver: { name: 'Rahat Ahmed', email: 'demo.driver@bscse.uiu.ac.bd', sid: '0112330103', bike: ['Yamaha R15', 'DHAKA-METRO-LA-8842', 'DL-100200'] },
  other: { name: 'Sabrina Khan', email: 'demo.driver2@bscse.uiu.ac.bd', sid: '0112330102', bike: ['Honda CB Hornet', 'DHAKA-METRO-LA-5521', 'DL-300400'] },
};
const RIDES = [
  ['driver', 'Aftabnagar', 'UIU Campus', 2, 2, 60, 'Meeting at the main gate, helmet provided.'],
  ['other', 'Rampura', 'UIU Campus', 3, 2, 45, 'Leaving right after class.'],
  ['driver', 'Badda', 'UIU Campus', 4, 1, 50, ''],
  ['other', 'UIU Campus', 'Gulshan 2', 6, 1, 70, ''],
];

const SPOTS = { 'UIU Campus': [23.7975, 90.4497], Aftabnagar: [23.766, 90.429], Rampura: [23.7612, 90.4208], Badda: [23.7806, 90.4267], 'Gulshan 2': [23.7947, 90.4143] };

/** Creates the people if needed, and posts new rides once most of the old ones have left. */
export async function addDemo(db, geo, password = randomBytes(24).toString('hex')) {
  const ids = {};
  for (const [key, p] of Object.entries(PEOPLE)) {
    const row = await db.get(`INSERT INTO users (name,email,pass_hash,student_id,phone,status,is_demo) VALUES (?,?,?,?,'01700000000','approved',TRUE)
      ON CONFLICT (email) DO UPDATE SET name=excluded.name, phone=excluded.phone, is_demo=TRUE RETURNING id`, p.name, p.email, hashPassword(password), p.sid);
    ids[key] = row.id;
    if (p.bike) await db.run("INSERT INTO vehicles (user_id,model,plate,license_no,status) VALUES (?,?,?,?,'approved') ON CONFLICT (user_id) DO NOTHING", row.id, ...p.bike);
  }
  await db.run("UPDATE rides SET status='cancelled' WHERE status='open' AND o_lat IS NULL AND driver_id = ANY(?)", [ids.driver, ids.other]); // from before the map
  const { n } = await db.get("SELECT COUNT(*)::int AS n FROM ride_view WHERE status='open' AND seats_left > 0 AND depart_at > utc_now('30 minutes') AND driver_id = ANY(?)", [ids.driver, ids.other]);
  if (n < 3) {
    for (const [who, from, to, hours, seats, fare, note] of RIDES) {
      const at = new Date(Math.ceil((Date.now() + hours * 3600e3) / 9e5) * 9e5).toISOString().slice(0, 19).replace('T', ' ');
      const [a, b] = [SPOTS[from], SPOTS[to]].map(([lat, lng]) => ({ lat, lng })), road = await geo.road(a, b);
      await db.run('INSERT INTO rides (driver_id,origin,destination,depart_at,seats,fare,note,o_lat,o_lng,d_lat,d_lng,km,mins,path) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        ids[who], from, to, at, seats, fare, `${note} This is a demo ride, not a real trip.`.trim(), a.lat, a.lng, b.lat, b.lng, road.km, road.mins, road.path);
    }
  }
  return ids;
}

export const openDemo = async (db, geo, as) => (await addDemo(db, geo))[as];
