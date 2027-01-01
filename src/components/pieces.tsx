'use client';
// Pieces that several pages share: the ride ticket, the trip road, notifications, and the page for people still waiting.
import { useRouter } from 'next/navigation';
import { type ReactNode, useSyncExternalStore } from 'react';
import { api, send } from '@/lib/api';
import { clock, day, money, parse, plural, rated } from '@/lib/format';
import type { Point } from '@/lib/geo';
import { canPush, turnOffPush, turnOnPush } from '@/lib/push';
import type { Ride } from '@/server/db/schema';
import { Shape } from './icon';
import type { Line, Pin } from './map';
import { useMe, useSharing } from './providers';
import { ActionButton, Empty, OutLink, Page, Panel, SheetButton, Status, Form, TextArea } from './ui';
import Link from 'next/link';

export const atStart = (r: Ride): Point | null => (r.o_lat === null || r.o_lng === null ? null : { lat: r.o_lat, lng: r.o_lng });
export const atEnd = (r: Ride): Point | null => (r.d_lat === null || r.d_lng === null ? null : { lat: r.d_lat, lng: r.d_lng });
export const lineOf = (r: Ride): Line | null => { const from = atStart(r), to = atEnd(r); return from && to ? { path: r.path, from, to } : null; };
export const endsOf = (r: Ride): Pin[] => { const from = atStart(r), to = atEnd(r); return from && to ? [{ ...from, kind: 'start', title: r.origin }, { ...to, kind: 'end', title: r.destination }] : []; };
export const driveOf = (r: { km: number | null; mins: number | null }) => (r.km === null ? '' : `${r.km} km, about ${r.mins} min`);

// Red ticket = to campus, navy = from campus.
const isCampus = (place: string) => /uiu|united international/i.test(place);
const stub = (r: Ride) => (isCampus(r.destination) ? 'bg-red' : isCampus(r.origin) ? 'bg-navy' : 'bg-teal');

type TicketProps = { ride: Ride & { match?: number; walk?: number }; link?: boolean; fare?: number; unit?: string; foot?: string };
export function Ticket({ ride: r, link = true, fare = r.fare, unit = 'a seat', foot }: TicketProps) {
  const { user } = useMe(), at = parse(r.depart_at);
  const away = r.walk && r.walk > 50 ? `. Passes ${r.walk < 1000 ? `${r.walk} m` : `${(r.walk / 1000).toFixed(1)} km`} from you` : '';
  const inside = <>
    <div className="min-w-0 p-[1rem_1.1rem]">
      {(r.demo || r.match) && <p className="mb-2 flex flex-wrap gap-2 text-[0.9375rem] font-semibold">
        {r.demo && <span className="rounded-md border-2 border-navy px-2">Demo ride</span>}
        {r.match && <span className="rounded-md border-2 border-lamp bg-lamp px-1.5">{Math.min(99, r.match)}% match with your classes</span>}
      </p>}
      <time dateTime={at.toISOString()} className="block text-[1.9rem]/none font-bold tracking-[-0.01em]">{clock(at)}<span className="ml-1.5 text-[1.0625rem] font-medium tracking-normal">{day(at)}</span></time>
      <ol aria-label="From and to" className="stops my-3 grid gap-2 text-[1.1875rem]/[1.25] font-semibold wrap-anywhere"><li>{r.origin}</li><li>{r.destination}</li></ol>
      {r.km !== null && <p className="text-base text-soft">{driveOf(r)}{away}</p>}
      <p className="text-base text-soft">{foot ?? (r.driver_id === user.id ? 'You’re driving' : `${r.driver.name}, ${rated(r.driver.rating)}`)}</p>
    </div>
    <div className={`flex flex-col justify-between gap-3 border-l-2 border-dashed border-white px-2.5 py-4 text-center text-white ${stub(r)} ${link ? 'group-hover:brightness-110' : ''}`}>
      <p className="text-[2.05rem]/none font-bold">{money(fare)}<small className="block text-base/tight font-semibold">{unit}</small></p>
      <div><div className="mb-0.5 flex justify-center gap-0.5">{Array.from({ length: r.seats }, (_, i) => i + 1).map((n) => <Shape key={n} name="seat" className={`size-6 ${n <= r.seats_left ? '' : 'opacity-45'}`} />)}</div>
        <small className="block text-base/tight font-semibold">{r.seats_left ? `${plural(r.seats_left, 'seat')} left` : 'Full'}</small></div>
    </div>
  </>;
  return link ? <Link href={`/ride/${r.id}`} className="ticket group">{inside}</Link> : <div className="ticket">{inside}</div>;
}
/** Buttons that belong to the ticket above them. */
export const TicketFoot = ({ children }: { children: ReactNode }) => <div className="stack -mt-2 rounded-card bg-white px-[1.1rem] pt-5 pb-4">{children}</div>;
export const Tickets = ({ children, one }: { children: ReactNode; one?: boolean }) => <div className={`grid items-start gap-3.5 *:min-w-0 ${one ? '' : 'desk:grid-cols-2'}`}>{children}</div>;

