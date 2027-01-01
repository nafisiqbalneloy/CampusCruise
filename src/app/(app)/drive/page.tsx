'use client';
// The driver's first page: who is asking, what's next, and today's money.
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Drivers, OfferButton, RequestCard, useMyRides } from '@/components/driving';
import { Notifications, RideControls, Ticket, TicketFoot } from '@/components/pieces';
import { useMe } from '@/components/providers';
import { Columns, Ready } from '@/components/ui';
import { api, send } from '@/lib/api';
import { first, money, plural } from '@/lib/format';

export default function DrivePage() { return <Drivers><Dashboard /></Drivers>; }

const Figure = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="border-t-2 border-navy/20 pt-2.5"><dt>{name}</dt><dd className="text-[1.45rem]/[1.2] font-bold">{children}</dd></div>
);

function Dashboard() {
  const { user, rating } = useMe(), mine = useMyRides();
  const { data: earned } = useQuery({ queryKey: ['earnings'], queryFn: () => send(api.my.earnings.$get()) });
  const sum = (n?: number) => (n === undefined ? '…' : money(n));
  return <Ready of={mine}>{({ rides }) => {
    const live = rides.filter((r) => r.status === 'open' || r.status === 'started').reverse().sort((a, b) => Number(b.status === 'started') - Number(a.status === 'started'));
    const asking = live.filter((r) => r.status === 'open').flatMap((ride) => ride.bookings.filter((b) => b.status === 'pending').map((b) => ({ b, ride }))), [next, ...later] = live;
    return <>
      <section className="bg-sky">
        <div className="wrap grid gap-5 pt-4 pb-6 desk:grid-cols-[1fr_1.35fr] desk:items-end desk:gap-12 desk:pt-8 desk:pb-8">
          <div><h1>{asking.length ? `${plural(asking.length, 'student')} ${asking.length === 1 ? 'wants' : 'want'} a seat` : `Ready to ride, ${first(user.name)}?`}</h1><div className="mt-4"><OfferButton /></div></div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3.5 desk:grid-cols-4 desk:gap-x-4">
            <Figure name="Earned today">{sum(earned?.today)}</Figure>
            <Figure name="Last 7 days">{sum(earned?.week)}</Figure>
            <Figure name="To collect">{sum(earned?.due)}</Figure>
            <Figure name="Your rating">{rating.n ? `${rating.avg} ★` : 'None yet'}</Figure>
          </dl>
        </div>
        <div className="road h-[1.1rem]" />
      </section>
      <div className="wrap pt-6 pb-8"><Columns>
        <section className="stack"><h2>Seat requests</h2>
          {asking.length ? asking.map(({ b, ride }) => <RequestCard key={b.id} b={b} ride={ride} named />) : <p className="text-soft">{live.length ? 'Nobody is waiting for an answer. New requests show up here.' : 'Offer a ride, and requests show up here.'}</p>}
          <Notifications why="We’ll tell you when someone asks for a seat." />
        </section>
        <section className="stack"><h2>{next?.status === 'started' ? 'On the road now' : 'Your next ride'}</h2>
          {next ? <div><Ticket ride={next} foot={`${plural(next.bookings.filter((b) => b.status === 'accepted').length, 'rider')} confirmed`} /><TicketFoot><RideControls ride={next} /></TicketFoot></div> : <p className="text-soft">You have no rides coming up.</p>}
          <p><Link href="/drive/rides">{later.length ? `${later.length} more coming up. See all rides` : 'See all rides'}</Link></p>
        </section>
      </Columns></div>
    </>;
  }}</Ready>;
}
