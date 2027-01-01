'use client';
// How a rider pays their driver.
import { api, send } from '@/lib/api';
import { first, money } from '@/lib/format';
import type { Booking } from '@/server/db/schema';
import { useMe } from './providers';
import { Panel, useAction } from './ui';

export const PAY = { cash: 'Cash', bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket' } as const;
export type PayMethod = keyof typeof PAY;
export const payText = (b: Pick<Booking, 'pay_method' | 'pay_status'>) => {
  const how = b.pay_method && (b.pay_method === 'cash' ? 'cash' : PAY[b.pay_method]);
  return b.pay_status === 'paid' ? `paid${how ? ` by ${how}` : ''}` : how ? `paying by ${how}` : 'not paid yet';
};

function Choice({ value, save, done }: { value: PayMethod | null; save: (m: PayMethod) => Promise<unknown>; done: (m: PayMethod) => string }) {
  const { busy, run } = useAction();
  return (
    <fieldset className="grid grid-cols-2 gap-2.5" disabled={busy}><legend className="sr-only">How you pay</legend>
      {(Object.keys(PAY) as PayMethod[]).map((m) => (
        <button key={m} type="button" aria-pressed={value === m} onClick={() => run(() => save(m), done(m))}
          className="flex min-h-13 items-center gap-2.5 rounded-control bg-white px-3.5 text-left text-lg font-bold shadow-[inset_0_0_0_2px_var(--color-line)] before:size-5 before:shrink-0 before:rounded-full before:border-2 before:border-line hover:bg-mist aria-pressed:bg-sky aria-pressed:shadow-[inset_0_0_0_2px_var(--color-navy)] aria-pressed:before:border-[0.36rem] aria-pressed:before:border-navy aria-pressed:before:bg-white">{PAY[m]}</button>
      ))}
    </fieldset>
  );
}

/** On the profile: what to fill in for every new trip. */
export function UsualPayment() {
  const { user } = useMe();
  return (
    <Panel><h2>Payment</h2><p>How do you usually pay your driver? You can change it on each trip.</p>
      <Choice value={user.pay_with} save={(method) => send(api.me.pay.$put({ json: { method } }))} done={(m) => `You usually pay by ${m === 'cash' ? 'cash' : PAY[m]}`} />
      <p className="text-soft">You pay the driver directly. Paying inside the app comes later.</p>
    </Panel>
  );
}

/** On a trip: what to pay, how, and whether the driver has it. */
export function Payment({ b }: { b: Booking }) {
  const driver = first(b.ride.driver.name), m = b.pay_method;
  if (b.pay_status === 'paid') return <Panel><h3>{money(b.fare)} {payText(b)}</h3><p>{driver} has your payment.</p></Panel>;
  return (
    <Panel><h3>Pay {driver} {money(b.fare)}</h3>
      <Choice value={m} save={(method) => send(api.bookings[':id'].pay.$post({ param: { id: String(b.id) }, json: { method } }))} done={(x) => (x === 'cash' ? 'You’re paying cash' : `You’re paying by ${PAY[x]}`)} />
      {m && <p>{m === 'cash' ? `Give ${driver} the money when you arrive.` : `Ask ${driver} in chat which number to use, then send the money from your own ${PAY[m]} app.`} {driver} marks it as paid.</p>}
    </Panel>
  );
}
