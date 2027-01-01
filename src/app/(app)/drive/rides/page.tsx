'use client';
// Every ride the driver has posted.
import { Drivers, OfferButton, useMyRides } from '@/components/driving';
import { RideControls, Ticket, TicketFoot, Tickets } from '@/components/pieces';
import { ButtonLink, Empty, Page, Ready, statusText } from '@/components/ui';
import { plural } from '@/lib/format';

export default function RidesPage() { return <Drivers><Rides /></Drivers>; }

function Rides() {
  const mine = useMyRides();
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
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><h1>Your rides</h1><OfferButton /></div>
        {live.length ? <Tickets>{live.map(row)}</Tickets> : <Empty text="Going to campus? Take someone along and split the cost." />}
        {past.length > 0 && <><h2 className="mt-8 mb-3.5">Earlier</h2><Tickets>{past.map(row)}</Tickets></>}
      </Page>
    );
  }}</Ready>;
}
