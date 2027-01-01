import { useSyncExternalStore } from 'react';
import type { Place } from './places';

// The search is kept outside the page, so it is still there when you look at a ride and come back.
export type Search = { from: Place | null; to: Place | null; date: string; max_fare: string };
export const NOTHING: Search = { from: null, to: null, date: '', max_fare: '' };

let now = NOTHING;
const watchers = new Set<() => void>();
const set = (change: Partial<Search>) => { now = { ...now, ...change }; for (const w of watchers) w(); };
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

export const useSearch = () => [useSyncExternalStore(watch, () => now, () => NOTHING), set] as const;