const STAGES = ['Requested', 'Confirmed', 'On the road', 'Arrived'];
/** The scooter stands at the stage the trip has reached. */
export function Progress({ booking, ride }: { booking: string; ride: string }) {
  const at = booking === 'pending' ? 0 : ride === 'done' ? 3 : ride === 'started' ? 2 : 1;
  return (
    <div className="relative pt-[3.9rem]">
      <img src={at === 2 ? '/scooter-riding.svg' : '/scooter.svg'} alt="" className="absolute top-0 h-[4.1rem] -translate-x-1/2 transition-[left] duration-700" style={{ left: `${12.5 + at * 25}%` }} />
      <div className="lane" />
      <ol className="mt-1.5 grid grid-cols-4 text-center text-[0.9375rem] text-soft">{STAGES.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined} className="aria-[current]:font-bold aria-[current]:text-navy">{s}</li>)}</ol>
    </div>
  );
}

export const Directions = ({ to, children }: { to: Point; children: ReactNode }) => (
  <OutLink icon="map" href={`https://www.google.com/maps/dir/?api=1&travelmode=two-wheeler&destination=${to.lat},${to.lng}`} target="_blank" rel="noopener noreferrer">{children}</OutLink>
);
export const OnMap = ({ at, children }: { at: Point; children: ReactNode }) => (
  <OutLink icon="pin" href={`https://www.openstreetmap.org/?mlat=${at.lat}&mlon=${at.lng}#map=17/${at.lat}/${at.lng}`} target="_blank" rel="noopener noreferrer">{children}</OutLink>
);

export const ReportButton = ({ person, ride }: { person: { id: number; name: string }; ride: number }) => (
  <SheetButton look="quiet" icon="flag" title={`Report ${person.name}`} sheet={(close) => <>
    <p>Only the admins see this.</p>
    <Form submit="Send report" done="Report sent to the admins" work={async ({ body = '' }) => { await send(api.complaints.$post({ json: { against_id: person.id, ride_id: ride, body } })); close(); }}>
      <TextArea label="What happened?" name="body" rows={4} minLength={10} maxLength={600} required />
    </Form>
  </>}>Report a problem</SheetButton>
);

const never = () => () => {};
/** Asks once, where it helps. On the profile page it also says when they are on. */
export function Notifications({ why, always }: { why: string; always?: boolean }) {
  // Read only in the browser, and again whenever something on the page refreshes.
  const state = useSyncExternalStore(never, () => (canPush() ? Notification.permission : 'impossible'), () => 'unknown');
  useMe();
  if (state === 'unknown' || (!always && (state === 'granted' || state === 'impossible'))) return null;
  if (state === 'impossible') return <Panel><h3>Notifications</h3><p>On iPhone, add CampusCruise to your Home Screen first. Then open it from there and turn them on here.</p></Panel>;
  return (
    <Panel><h3>{state === 'granted' ? 'Notifications are on' : 'Notifications'}</h3><p>{why}</p>
      {state !== 'granted' && <ActionButton look="plain" icon="bell" done="Notifications are on" work={() => turnOnPush(true)}>Turn on notifications</ActionButton>}
    </Panel>
  );
}

/** Start, finish or cancel a ride, and share where you are. */
export function RideControls({ ride }: { ride: Ride }) {
  const sharing = useSharing(), live = sharing.rideId === ride.id;
  const act = (action: 'start' | 'finish' | 'cancel') => send(api.rides[':id'].$patch({ param: { id: String(ride.id) }, json: { action } }));
  if (ride.status === 'open') return (
    <div className="flex flex-wrap items-center gap-2.5">
      <ActionButton done="Ride started. Your rider can see you on the map." work={async () => { await act('start'); sharing.start(ride.id); }}>Start ride</ActionButton>
      <CancelRide work={() => act('cancel')} />
    </div>
  );
  if (ride.status === 'started') return (
    <div className="flex flex-wrap items-center gap-2.5">
      <ActionButton done="Ride finished" work={async () => { await act('finish'); if (live) sharing.stop(); }}>We’ve arrived</ActionButton>
      <ActionButton look="plain" icon="pin" done={live ? 'Location is off' : 'Sharing your location. Keep this app open.'} work={async () => { if (live) sharing.stop(); else sharing.start(ride.id); }}>{live ? 'Stop sharing location' : 'Share my location'}</ActionButton>
    </div>
  );
  return null;
}
const CancelRide = ({ work }: { work: () => Promise<unknown> }) => (
  <SheetButton look="quiet" title="Cancel this ride?" sheet={(close) => <>
    <p>Everyone who asked for a seat will see it’s cancelled.</p>
    <ActionButton block done="Ride cancelled" work={async () => { await work(); close(); }}>Cancel ride</ActionButton>
    <ActionButton block look="plain" work={async () => close()}>Go back</ActionButton>
  </>}>Cancel ride</SheetButton>
);

export function LogOut() {
  const sharing = useSharing();
  return <ActionButton look="quiet" work={async () => { sharing.stop(); await turnOffPush().catch(() => {}); await send(api.logout.$post()); window.location.assign('/login'); await new Promise(() => {}); }}>Log out</ActionButton>;
}

/** Shows its page to verified students, and where things stand to everyone else. */
export function Verified({ children }: { children: ReactNode }) {
  const { user } = useMe(), router = useRouter();
  if (user.status === 'approved') return children;
  const no = user.status === 'rejected';
  return (
    <Page><Empty text={<><strong className="mb-2 block text-3xl font-bold text-navy">{no ? 'We couldn’t verify you' : 'Almost ready to ride'}</strong>
      {no ? 'Your student ID didn’t check out. Contact the CampusCruise admin to fix it.' : 'An admin is checking your student ID. You can find and offer rides as soon as that’s done.'}</>}>
      <ActionButton look="plain" done={no ? undefined : 'Checked again'} work={async () => router.refresh()}>Check again</ActionButton>
    </Empty></Page>
  );
}
export { Status };
