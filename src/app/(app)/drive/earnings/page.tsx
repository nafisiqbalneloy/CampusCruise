'use client';
// What the driver has earned, day by day, and who still has to pay.
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Drivers } from '@/components/driving';
import { payText } from '@/components/pay';
import { Columns, Empty, Page, Panel, Ready } from '@/components/ui';
import { api, send } from '@/lib/api';
import { day, money, parse } from '@/lib/format';

export default function EarningsPage() { return <Drivers><Earnings /></Drivers>; }

function Earnings() {
  const earned = useQuery({ queryKey: ['earnings'], refetchInterval: 30_000, queryFn: () => send(api.my.earnings.$get()) });
  return <Ready of={earned}>{({ week, month, total, due, days, trips }) => {
    const most = Math.max(...days.map((d) => d.amount), 1), name = (d: string, form: 'short' | 'long') => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: form, timeZone: 'UTC' });
    return (
      <Page><h1 className="mb-5">Earnings</h1>
        {!trips.length ? <Empty text="Finish a ride and what you earned shows up here." /> : <Columns>
          <div className="stack">
            <Panel>
              <h2>{money(week)} in the last 7 days</h2>
              <ol className="grid h-52 grid-cols-7 gap-2 pt-2">{days.map((d, i) => (
                <li key={d.day} className="flex flex-col justify-end text-center">
                  <span className="text-base/tight font-semibold">{d.amount > 0 && money(d.amount)}</span>
                  <span aria-hidden="true" className={`mt-1 rounded-t-md ${i === 6 ? 'bg-red' : 'bg-navy'}`} style={{ height: d.amount ? `${Math.max(6, (d.amount / most) * 70)}%` : '3px' }} />
                  <span className={`pt-1.5 text-base/tight ${i === 6 ? 'font-bold' : 'text-soft'}`}><span className="sr-only">{name(d.day, 'long')}{d.amount ? '' : ', nothing'}</span><span aria-hidden="true">{i === 6 ? 'Today' : name(d.day, 'short')}</span></span>
                </li>
              ))}</ol>
            </Panel>
            <Panel><dl className="grid gap-2.5 [&_dd]:text-xl [&_dd]:font-bold [&_div]:flex [&_div]:items-baseline [&_div]:justify-between">
              <div><dt>This month</dt><dd>{money(month)}</dd></div><div><dt>Since you started</dt><dd>{money(total)}</dd></div><div><dt>Still to collect</dt><dd className={due ? 'text-alert' : ''}>{money(due)}</dd></div>
            </dl></Panel>
          </div>
          <Panel><h2>Finished trips</h2>
            <ul className="-my-1">{trips.map((t) => (
              <li key={t.id} className="border-t-2 border-mist first:border-0">
                <Link href={`/ride/${t.ride_id}`} className="flex items-center justify-between gap-4 py-3 hover:underline">
                  <span className="min-w-0"><strong className="block">{t.rider}</strong><span className="block text-base text-soft wrap-anywhere">{t.origin} to {t.destination}, {day(parse(t.depart_at))}</span></span>
                  <span className="shrink-0 text-right"><strong className="block text-xl">{money(t.fare)}</strong><span className={`block text-base ${t.pay_status === 'paid' ? 'text-go' : 'font-semibold text-alert'}`}>{t.pay_status === 'paid' ? payText(t) : 'not paid yet'}</span></span>
                </Link>
              </li>
            ))}</ul>
          </Panel>
        </Columns>}
      </Page>
    );
  }}</Ready>;
}
