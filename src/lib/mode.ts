// Drivers can use the app as a driver or as a rider. The choice is kept in a cookie, so the server knows it too.
export type Mode = 'ride' | 'drive';
export const MODE = 'cc_mode';
/** Remembers the choice; nothing means a fresh start. */
export const keepMode = (mode: Mode | null) => {
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Firefox and older Safari
  document.cookie = `${MODE}=${mode ?? ''}; path=/; samesite=lax; max-age=${mode ? 31_536_000 : 0}`;
};
