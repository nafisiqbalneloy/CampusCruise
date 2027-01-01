'use client';
// Pieces for drivers: offering a ride, answering requests, getting paid, and the form to become a driver.
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { api, send } from '@/lib/api';
import { first, fromInput, money, plural, rated, toInput, when } from '@/lib/format';
import { PLACES, type Place } from '@/lib/places';
import type { Booking, Ride } from '@/server/db/schema';
import { Icon } from './icon';
import { MapView } from './map';
import { payText } from './pay';
import { Directions, driveOf, Verified } from './pieces';
import { PlaceField } from './places';
import { useMe, useSharing } from './providers';
import { ActionButton, Button, ButtonLink, Columns, Field, Form, Page, Panel, Sheet, Status, Stepper } from './ui';

/** Shows its page to approved drivers, and the form to everyone else. */
export const Drivers = ({ children }: { children: ReactNode }) => {
  const { vehicle } = useMe();
  return <Verified>{vehicle?.status === 'approved' ? children : <Apply />}</Verified>;
};

/** The driver's rides, with who asked for a seat. Picks up location sharing again if a ride is under way. */
export function useMyRides() {
  const { resume } = useSharing();
  const mine = useQuery({ queryKey: ['my rides'], refetchInterval: 6000, queryFn: () => send(api.my.rides.$get()) });
  const started = mine.data?.rides.find((r) => r.status === 'started')?.id;
  useEffect(() => { if (started) resume(started); }, [started, resume]);
  return mine;
}

export function OfferButton() {
  const [open, setOpen] = useState(false), close = () => setOpen(false);
  return <><Button icon="plus" onClick={() => setOpen(true)}>Offer a ride</Button>{open && <Sheet title="Offer a ride" close={close}><Offer close={close} /></Sheet>}</>;
}

const answer = (b: Booking, action: 'accept' | 'reject' | 'paid') => () => send(api.bookings[':id'].$patch({ param: { id: String(b.id) }, json: { action } }));

/** Someone who asked for a seat. On the dashboard it also says which ride. */
export function RequestCard({ b, ride, named }: { b: Booking; ride: Ride; named?: boolean }) {
  const yes = b.status === 'accepted', coming = ride.status === 'open' || ride.status === 'started';
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3"><h3>{b.rider.name}</h3>{named ? <strong className="text-[1.35rem]/none">{money(b.fare)}</strong> : <Status of={b.status} />}</div>
      {named && <p className="font-semibold">{ride.origin} to {ride.destination}, {when(ride.depart_at)}</p>}
      <p className="text-soft">{plural(b.seats, 'seat')}{!named && `, ${money(b.fare)}`}, {payText(b)}. Rider: {rated(b.rider.rating)}</p>
      {b.pickup && <p className="flex items-center gap-1.5"><Icon name="pin" />Pick up at {b.pickup}</p>}
      <div className="flex flex-wrap gap-2.5">
        {b.status === 'pending' && ride.status === 'open' && <><ActionButton done={`${first(b.rider.name)} is in`} work={answer(b, 'accept')}>Accept</ActionButton><ActionButton look="plain" done="Request declined" work={answer(b, 'reject')}>Decline</ActionButton></>}
        {yes && b.pay_status === 'unpaid' && <PaidButton b={b} />}
        {(yes || b.status === 'pending') && <ButtonLink look="plain" href={`/trip/${b.id}`}>Chat</ButtonLink>}
        {yes && coming && b.p_lat !== null && b.p_lng !== null && <Directions to={{ lat: b.p_lat, lng: b.p_lng }}>Go to pickup</Directions>}
        {yes && ride.status === 'done' && <ButtonLink look="plain" href={`/rate/${ride.id}/${b.rider_id}`}>Rate rider</ButtonLink>}
      </div>
    </Panel>
  );
}

