'use client';
// One ride. Riders ask for a seat; its driver sees who wants to come.
import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';
import { MapView, type Pin } from '@/components/map';
import { atEnd, atStart, Directions, endsOf, lineOf, Notifications, ReportButton, RideControls, Ticket, Verified } from '@/components/pieces';
import { PlacePicker } from '@/components/places';
import { useMe, useSharing } from '@/components/providers';
import { ActionButton, Back, Button, ButtonLink, Columns, Page, Panel, Ready, Status, Stepper } from '@/components/ui';
import { api, send } from '@/lib/api';
import { first, money, plural, rated } from '@/lib/format';
import { decode, metres, nearRoad } from '@/lib/geo';
import type { Place } from '@/lib/places';
import { useSearch } from '@/lib/search';
import type { Booking, Ride } from '@/server/db/schema';

export default function RidePage() {
  const { id } = useParams<{ id: string }>(), { user } = useMe();
  const ride = useQuery({ queryKey: ['ride', id], enabled: user.status === 'approved', refetchInterval: 8000, queryFn: () => send(api.rides[':id'].$get({ param: { id } })) });
  return <Verified><Ready of={ride}>{(d) => (d.ride.driver_id === user.id ? <MyRide ride={d.ride} bookings={d.bookings} /> : <SomeonesRide ride={d.ride} booking={d.booking} />)}</Ready></Verified>;
}

const pickupPin = (b: Booking): Pin[] => (b.p_lat === null || b.p_lng === null ? [] : [{ lat: b.p_lat, lng: b.p_lng, kind: 'pickup', title: `${first(b.rider.name)}: ${b.pickup}` }]);
const alive = (b: Booking) => b.status === 'pending' || b.status === 'accepted';
const coming = (r: Ride) => r.status === 'open' || r.status === 'started';
const RideMap = ({ ride, pickups }: { ride: Ride; pickups: Pin[] }) => {
  const line = lineOf(ride);
  return line && <MapView label={`Map from ${ride.origin} to ${ride.destination}`} lines={[line]} pins={[...endsOf(ride), ...pickups]} />;
};

function MyRide({ ride, bookings }: { ride: Ride; bookings: Booking[] }) {
  const { resume } = useSharing(), end = atEnd(ride);
  useEffect(() => { if (ride.status === 'started') resume(ride.id); }, [ride.status, ride.id, resume]);
  return (
    <Page><Back href="/drive">Your rides</Back>
      <Columns>
        <div className="stack">
          <RideMap ride={ride} pickups={bookings.filter(alive).flatMap(pickupPin)} />
          <Ticket ride={ride} link={false} />
          <RideControls ride={ride} />
          {coming(ride) && end && <Directions to={end}>Directions to {ride.destination}</Directions>}
        </div>
        <div className="stack">
          {ride.status === 'open' && <Notifications why="We’ll tell you when someone asks for a seat." />}
          <h2>Who wants to ride</h2>
          {bookings.length ? bookings.map((b) => <Request key={b.id} b={b} ride={ride} />) : <p className="text-soft">No requests yet. You’ll see them here.</p>}
        </div>
      </Columns>
    </Page>
  );
}

function Request({ b, ride }: { b: Booking; ride: Ride }) {
  const act = (action: 'accept' | 'reject' | 'cash_received') => () => send(api.bookings[':id'].$patch({ param: { id: String(b.id) }, json: { action } }));
  const paid = b.pay_status === 'paid' ? `paid by ${b.pay_method}` : b.pay_method === 'cash' ? 'paying cash' : 'not paid yet', yes = b.status === 'accepted';
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3"><h3>{b.rider.name}</h3><Status of={b.status} /></div>
      <p className="text-soft">{plural(b.seats, 'seat')}, {money(b.fare)}, {paid}. Rider: {rated(b.rider.rating)}</p>
      {b.pickup && <p className="flex items-center gap-1.5"><Icon name="pin" />Pick up at {b.pickup}</p>}
      <div className="flex flex-wrap gap-2.5">
        {b.status === 'pending' && ride.status === 'open' && <><ActionButton done={`${first(b.rider.name)} is in`} work={act('accept')}>Accept</ActionButton><ActionButton look="plain" done="Request declined" work={act('reject')}>Decline</ActionButton></>}
        {yes && b.pay_method === 'cash' && b.pay_status === 'unpaid' && <ActionButton done="Marked as paid" work={act('cash_received')}>I got the cash</ActionButton>}
        {alive(b) && <ButtonLink look="plain" href={`/trip/${b.id}`}>Chat</ButtonLink>}
        {yes && coming(ride) && b.p_lat !== null && b.p_lng !== null && <Directions to={{ lat: b.p_lat, lng: b.p_lng }}>Go to pickup</Directions>}
        {yes && ride.status === 'done' && <ButtonLink look="plain" href={`/rate/${ride.id}/${b.rider_id}`}>Rate rider</ButtonLink>}
      </div>
    </Panel>
  );
}

