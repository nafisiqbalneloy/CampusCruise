'use client';
// For drivers: your rides, a new ride, or the form to become a driver.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { MapView } from '@/components/map';
import { driveOf, RideControls, Ticket, TicketFoot, Tickets, Verified } from '@/components/pieces';
import { PlaceField } from '@/components/places';
import { useMe, useSharing } from '@/components/providers';
import { Button, ButtonLink, Columns, Empty, Field, Form, Page, Panel, Ready, Sheet, Stepper, statusText } from '@/components/ui';
import { api, send } from '@/lib/api';
import { fromInput, money, plural, toInput } from '@/lib/format';
import { PLACES, type Place } from '@/lib/places';

export default function DrivePage() {
  const { vehicle } = useMe();
  return <Verified>{vehicle?.status === 'approved' ? <MyRides /> : <Apply />}</Verified>;
}

function MyRides() {
  const [offering, setOffering] = useState(false), { resume } = useSharing();
  const mine = useQuery({ queryKey: ['my rides'], refetchInterval: 10_000, queryFn: () => send(api.my.rides.$get()) });
  const started = mine.data?.rides.find((r) => r.status === 'started')?.id;
  useEffect(() => { if (started) resume(started); }, [started, resume]);
  return <Ready of={mine}>{({ rides }) => {
    const row = (r: (typeof rides)[number]) => {
      const n = r.bookings.filter((b) => b.status === 'pending').length, active = r.status === 'open' || r.status === 'started';
      return (
        <div key={r.id}><Ticket ride={r} foot={r.status === 'open' ? (n ? plural(n, 'new request') : 'No new requests') : statusText(r.status)} />
          {active && <TicketFoot>{n > 0 && <ButtonLink block href={`/ride/${r.id}`}>See {plural(n, 'request')}</ButtonLink>}<RideControls ride={r} /></TicketFoot>}</div>
      );
    };
    const live = rides.filter((r) => r.status === 'open' || r.status === 'started').reverse(), past = rides.filter((r) => !live.includes(r));
    return (
      <Page>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><h1>Your rides</h1><Button icon="plus" onClick={() => setOffering(true)}>Offer a ride</Button></div>
        {live.length ? <Tickets>{live.map(row)}</Tickets> : <Empty text="Going to campus? Take someone along and split the cost." />}
        {past.length > 0 && <><h2 className="mt-8 mb-3.5">Earlier</h2><Tickets>{past.map(row)}</Tickets></>}
        {offering && <Sheet title="Offer a ride" close={() => setOffering(false)}><Offer close={() => setOffering(false)} /></Sheet>}
      </Page>
    );
  }}</Ready>;
}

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
