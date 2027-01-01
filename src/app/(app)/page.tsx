'use client';
// Find a ride: say where, and see who is going past.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { MapView, type Pin } from '@/components/map';
import { atStart, driveOf, lineOf, Ticket, Tickets, Verified } from '@/components/pieces';
import { PlaceField } from '@/components/places';
import { useMe } from '@/components/providers';
import { Button, ButtonLink, Empty, Loading } from '@/components/ui';
import { api, send } from '@/lib/api';
import { first, isoDay, money, plural } from '@/lib/format';
import { decode, metres } from '@/lib/geo';
import { NOTHING, useSearch } from '@/lib/search';
import Link from 'next/link';

export default function FindPage() { return <Verified><Find /></Verified>; }

function Find() {
  const { user } = useMe(), router = useRouter(), results = useRef<HTMLDivElement>(null);
  const [search, set] = useSearch(), { from, to, date, max_fare } = search;
  const [other, setOther] = useState(false);
  const points = { ...(from && { from_lat: String(from.lat), from_lng: String(from.lng) }), ...(to && { to_lat: String(to.lat), to_lng: String(to.lng) }) };
  const rides = useQuery({
    queryKey: ['rides', search], placeholderData: keepPreviousData, refetchInterval: 30_000,
    queryFn: () => send(api.rides.$get({ query: { ...(from && { from: from.name }), ...(to && { to: to.name }), ...(date && { date }), ...(max_fare && { max_fare }), ...points } })),
  });
  const fits = useQuery({ queryKey: ['recommended'], queryFn: () => send(api.rides.recommended.$get()) });
  const road = useQuery({
    queryKey: ['road', from, to], enabled: Boolean(from && to), staleTime: Number.POSITIVE_INFINITY,
    queryFn: () => send(api.road.$get({ query: { from_lat: String(from?.lat), from_lng: String(from?.lng), to_lat: String(to?.lat), to_lng: String(to?.lng) } })),
  });

  const filtered = Boolean(from || to || date || max_fare), all = rides.data?.rides ?? [], mine = filtered ? [] : fits.data?.rides ?? [];
  const rest = all.filter((r) => !mine.some((m) => m.id === r.id));
  const today = isoDay(new Date()), tomorrow = isoDay(new Date(Date.now() + 864e5)), custom = other || (date !== '' && date !== today && date !== tomorrow);
  const day = (text: string, on: boolean, act: () => void) => (
    <button key={text} type="button" aria-pressed={on} onClick={act} className="min-h-10.5 rounded-full bg-white px-3.5 font-medium hover:bg-mist aria-pressed:bg-navy aria-pressed:text-white">{text}</button>
  );
  const pins: Pin[] = [...(from ? [{ lat: from.lat, lng: from.lng, kind: 'start' as const, title: from.name }] : []), ...(to ? [{ lat: to.lat, lng: to.lng, kind: 'end' as const, title: to.name }] : [])];
  const lines = from && to ? (road.data ? [{ path: road.data.road.path, from, to }] : []) : all.flatMap((r) => { const line = lineOf(r); return line ? [{ ...line, faint: true }] : []; });
  const tags = all.flatMap((r) => {
    // With a start chosen, the tag sits where you would get on.
    const on = from && r.path ? decode(r.path).reduce((a, b) => (metres(from, b) < metres(from, a) ? b : a)) : atStart(r);
    return on ? [{ ...on, text: money(r.fare), open: () => router.push(`/ride/${r.id}`) }] : [];
  });

  return <>
    <section className="bg-sky pt-5 desk:pt-8">
      <div className="wrap grid gap-5 desk:grid-cols-[1fr_1.15fr] desk:items-start desk:gap-12">
        <h1 className="desk:text-[4rem]"><span className="whitespace-nowrap">Where to,</span> {first(user.name)}?</h1>
        <div className="grid gap-2.5">
          <div className="fromto">
            <PlaceField bare label="From" hint="Where are you?" value={from} change={(p) => set({ from: p })} />
            <div className="border-t-2 border-sky"><PlaceField bare label="To" hint="Where are you going?" value={to} change={(p) => set({ to: p })} /></div>
            <button type="button" aria-label="Swap from and to" onClick={() => set({ from: to, to: from })} className="absolute top-1/2 right-3 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-navy text-white hover:bg-navy-deep"><Icon name="swap" /></button>
          </div>
          <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">Day</legend>
            {day('Any day', !date && !custom, () => { setOther(false); set({ date: '' }); })}
            {day('Today', date === today && !other, () => { setOther(false); set({ date: today }); })}
            {day('Tomorrow', date === tomorrow && !other, () => { setOther(false); set({ date: tomorrow }); })}
            {day('Date', custom, () => setOther(true))}
          </fieldset>
          {custom && <input type="date" aria-label="Date" className="control" min={today} value={date} onChange={(e) => set({ date: e.target.value })} />}
          <div className="grid grid-cols-2 gap-3">
            <select aria-label="Highest fare" className="control" value={max_fare} onChange={(e) => set({ max_fare: e.target.value })}>
              <option value="">Any fare</option>{[30, 50, 70, 100].map((n) => <option key={n} value={n}>Up to ৳{n}</option>)}
            </select>
            <Button onClick={() => { void rides.refetch(); results.current?.scrollIntoView({ behavior: 'smooth' }); }}>Find rides</Button>
          </div>
        </div>
      </div>
      <div className="road pointer-events-none h-[5.6rem] desk:-mt-18 desk:h-30"><img src="/scooter.svg" alt="" className="left-4 h-[4.7rem] desk:left-[max(1rem,calc(50%-31rem))] desk:h-[6.6rem]" /></div>
    </section>

    <div ref={results} className="wrap grid scroll-mt-16 gap-x-6 gap-y-6 pt-5 pb-8 *:min-w-0 desk:grid-cols-[1fr_1.05fr] desk:items-start desk:pt-8">
      <div className="desk:sticky desk:top-21 desk:col-start-2 desk:row-start-1">
        <MapView label="Map of rides" className="h-68 desk:h-[min(34rem,calc(100dvh-9rem))]" lines={lines} pins={pins} tags={tags} />
        {road.data && from && to && <p role="status" className="mt-2.5 font-semibold">{driveOf(road.data.road)} by bike. Fair fare: around {money(road.data.road.fare)}.</p>}
      </div>
      <div className="stack desk:col-start-1 desk:row-start-1">
        {mine.length > 0 && <><h2>Fits your classes</h2><Tickets one>{mine.map((r) => <Ticket key={r.id} ride={r} />)}</Tickets></>}
        {!filtered && fits.data?.noClasses && <p>Add your class times and we’ll pick out rides that fit. <Link href="/profile">Add class times</Link></p>}
        {rides.isPending ? <Loading /> : rides.error && !rides.data ? <Empty text={rides.error.message} /> : <>
          {(rest.length > 0 || filtered) && <h2 className={mine.length ? 'pt-4' : ''}>{filtered ? `${plural(all.length, 'ride')} found` : 'Rides leaving soon'}</h2>}
          <Tickets one>{rest.map((r) => <Ticket key={r.id} ride={r} />)}</Tickets>
          {!all.length && (filtered
            ? <Empty text="No ride passes there yet. Try another day or a nearby place."><Button look="plain" onClick={() => { setOther(false); set(NOTHING); }}>Show all rides</Button></Empty>
            : <Empty text="No rides posted right now. Got a bike?"><ButtonLink href="/drive">Offer a ride</ButtonLink></Empty>)}
        </>}
      </div>
    </div>
  </>;
}