function SomeonesRide({ ride, booking }: { ride: Ride; booking: Booking | null }) {
  const [{ from }] = useSearch(), start = atStart(ride), end = atEnd(ride), asked = booking && alive(booking);
  const road = ride.path ? decode(ride.path) : start && end ? [start, end] : null;
  // You start with the place you searched from, if the bike passes it; otherwise the ride's own start.
  const [pickup, setPickup] = useState<Place | null>(() => (!start || !road ? null : from && nearRoad(from, road).metres <= 1500 ? from : { ...start, name: ride.origin, area: '' }));
  const chosen: Pin[] = pickup && start && metres(pickup, start) > 50 ? [{ lat: pickup.lat, lng: pickup.lng, kind: 'pickup', title: pickup.name }] : [];
  return (
    <Page><Back href="/">All rides</Back>
      <Columns>
        <div className="stack">
          <RideMap ride={ride} pickups={asked ? pickupPin(booking) : chosen} />
          <Ticket ride={ride} link={false} />
          <Panel className="max-desk:hidden"><About ride={ride} /></Panel>
        </div>
        <div className="stack">
          <Panel>
            {asked ? <>
              <div className="flex items-center justify-between gap-3"><h2>Your request</h2><Status of={booking.status} /></div>
              <ButtonLink block href={`/trip/${booking.id}`}>{booking.status === 'accepted' ? 'Open trip' : `Chat with ${first(ride.driver.name)}`}</ButtonLink>
            </> : ride.status === 'open' && ride.seats_left > 0
              ? <Ask ride={ride} pickup={pickup} setPickup={setPickup} />
              : <><h2>{ride.status === 'open' ? 'This ride is full' : 'This ride is closed'}</h2><ButtonLink look="plain" block href="/">Find another ride</ButtonLink></>}
          </Panel>
          <Panel className="desk:hidden"><About ride={ride} /></Panel>
        </div>
      </Columns>
    </Page>
  );
}

const About = ({ ride }: { ride: Ride }) => <>
  <h3>About this ride</h3>
  {ride.note && <p>{ride.note}</p>}
  {ride.vehicle && <p>Look for a {ride.vehicle.model}, plate {ride.vehicle.plate}.</p>}
  <ReportButton person={ride.driver} ride={ride.id} />
</>;

function Ask({ ride, pickup, setPickup }: { ride: Ride; pickup: Place | null; setPickup: (p: Place) => void }) {
  const router = useRouter(), [seats, setSeats] = useState(1), [picking, setPicking] = useState(false), line = lineOf(ride);
  return <>
    <h2>Ask for a seat</h2>
    <p>{first(ride.driver.name)} sees your request and says yes or no. You can talk about the fare in chat.</p>
    {pickup && line && <div className="flex items-center justify-between gap-3 rounded-control bg-mist px-3.5 py-3">
      <p className="min-w-0 wrap-anywhere"><span className="block text-soft">Pick me up at</span><b>{pickup.name}</b></p>
      <Button look="plain" onClick={() => setPicking(true)}>Change</Button>
      {picking && <PlacePicker title="Where should they pick you up?" start={pickup} road={line} choose={setPickup} close={() => setPicking(false)} />}
    </div>}
    <Stepper label="Seats" value={seats} set={setSeats} min={1} max={Math.min(3, ride.seats_left)} />
    <ActionButton block done="Request sent" work={async () => {
      const { booking } = await send(api.rides[':id'].bookings.$post({ param: { id: String(ride.id) }, json: { seats, ...(pickup && { pickup: pickup.name, p_lat: pickup.lat, p_lng: pickup.lng }) } }));
      router.push(`/trip/${booking.id}`);
    }}>Send request</ActionButton>
  </>;
}
