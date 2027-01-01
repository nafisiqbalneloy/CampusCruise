// What the API accepts. The first problem found is shown to the person, so every message is written for them.
import { z } from 'zod';

const line = (name: string, max: number, min = 1) => z.string({ error: `${name} is required` }).trim().min(min, `${name} must be ${min}-${max} characters`).max(max, `${name} must be ${min}-${max} characters`);
const whole = (name: string, min: number, max: number) => {
  const error = `${name} must be a whole number from ${min} to ${max}`;
  return z.coerce.number({ error }).int(error).min(min, error).max(max, error);
};
const lat = z.coerce.number({ error: 'That spot is not on the map' }).min(-90, 'That spot is not on the map').max(90, 'That spot is not on the map');
const lng = z.coerce.number({ error: 'That spot is not on the map' }).min(-180, 'That spot is not on the map').max(180, 'That spot is not on the map');
const phone = z.string().trim().max(20, 'That phone number is too long').default('');

export const register = z.object({
  name: line('Name', 80),
  email: line('Email', 120).toLowerCase(),
  password: z.string({ error: 'Password is required' }).min(8, 'Password must be 8-100 characters').max(100, 'Password must be 8-100 characters'),
  student_id: line('Student ID', 20, 5),
  phone,
});
export const login = z.object({ email: line('Email', 200).toLowerCase(), password: z.string({ error: 'Password is required' }) });
export const demo = z.object({ as: z.enum(['rider', 'driver']).default('rider') });
export const profile = z.object({ name: line('Name', 80), phone });
export const bike = z.object({ model: line('Bike model', 60), plate: line('Plate number', 30), license_no: line('Licence number', 40) });
export const routines = z.object({
  routines: z.array(z.object({
    weekday: whole('Weekday', 0, 6),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must look like 09:30'),
    place: line('Place', 80),
  })).max(14, 'You can save up to 14 classes'),
});

export const placeSearch = z.object({ q: line('Place', 80, 2) });
export const spot = z.object({ lat, lng });
export const roadEnds = z.object({ from_lat: lat, from_lng: lng, to_lat: lat, to_lng: lng });

export const rideSearch = z.object({
  from: z.string().max(100).optional(),
  to: z.string().max(100).optional(),
  date: z.iso.date('Pick a day').optional(),
  max_fare: whole('Max fare', 0, 100_000).optional(),
  from_lat: lat.optional(),
  from_lng: lng.optional(),
  to_lat: lat.optional(),
  to_lng: lng.optional(),
});
export const newRide = z.object({
  origin: line('Pickup', 100),
  destination: line('Destination', 100),
  depart_at: z.coerce.date({ error: 'Pick a departure time in the future' }),
  seats: whole('Seats', 1, 3),
  fare: whole('Fare', 0, 5000),
  note: z.string().trim().max(200, 'Keep the note under 200 characters').default(''),
  o_lat: lat.optional(),
  o_lng: lng.optional(),
  d_lat: lat.optional(),
  d_lng: lng.optional(),
});
export const rideAction = z.object({ action: z.enum(['start', 'finish', 'cancel'], 'Unknown action') });
export const newBooking = z.object({ seats: whole('Seats', 1, 3).default(1), pickup: z.string().trim().max(100).optional(), p_lat: lat.optional(), p_lng: lng.optional() });
export const bookingAction = z.object({ action: z.enum(['accept', 'reject', 'cancel', 'paid'], 'Unknown action') });
export const newMessage = z.object({ body: z.string().trim().max(500, 'Keep messages under 500 characters').default(''), offer: whole('Offer', 0, 15_000).optional() });
export const payment = z.object({ method: z.enum(['cash', 'bkash', 'nagad', 'rocket'], 'Choose cash, bKash, Nagad or Rocket') });
export const newRating = z.object({ to_id: whole('Person', 1, 1e9), stars: whole('Stars', 1, 5), comment: z.string().trim().max(300, 'Keep the comment under 300 characters').default('') });
export const sos = z.object({ ride_id: z.number().int().optional(), lat: lat.optional(), lng: lng.optional(), message: z.string().trim().max(200).default('') });
export const complaint = z.object({ against_id: whole('Person', 1, 1e9), ride_id: z.number().int().optional(), body: line('Details', 600, 10) });

export const pushSub = z.object({ sub: z.object({ endpoint: z.string().max(1000), keys: z.object({ p256dh: z.string(), auth: z.string() }) }, 'This browser can’t get notifications') });
export const pushOff = z.object({ endpoint: z.string() });

export const userStatus = z.object({ status: z.enum(['approved', 'rejected', 'banned', 'pending'], 'Invalid status') });
export const driverStatus = z.object({ status: z.enum(['approved', 'rejected'], 'Invalid status') });
