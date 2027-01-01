'use client';
import { useState } from 'react';
import { UsualPayment } from '@/components/pay';
import { LogOut, Notifications } from '@/components/pieces';
import { useMe, useMode } from '@/components/providers';
import { ActionButton, Button, ButtonLink, Columns, Field, Form, Page, Panel } from '@/components/ui';
import { api, send } from '@/lib/api';
import { initials, rated } from '@/lib/format';
import { PLACES } from '@/lib/places';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STAMP = { approved: ['text-go', 'Verified'], pending: ['text-wait', 'Waiting'], rejected: ['text-alert', 'Not verified'], banned: ['text-alert', 'Banned'] } as const;

export default function ProfilePage() {
  const { user, vehicle, rating } = useMe(), [color, stamp] = STAMP[user.status], verified = user.status === 'approved', { mode, drives } = useMode(), driving = mode === 'drive';
  return (
    <Page><Columns>
      <div className="stack">
        <section aria-label="Your student card" className="relative overflow-hidden rounded-card bg-white">
          <div className="bg-navy px-[1.1rem] py-3"><img src="/wordmark.svg" alt="" className="h-[1.9rem] brightness-0 invert" /></div>
          <div className="grid grid-cols-[auto_1fr] items-center gap-4 p-[1.1rem]">
            <div aria-hidden="true" className="grid h-23 w-19 place-items-center rounded-md bg-sky text-3xl font-bold">{initials(user.name)}</div>
            <div><h1 className="text-[1.7rem]!">{user.name}</h1><p>ID {user.student_id}</p><p className="text-soft">{rating.n ? `Rated ${rated(rating)}` : 'No ratings yet'}</p></div>
          </div>
          <span className={`absolute right-4 bottom-3.5 -rotate-9 rounded-md border-3 border-double border-current px-2.5 text-lg font-bold opacity-85 ${color}`}>{stamp}</span>
        </section>
        <Panel><h2>Your details</h2>
          <Form submit="Save details" done="Saved" work={({ name = '', phone = '' }) => send(api.me.$put({ json: { name, phone } }))}>
            <Field label="Name" name="name" defaultValue={user.name} autoComplete="name" maxLength={80} required />
            <Field label="Phone" name="phone" type="tel" defaultValue={user.phone} autoComplete="tel" maxLength={20} />
            <p className="text-soft">{user.email}</p>
          </Form>
        </Panel>
      </div>
      <div className="stack">
        {driving && vehicle && <Panel><h2>Your bike</h2><p>{vehicle.model}, plate {vehicle.plate}</p><p className="text-soft">Licence {vehicle.license_no}</p></Panel>}
        {verified && !driving && <><UsualPayment /><Classes /></>}
        <Notifications always why="New requests, replies, and when your ride starts." />
        {verified && !drives && <ButtonLink look="plain" block href="/drive">{vehicle ? 'Your driver application' : 'Become a driver'}</ButtonLink>}
        <LogOut />
      </div>
    </Columns></Page>
  );
}

let made = 0;
function Classes() {
  const { routines } = useMe(), [rows, setRows] = useState(() => routines.map((r) => ({ ...r, key: made++ })));
  const change = (key: number, by: Partial<(typeof rows)[number]>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...by } : r)));
  return (
    <Panel><h2>Class times</h2><p>Add when and where you travel. We’ll pick out rides that fit.</p>
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[5.4rem_1fr_3rem] gap-2 border-b-2 border-sky pb-3.5">
          <select aria-label="Day" className="control" value={r.weekday} onChange={(e) => change(r.key, { weekday: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
          <input aria-label="Time" type="time" className="control" value={r.time} onChange={(e) => change(r.key, { time: e.target.value })} />
          <Button look="plain" icon="close" aria-label="Remove" className="px-0!" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))} />
          <input aria-label="Place" list="places" placeholder="Place" maxLength={80} className="control col-span-2" value={r.place} onChange={(e) => change(r.key, { place: e.target.value })} />
        </div>
      ))}
      <datalist id="places">{PLACES.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      <div className="flex flex-wrap gap-2.5">
        <Button look="plain" icon="plus" disabled={rows.length >= 14} onClick={() => setRows((all) => [...all, { key: made++, weekday: new Date().getDay(), time: '09:00', place: 'UIU' }])}>Add a class</Button>
        <ActionButton done="Class times saved" work={() => send(api.routines.$put({ json: { routines: rows.filter((r) => r.place.trim()).map(({ key: _, ...r }) => r) } }))}>Save class times</ActionButton>
      </div>
    </Panel>
  );
}
