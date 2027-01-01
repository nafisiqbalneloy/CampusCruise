'use client';
// A trip, for the rider and the driver: where the bike is, chat, fare, payment and safety.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MapView, type Pin } from '@/components/map';
import { Directions, driveOf, endsOf, lineOf, Notifications, OnMap, Progress, RideControls, Ticket, Verified } from '@/components/pieces';
import { whereAmI } from '@/components/places';
import { useMe, useSharing } from '@/components/providers';
import { ActionButton, Back, ConfirmButton, Button, OutLink, Page, Panel, Ready, SheetButton, Status, Stepper, useAction } from '@/components/ui';
import { api, send } from '@/lib/api';
import { first, money, parse, plural } from '@/lib/format';
import { along, decode, metres, nearRoad, type Point } from '@/lib/geo';
import type { Booking } from '@/server/db/schema';
import Link from 'next/link';

export default function TripPage() {
  const { id } = useParams<{ id: string }>(), { user } = useMe();
  const trip = useQuery({ queryKey: ['trip', id], enabled: user.status === 'approved', refetchInterval: 6000, queryFn: () => send(api.bookings[':id'].$get({ param: { id } })) });
  return <Verified><Ready of={trip}>{(d) => <Trip b={d.booking} phone={d.phone} />}</Ready></Verified>;
}

function Trip({ b, phone }: { b: Booking; phone: string }) {
  const { user } = useMe(), { resume } = useSharing(), { ride } = b, rider = b.rider_id === user.id;
  const other = first(rider ? ride.driver.name : b.rider.name), closed = b.status === 'rejected' || b.status === 'cancelled', yes = b.status === 'accepted';
  useEffect(() => { if (!rider && ride.status === 'started') resume(ride.id); }, [rider, ride.status, ride.id, resume]);
  const cancel = (ask: string, text: string) => (
    <ConfirmButton look="quiet" ask={ask} text={`${other} will see that you cancelled.`} yes={text} done="Cancelled" work={() => send(api.bookings[':id'].$patch({ param: { id: String(b.id) }, json: { action: 'cancel' } }))}>{text}</ConfirmButton>
  );
  return (
    <Page><Back href={rider ? '/trips' : `/ride/${ride.id}`}>{rider ? 'My trips' : 'This ride'}</Back>
      <div className="grid items-start gap-4 *:min-w-0 desk:grid-cols-[1.15fr_1fr] desk:grid-rows-[auto_1fr] desk:gap-5">
        <div className="stack">
          {closed ? <Panel><h2>{b.status === 'rejected' ? `${first(ride.driver.name)} couldn’t take you` : 'This trip was cancelled'}</h2>{rider && <p><Link href="/">Find another ride</Link></p>}</Panel>
            : <><Progress booking={b.status} ride={ride.status} /><Live b={b} rider={rider} /></>}
          <Ticket ride={ride} link={false} fare={b.fare} unit={b.pay_status === 'paid' ? 'paid' : `for ${plural(b.seats, 'seat')}`} foot={rider ? undefined : `With ${b.rider.name}`} />
        </div>
        <div className="desk:col-start-2 desk:row-span-2"><Chat b={b} other={other} phone={phone} closed={closed} /></div>
        <div className="stack">
          {yes && (rider ? <Payment b={b} /> : <RideControls ride={ride} />)}
          {yes && ride.status === 'done' && <Link className="font-medium underline underline-offset-4" href={`/rate/${ride.id}/${rider ? ride.driver_id : b.rider_id}`}>Rate {other}</Link>}
          {!closed && ride.status !== 'done' && <Notifications why={`We’ll tell you when ${other} replies or the ride starts.`} />}
          {yes && ride.status !== 'done' && <Sos ride={ride.id} />}
          {rider && b.status === 'pending' && cancel('Cancel your request?', 'Cancel request')}
          {rider && yes && ride.status === 'open' && cancel('Cancel your seat?', 'Cancel my seat')}
        </div>
      </div>
    </Page>
  );
}

