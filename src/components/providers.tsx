'use client';
// Shared by every page: who is logged in, live data, messages, and the location a driver is sharing.
import { QueryCache, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, type ReactNode, use, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { ApiError, api, send } from '@/lib/api';
import { keepMode, type Mode } from '@/lib/mode';
import { canPush, turnOnPush } from '@/lib/push';
import type { Me } from '@/server/routes/account';

const First = createContext<Me | null>(null);

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [client] = useState(() => new QueryClient({
    queryCache: new QueryCache({ onError: (e) => { if (e instanceof ApiError && e.status === 401) window.location.assign('/login'); } }),
    defaultOptions: { queries: { staleTime: 2000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } },
  }));
  const go = useEffectEvent((url: URL) => { if (url.origin === window.location.origin) router.push(url.pathname); });
  useEffect(() => {
    // Links from version 1 of the app looked like /#/ride/5.
    const old = window.location.hash.match(/^#(\/.*)/);
    if (old?.[1]) go(new URL(old[1].replace('/chat/', '/trip/'), window.location.origin));
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    const open = (e: MessageEvent) => { if (e.data?.open) go(new URL(e.data.open)); };
    navigator.serviceWorker.addEventListener('message', open);
    return () => navigator.serviceWorker.removeEventListener('message', open);
  }, []);
  // On phones the keyboard pushes the page up, header and all. This keeps the header at the top of what is still visible.
  useEffect(() => {
    const seen = window.visualViewport, root = document.documentElement;
    if (!seen || !matchMedia('(pointer: coarse)').matches) return;
    const follow = () => {
      const zoomed = seen.scale > 1.01;
      root.style.setProperty('--seen-top', `${zoomed ? 0 : Math.max(0, seen.offsetTop)}px`);
      root.toggleAttribute('data-typing', !zoomed && window.innerHeight - seen.height > 150);
    };
    follow();
    seen.addEventListener('resize', follow); seen.addEventListener('scroll', follow);
    return () => { seen.removeEventListener('resize', follow); seen.removeEventListener('scroll', follow); };
  }, []);
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster position="bottom-center" visibleToasts={1} mobileOffset={{ bottom: '6rem' }} toastOptions={{ unstyled: true, classNames: { toast: 'flex rounded-control sm:mx-auto sm:w-max sm:max-w-120 bg-go px-5 py-3 font-sans text-[1.0625rem] font-medium text-white shadow-[0_0_0_2px_#fff]', error: 'bg-alert!' } }} icons={{ success: null, error: null }} />
    </QueryClientProvider>
  );
}

/** Everything about the person using the app. The server fills it in, so pages never wait for it. */
export function useMe() {
  const initialData = use(First);
  if (!initialData) throw new Error('useMe needs a logged-in page');
  const { data } = useQuery({ queryKey: ['me'], queryFn: () => send(api.me.$get()), initialData });
  return data;
}

// ---------- driving or riding ----------
const ModeContext = createContext<[Mode, (m: Mode) => void]>(['ride', () => {}]);
/** How they are using the app now. Only approved drivers have a choice. */
export function useMode() {
  const [chosen, choose] = use(ModeContext), drives = useMe().vehicle?.status === 'approved', path = usePathname(), router = useRouter();
  const mode: Mode = drives && (chosen === 'drive' || path.startsWith('/drive')) ? 'drive' : 'ride';
  return { mode, drives, change: (m: Mode) => { keepMode(m); choose(m); router.push(m === 'drive' ? '/drive' : '/'); } };
}

// ---------- the driver's location ----------
type Sharing = { rideId: number | null; start: (rideId: number) => void; stop: () => void; resume: (rideId: number) => void };
const SharingContext = createContext<Sharing | null>(null);
export const useSharing = () => use(SharingContext) as Sharing;
const QUIET = 'quiet-ride'; // the ride whose driver turned sharing off on purpose

export function LoggedIn({ me, driving = false, children }: { me: Me; driving?: boolean; children: ReactNode }) {
  const mode = useState<Mode>(driving ? 'drive' : 'ride');
  const [rideId, setRideId] = useState<number | null>(null), watch = useRef<number | null>(null), timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => { if (canPush() && Notification.permission === 'granted') turnOnPush().catch(() => {}); }, []);

  const sharing = useMemo<Sharing>(() => {
    const stop = () => { clearInterval(timer.current); if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); watch.current = null; setRideId(null); };
    const start = (ride: number) => {
      if (!navigator.geolocation) return void toast.error('This device can’t share its location.');
      stop();
      sessionStorage.removeItem(QUIET);
      let here: { lat: number; lng: number } | null = null, moved = false, sent = 0;
      // At most every 4 seconds while moving, and every 20 while standing still, so the rider knows the bike is only waiting.
      const report = () => {
        const now = Date.now();
        if (!here || now - sent < (moved ? 4000 : 20_000)) return;
        sent = now; moved = false;
        send(api.rides[':id'].location.$post({ param: { id: String(ride) }, json: here })).catch((e) => { if (e instanceof ApiError && e.status === 400) stop(); else moved = true; });
      };
      timer.current = setInterval(report, 1000);
      watch.current = navigator.geolocation.watchPosition(({ coords }) => {
        here = { lat: coords.latitude, lng: coords.longitude }; moved = true; report();
      }, (e) => { if (e.code === e.PERMISSION_DENIED) { stop(); toast.error('Allow location for this site, then try again.'); } }, { enableHighAccuracy: true });
      setRideId(ride);
    };
    return {
      rideId: null, start, stop: () => { stop(); },
      // After a refresh, carries on sharing for a ride that is under way.
      resume: async (ride) => {
        if (watch.current !== null || sessionStorage.getItem(QUIET) === String(ride)) return;
        const allowed = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
        if (allowed?.state === 'granted' && watch.current === null) start(ride);
      },
    };
  }, []);

  // Phones stop sending location when the screen turns off, so it stays on during a ride.
  useEffect(() => {
    if (rideId === null) return;
    let lock: WakeLockSentinel | undefined, over = false;
    const hold = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (over) void l.release(); else lock = l; }).catch(() => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { over = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, [rideId]);

  const value = useMemo(() => ({ ...sharing, rideId, stop: () => { if (rideId !== null) sessionStorage.setItem(QUIET, String(rideId)); sharing.stop(); } }), [sharing, rideId]);
  return <First value={me}><ModeContext value={mode}><SharingContext value={value}>{children}</SharingContext></ModeContext></First>;
}
