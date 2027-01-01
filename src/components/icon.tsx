const LINES = {
  find: 'M10.500 4a6.500 6.500 0 1 1 0 13a6.500 6.500 0 0 1 0-13ZM15.300 15.300L20 20',
  trips: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4ZM14 6.500v2M14 11v2M14 15.500v2',
  drive: 'M6.500 19a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5ZM18 19a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5ZM9 16.500h5.500c1 0 1.500-.6 1.300-1.600L14 6h-2.500M3.500 13c0-2 1.500-3 3.500-3h3c1.500 0 2 1 2 3',
  earn: 'M4 8v9.500a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2ZM4 8l12-3.500V8M15.500 13.700h.5',
  profile: 'M12 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8ZM4.500 20c.7-3.700 3.500-5.500 7.500-5.500s6.800 1.800 7.500 5.500',
  swap: 'M8 20V5M4 9l4-4l4 4M16 4v15M12 15l4 4l4-4',
  back: 'M19 12H5M11 6l-6 6l6 6',
  pin: 'M12 21c4.500-5 6.500-8.200 6.500-11a6.500 6.500 0 0 0-13 0c0 2.800 2 6 6.500 11ZM12 7.800a2.200 2.200 0 1 1 0 4.400a2.200 2.200 0 0 1 0-4.400Z',
  send: 'M5 12h13M12 5.500l6.500 6.500l-6.500 6.500',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  here: 'M12 5a7 7 0 1 1 0 14a7 7 0 0 1 0-14ZM12 2v3M12 19v3M2 12h3M19 12h3M12 10.500a1.500 1.500 0 1 1 0 3a1.500 1.500 0 0 1 0-3Z',
  map: 'M9 4L3.500 6.500V20L9 17.500l6 2.500l5.500-2.500V4L15 6.500ZM9 4v13.500M15 6.500V20',
  call: 'M6 3.500h3l1.700 4.500l-2.200 1.600a12 12 0 0 0 5.900 5.900l1.600-2.200l4.500 1.700v3c0 1.200-.9 2-2 2C10.500 19.500 4 13 4 5.500c0-1.100.8-2 2-2Z',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15ZM10 20.500h4',
  flag: 'M6 21V4h11l-2 4l2 4H6',
} as const;
const SHAPES = {
  seat: 'M12 3a4 4 0 1 1 0 8a4 4 0 0 1 0-8ZM4.500 21c0-5 2.700-8 7.500-8s7.500 3 7.500 8Z',
  star: 'M12 2.500l2.900 6.100l6.600.9l-4.800 4.600l1.200 6.600L12 17.500l-5.900 3.200l1.200-6.600L2.500 9.500l6.600-.9Z',
} as const;
export type IconName = keyof typeof LINES;

export const Icon = ({ name, className = '' }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`icon ${className}`} aria-hidden="true"><path d={LINES[name]} /></svg>
);
export const Shape = ({ name, className = '' }: { name: keyof typeof SHAPES; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`fill-current ${className}`} aria-hidden="true"><path d={SHAPES[name]} /></svg>
);