const minutes = (away: number) => { const n = Math.round((away / 1000 / 22) * 60); return n < 1 ? 'less than a minute' : plural(n, 'minute'); };

/** The trip on the map. Once the ride starts, the bike moves along it and we say how long it needs. */
function Live({ b, rider }: { b: Booking; rider: boolean }) {
  const { ride } = b, line = lineOf(ride), onRoad = b.status === 'accepted' && (ride.status === 'open' || ride.status === 'started');
  const { data } = useQuery({ queryKey: ['location', ride.id], enabled: onRoad, refetchInterval: 4000, queryFn: () => send(api.rides[':id'].location.$get({ param: { id: String(ride.id) } })) });
  const at = data?.location ?? null, state = data?.status ?? ride.status, client = useQueryClient();
  useEffect(() => { if (state !== ride.status) void client.invalidateQueries({ queryKey: ['trip'] }); }, [state, ride.status, client]); // the ride has moved on
  const pickup: Point | null = b.p_lat === null || b.p_lng === null ? null : { lat: b.p_lat, lng: b.p_lng };
  const pins: Pin[] = [...endsOf(ride), ...(pickup ? [{ ...pickup, kind: 'pickup' as const, title: `${first(b.rider.name)}: ${b.pickup}` }] : [])];

  const words = () => {
    if (state === 'done') return 'You’ve arrived.';
    if (state !== 'started') return [driveOf(ride), b.status === 'accepted' && 'You can follow the bike here once the ride starts'].filter(Boolean).map((t) => `${t}.`).join(' ');
    if (!at) return rider ? 'The ride has started. Waiting for the bike’s location.' : 'The ride has started. Share your location so your rider can see you.';
    const old = Math.round((Date.now() - parse(at.updated_at).getTime()) / 60_000);
    if (old >= 2) return `The bike was last seen here ${plural(old, 'minute')} ago.`;
    if (!line) return 'The bike is on its way.';
    const road = line.path ? decode(line.path) : [line.from, line.to], here = nearRoad(at, road), stop = pickup && nearRoad(pickup, road);
    if (pickup && stop && here.at < stop.at && metres(at, pickup) > 80) return `The bike reaches ${rider ? 'your' : 'the'} pickup in ${minutes(here.metres + along(road, here.at, stop.at) + stop.metres)}.`;
    const left = minutes(here.metres + along(road, here.at));
    return `${left.replace(/^l/, 'L')} to ${ride.destination}.`;
  };
  return (
    <div className="stack">
      {line && <MapView label={`Map from ${ride.origin} to ${ride.destination}`} lines={[line]} pins={pins} bike={state === 'started' ? at : null} bikeTitle={rider ? 'The bike' : 'You'} />}
      <p role="status" className="font-semibold">{words()}</p>
      {!rider && pickup && onRoad && <Directions to={pickup}>Go to pickup</Directions>}
      {!line && at && <OnMap at={at}>Open map</OnMap>}
    </div>
  );
}

