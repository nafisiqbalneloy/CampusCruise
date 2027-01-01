import { cookies } from 'next/headers';
import { cache } from 'react';
import { MODE } from '@/lib/mode';
import { userFrom } from './api';
import { COOKIE, whoIs } from './routes/account';
import { services } from './services';

/** Who is asking for this page, read once per request. */
export const currentMe = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = await services(), user = await userFrom(s, token);
  return user ? whoIs(s, user) : null;
});
/** Drivers start as drivers, until they switch to riding. */
export const wantsToDrive = async () => (await cookies()).get(MODE)?.value !== 'ride';
export const demoIsOn = () => process.env.DEMO === '1';