const PaidButton = ({ b }: { b: Booking }) => <ActionButton look="navy" done={`${money(b.fare)} received`} work={answer(b, 'paid')}>I got the money</ActionButton>;
/** On a trip, for the driver. */
export const GotPaid = ({ b }: { b: Booking }) => (
  <Panel><h3>{money(b.fare)}, {payText(b)}</h3>{b.pay_status === 'unpaid' && <><p>Press this once the money is in your hand or your account.</p><PaidButton b={b} /></>}</Panel>
);

function Offer({ close }: { close: () => void }) {
  const [from, setFrom] = useState<Place | null>(null), [to, setTo] = useState<Place>(PLACES[0] as Place), [seats, setSeats] = useState(1), [own, setOwn] = useState<number | null>(null);
  const [soon] = useState(() => toInput(new Date(Math.ceil((Date.now() + 36e5) / 9e5) * 9e5)));
  const road = useQuery({
    queryKey: ['road', from, to], enabled: from !== null, staleTime: Number.POSITIVE_INFINITY,
    queryFn: () => send(api.road.$get({ query: { from_lat: String(from?.lat), from_lng: String(from?.lng), to_lat: String(to.lat), to_lng: String(to.lng) } })),
  });
  const way = road.data?.road, fare = own ?? way?.fare ?? 50; // the fair fare, until the driver sets their own
  return (
    <Form submit="Post ride" done="Ride posted" work={async ({ depart = '', note = '' }) => {
      if (!from) throw new Error('Choose where you’re leaving from.');
      await send(api.rides.$post({ json: { origin: from.name, destination: to.name, o_lat: from.lat, o_lng: from.lng, d_lat: to.lat, d_lng: to.lng, depart_at: fromInput(depart), seats, fare, note } }));
      close();
    }}>
      <PlaceField label="From" hint="Choose a place" value={from} change={setFrom} />
      <PlaceField label="To" hint="Choose a place" value={to} change={setTo} />
      <MapView label="The road" className="h-44" lines={from && way ? [{ path: way.path, from, to }] : []} pins={[...(from ? [{ lat: from.lat, lng: from.lng, kind: 'start' as const, title: from.name }] : []), { lat: to.lat, lng: to.lng, kind: 'end', title: to.name }]} />
      <p role="status" className="font-semibold">{way ? `${driveOf(way)}. Fair fare: around ${money(way.fare)}.` : road.error ? road.error.message : from ? 'Finding the road…' : 'Pick both places to see the road and a fair fare.'}</p>
      <Field label="Leaving at" name="depart" type="datetime-local" required min={toInput(new Date())} defaultValue={soon} />
      <div className="grid grid-cols-2 gap-3"><Stepper label="Seats" value={seats} set={setSeats} min={1} max={3} /><Stepper label="Fare per seat (৳)" value={fare} set={setOwn} step={5} /></div>
      <Field label="Note for riders (optional)" name="note" placeholder="Main gate, spare helmet" maxLength={200} />
    </Form>
  );
}

function Apply() {
  const { vehicle: v } = useMe();
  return (
    <Page><Columns>
      <div className="stack"><h1>Got a bike? Take someone along.</h1><p>Tell us about your bike and licence. An admin checks them, then you can post rides and set your own fare.</p>
        {v && <p className="rounded-[0.3rem_0.7rem_0.7rem_0.3rem] border-l-[0.35rem] border-lamp bg-[#fff3dc] px-4 py-3">{v.status === 'pending' ? 'We have your details. An admin is checking them now.' : 'Your details didn’t check out. Fix them and send again.'}</p>}</div>
      <Panel><Form submit={v ? 'Send again' : 'Send to the admins'} done="Sent to the admins" work={({ model = '', plate = '', license_no = '' }) => send(api.driver.apply.$post({ json: { model, plate, license_no } }))}>
        <Field label="Bike" name="model" placeholder="Yamaha R15" defaultValue={v?.model} maxLength={60} required />
        <Field label="Number plate" name="plate" placeholder="DHAKA-METRO-LA-0000" defaultValue={v?.plate} maxLength={30} required />
        <Field label="Driving licence number" name="license_no" defaultValue={v?.license_no} maxLength={40} required />
      </Form></Panel>
    </Columns></Page>
  );
}