function Chat({ b, other, phone, closed }: { b: Booking; other: string; phone: string; closed: boolean }) {
  const { user } = useMe(), { busy, run } = useAction(), [text, setText] = useState(''), list = useRef<HTMLDivElement>(null);
  const param = { id: String(b.id) };
  const { data } = useQuery({ queryKey: ['messages', b.id], refetchInterval: closed ? false : 3500, queryFn: () => send(api.bookings[':id'].messages.$get({ param })) });
  const messages = data?.messages, count = messages?.length ?? 0;
  useEffect(() => { if (count && list.current) list.current.scrollTop = list.current.scrollHeight; }, [count]);
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3"><h2>Chat with {other}</h2>{phone && <OutLink icon="call" href={`tel:${phone}`}>Call</OutLink>}</div>
      <div ref={list} aria-live="polite" className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto py-1">
        {messages?.length === 0 && <p className="text-soft">Say hi to {other}. Agree on a pickup spot and the fare.</p>}
        {messages?.map((m) => {
          const mine = m.sender_id === user.id, bare = m.offer !== null && m.body === `Proposed fare: ৳${m.offer}`;
          return (
            <div key={m.id} className={`max-w-[82%] rounded-2xl px-3.5 py-2 wrap-anywhere ${mine ? 'self-end rounded-br-sm bg-sky' : 'self-start rounded-bl-sm bg-mist'}`}>
              {bare ? (mine ? 'You offered' : `${first(m.sender)} offered`) : m.body}
              {m.offer !== null && <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[1.35rem] font-bold">{money(m.offer)}
                {m.accepted ? <span className="text-base"><Status of="accepted">Agreed</Status></span> : !mine && !closed && b.pay_status !== 'paid' && <ActionButton className="min-h-10!" done="Fare agreed" work={() => send(api.messages[':id'].accept.$post({ param: { id: String(m.id) } }))}>Accept</ActionButton>}
              </div>}
            </div>
          );
        })}
      </div>
      {closed ? <p className="text-soft">This chat is closed.</p> : <>
        <form className="grid grid-cols-[1fr_3rem] gap-2" onSubmit={(e) => { e.preventDefault(); const body = text.trim(); if (body) void run(async () => { await send(api.bookings[':id'].messages.$post({ param, json: { body } })); setText(''); }); }}>
          <input className="control" aria-label="Message" placeholder={`Message ${other}`} maxLength={500} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" aria-label="Send" icon="send" className="px-0!" disabled={busy} />
        </form>
        {b.pay_status !== 'paid' && <SheetButton look="plain" block title="Offer a fare" sheet={(close) => <Offer b={b} other={other} close={close} />}>Offer a different fare</SheetButton>}
      </>}
    </Panel>
  );
}

function Offer({ b, other, close }: { b: Booking; other: string; close: () => void }) {
  const [fare, setFare] = useState(b.fare);
  return <>
    <p>The fare changes only if {other} accepts.</p>
    <Stepper label="Total fare (৳)" value={fare} set={setFare} max={15_000} step={5} />
    <ActionButton block done="Offer sent" disabled={Number.isNaN(fare)} work={async () => { await send(api.bookings[':id'].messages.$post({ param: { id: String(b.id) }, json: { offer: fare } })); close(); }}>Send offer</ActionButton>
  </>;
}

const PAID_BY = { bkash: 'bKash', nagad: 'Nagad', cash: 'cash' };
function Payment({ b }: { b: Booking }) {
  if (b.pay_status === 'paid') return <Panel><h3>Paid</h3><p>By {PAID_BY[b.pay_method ?? 'cash']}{b.txn_id && `, transaction ${b.txn_id}`}.</p></Panel>;
  if (b.pay_method === 'cash') return <Panel><h3>Paying cash</h3><p>Give the driver {money(b.fare)}. They’ll mark it as paid.</p></Panel>;
  return (
    <Panel><h3>How will you pay?</h3>
      <div className="flex flex-wrap gap-2.5">{(['bkash', 'nagad', 'cash'] as const).map((method) => (
        <ActionButton key={method} look="plain" done={method === 'cash' ? 'You’re paying cash' : 'Payment recorded'} work={() => send(api.bookings[':id'].pay.$post({ param: { id: String(b.id) }, json: { method } }))}>{method === 'cash' ? 'Cash' : PAID_BY[method]}</ActionButton>
      ))}</div>
      <p className="text-soft">bKash and Nagad are a demo here. No real money moves.</p>
    </Panel>
  );
}

const Sos = ({ ride }: { ride: number }) => (
  <Panel className="bg-[#fff0ee]! shadow-[inset_0_0_0_1.5px_#f0c4bf]!"><h3>Feeling unsafe?</h3><p>In danger right now? Call 999 first. This sends the admins your name and location.</p>
    <ConfirmButton look="danger" block ask="Send an SOS?" text="The CampusCruise admins get your name, this ride and your location." yes="Send SOS now" done="SOS sent. In danger? Call 999." work={async () => {
      const at = await whereAmI(4000);
      await send(api.sos.$post({ json: { ride_id: ride, message: 'SOS from ride', ...at } }));
    }}>Send SOS</ConfirmButton>
  </Panel>
);
