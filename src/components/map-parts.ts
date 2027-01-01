// What both maps draw: pins, the bike, and the words for them.
import type { Point } from '@/lib/geo';

export type Line = { path: string | null; from: Point; to: Point; faint?: boolean };
export type Pin = Point & { kind: 'start' | 'end' | 'pickup'; title: string };
export type Tag = Point & { text: string; open: () => void };

export type MapProps = {
  lines?: Line[]; pins?: Pin[]; tags?: Tag[]; bike?: Point | null; bikeTitle?: string;
  label: string; className?: string;
  /** Picking a spot: where to start, and where to report the middle of the map. */
  pick?: { at?: Point | null; moved: (p: Point) => void };
};

export const CENTER: [number, number] = [90.43, 23.785];
const drop = (color: string, inside: string) => `<svg viewBox="0 0 32 42"><path d="M16 1a15 15 0 0 0-15 15c0 10 15 25 15 25s15-15 15-25A15 15 0 0 0 16 1Z" fill="${color}" stroke="#fff" stroke-width="2"/>${inside}</svg>`;
export const PINS = {
  start: { size: [22, 22], anchor: 'center', html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#15284b" stroke="#fff" stroke-width="4"/></svg>' },
  end: { size: [30, 40], anchor: 'bottom', html: drop('#c92d20', '<circle cx="16" cy="16" r="5.500" fill="#fff"/>') },
  pickup: { size: [30, 40], anchor: 'bottom', html: drop('#f26a1b', '<circle cx="16" cy="12" r="4" fill="#fff"/><path d="M8.500 24c.5-5 3-7 7.500-7s7 2 7.500 7Z" fill="#fff"/>') },
} as const;
export const BIKE = {
  look: 'grid size-14 place-items-center rounded-full bg-white shadow-[0_0_0_3px_var(--color-navy)]',
  html: '<img src="/scooter.svg" alt="" class="h-9 w-10 object-contain transition-transform" />',
};
