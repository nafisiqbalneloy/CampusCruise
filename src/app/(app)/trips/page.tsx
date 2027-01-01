'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Ticket, TicketFoot, Tickets, Verified } from '@/components/pieces';
import { useMe } from '@/components/providers';
import { ButtonLink, Empty, Page, Ready, Status } from '@/components/ui';
import { api, send } from '@/lib/api';
import type { Booking } from '@/server/db/schema';

export default function TripsPage() {
  const { user } = useMe();
  const trips = useQuery({ queryKey: ['trips'], enabled: user.status === 'approved', refetchInterval: 10_000, queryFn: () => send(api.my.bookings.$get()) });
  return <Verified><Ready of={trips}>{({ bookings, rated }) => {
    const live = (b: Booking) => ['pending', 'accepted'].includes(b.status) && !['done', 'cancelled'].includes(b.ride.status);
    const row = (b: Booking) => {
      const r = b.ride, off = b.status === 'cancelled' || b.status === 'rejected';
      const unrated = r.status === 'done' && b.status === 'accepted' && !rated.some((x) => x.ride_id === r.id && x.to_id === r.driver_id);
      return (
        <div key={b.id}><Ticket ride={r} link={false} fare={b.fare} unit={b.pay_status === 'paid' ? 'paid' : 'to pay'} />
          <TicketFoot><div className="flex flex-wrap items-center justify-between gap-2.5"><Status of={off || r.status === 'open' ? b.status : r.status} />
            <div className="flex flex-wrap gap-2.5">{unrated && <ButtonLink href={`/rate/${r.id}/${r.driver_id}`}>Rate driver</ButtonLink>}{!off && <ButtonLink look={live(b) ? 'solid' : 'plain'} href={`/trip/${b.id}`}>Open trip</ButtonLink>}</div>
          </div></TicketFoot></div>
      );
    };
    const now = bookings.filter(live), past = bookings.filter((b) => !live(b));
    return (
      <Page><h1 className="mb-5">My trips</h1>
        {!bookings.length ? <Empty text="You haven’t asked for a ride yet."><ButtonLink href="/">Find a ride</ButtonLink></Empty> : <>
          {now.length ? <Tickets>{now.map(row)}</Tickets> : <p className="text-soft">Nothing coming up. <Link href="/">Find a ride</Link></p>}
          {past.length > 0 && <><h2 className="mt-8 mb-3.5">Earlier</h2><Tickets>{past.map(row)}</Tickets></>}
        </>}
      </Page>
    );
  }}</Ready></Verified>;
}
