// Words for money, people and times. Everyone here is in Dhaka, so every time is Dhaka time.
import type { Rating } from '@/server/db/schema';

const zone = 'Asia/Dhaka';
const DAY = 864e5;
export const money = (n: number) => `৳${n.toLocaleString('en-US')}`;
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const first = (name: string) => name.split(' ')[0] ?? name;
export const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export const rated = (r: Rating) => (r.n ? `${r.avg} ★ (${r.n})` : 'no ratings yet');

export const parse = (utc: string) => new Date(`${utc.replace(' ', 'T')}Z`);
/** 2027-01-31, in Dhaka. */
export const isoDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: zone });
export const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone });
export function day(d: Date) {
  const apart = Math.round((Date.parse(isoDay(d)) - Date.parse(isoDay(new Date()))) / DAY);
  return ({ '-1': 'yesterday', 0: 'today', 1: 'tomorrow' } as Record<number, string>)[apart] ?? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
}
export const when = (utc: string) => `${clock(parse(utc))} ${day(parse(utc))}`;
/** For date-and-time boxes, which know nothing about time zones. */
export const toInput = (d: Date) => new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 16);
export const fromInput = (v: string) => new Date(`${v}:00+06:00`);
