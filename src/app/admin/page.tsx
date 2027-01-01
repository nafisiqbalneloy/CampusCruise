'use client';
// For admins: everything that waits for a decision, most urgent first.
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { OnMap, Tickets } from '@/components/pieces';
import { ActionButton, ConfirmButton, Empty, Loading, OutLink, Page, Panel, Ready, Status } from '@/components/ui';
import { api, send } from '@/lib/api';
import { plural, when } from '@/lib/format';

const admin = api.admin, every = { refetchInterval: 15_000 };
const Card = ({ title, status, text, children }: { title: string; status: ReactNode; text: string; children?: ReactNode }) => (
  <Panel><div className="flex items-center justify-between gap-3"><h3 className="wrap-anywhere">{title}</h3>{status}</div><p className="text-soft wrap-anywhere">{text}</p><div className="flex flex-wrap gap-2.5 empty:hidden">{children}</div></Panel>
);
const List = ({ of, none, children }: { of: { data: unknown; error: Error | null }; none: string; children: ReactNode[] | undefined }) =>
  (of.error && !children ? <Empty text={of.error.message} /> : !children ? <Loading /> : children.length ? <Tickets>{children}</Tickets> : <Empty text={none} />);

function Users() {
  const q = useQuery({ queryKey: ['admin', 'users'], ...every, queryFn: () => send(admin.users.$get()) });
  return <List of={q} none="No students have signed up yet.">{q.data?.users.map((u) => {
    const set = (status: 'approved' | 'rejected' | 'banned') => () => send(admin.users[':id'].$patch({ param: { id: String(u.id) }, json: { status } }));
    return (
      <Card key={u.id} title={u.is_demo ? `${u.name} (demo)` : u.name} status={<Status of={u.status} />} text={[`ID ${u.student_id}`, u.email, u.phone].filter(Boolean).join(', ')}>
        {u.status !== 'approved' && <ActionButton done={`${u.name} approved`} work={set('approved')}>{u.status === 'banned' ? 'Lift ban' : 'Approve'}</ActionButton>}
        {u.status === 'pending' && <ActionButton look="plain" done="Rejected" work={set('rejected')}>Reject</ActionButton>}
        {u.status === 'approved' && <ConfirmButton look="plain" ask={`Ban ${u.name}?`} text="They’re logged out straight away and can’t use CampusCruise until you lift the ban." yes="Ban student" done={`${u.name} banned`} work={set('banned')}>Ban</ConfirmButton>}
      </Card>
    );
  })}</List>;
}
function Drivers() {
  const q = useQuery({ queryKey: ['admin', 'drivers'], ...every, queryFn: () => send(admin.drivers.$get()) });
  return <List of={q} none="No one has applied to drive yet.">{q.data?.drivers.map((d) => {
    const set = (status: 'approved' | 'rejected') => () => send(admin.drivers[':id'].$patch({ param: { id: String(d.user_id) }, json: { status } }));
    return (
      <Card key={d.user_id} title={d.name} status={<Status of={d.status} />} text={`${d.model}, plate ${d.plate}, licence ${d.license_no}`}>
        {d.status !== 'approved' && <ActionButton done={`${d.name} can drive`} work={set('approved')}>Approve</ActionButton>}
        {d.status !== 'rejected' && <ActionButton look="plain" done="Rejected" work={set('rejected')}>{d.status === 'approved' ? 'Remove as driver' : 'Reject'}</ActionButton>}
      </Card>
    );
  })}</List>;
}
function Reports() {
  const q = useQuery({ queryKey: ['admin', 'complaints'], ...every, queryFn: () => send(admin.complaints.$get()) });
  return <List of={q} none="No reports.">{q.data?.complaints.map((c) => (
    <Card key={c.id} title={`${c.from_name} reported ${c.against_name}`} status={<Status of={c.status === 'open' ? 'pending' : 'resolved'}>{c.status === 'open' ? 'New' : 'Resolved'}</Status>} text={c.body}>
      {c.status === 'open' && <ActionButton done="Resolved" work={() => send(admin.complaints[':id'].$patch({ param: { id: String(c.id) } }))}>Mark resolved</ActionButton>}
    </Card>
  ))}</List>;
}
function Alerts() {
  const q = useQuery({ queryKey: ['admin', 'sos'], ...every, queryFn: () => send(admin.sos.$get()) });
  return <List of={q} none="No SOS alerts.">{q.data?.sos.map((s) => (
    <Card key={s.id} title={s.name} status={<Status of={s.resolved ? 'resolved' : 'banned'}>{s.resolved ? 'Handled' : 'Needs help'}</Status>} text={`Sent at ${when(s.created_at)}.${s.phone ? '' : ' No phone number.'}`}>
      {s.phone && <OutLink look="solid" icon="call" href={`tel:${s.phone}`}>Call {s.phone}</OutLink>}
      {s.lat !== null && s.lng !== null && <OnMap at={{ lat: s.lat, lng: s.lng }}>Open map</OnMap>}
      {!s.resolved && <ActionButton look="plain" done="Marked as handled" work={() => send(admin.sos[':id'].$patch({ param: { id: String(s.id) } }))}>Mark handled</ActionButton>}
    </Card>
  ))}</List>;
}

const TABS = [['sos', 'open_sos', 'SOS to answer', Alerts], ['users', 'pending_users', 'students to check', Users], ['drivers', 'pending_drivers', 'drivers to check', Drivers], ['reports', 'open_complaints', 'open reports', Reports]] as const;
export default function AdminPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('users'), stats = useQuery({ queryKey: ['admin', 'stats'], ...every, queryFn: () => send(admin.stats.$get()) });
  const Open = TABS.find(([key]) => key === tab)![3];
  return <Ready of={stats}>{(n) => (
    <Page>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><h1>To check</h1><p className="text-soft">{plural(n.users, 'student')}, {plural(n.rides, 'ride')}, {n.completed} finished</p></div>
      <div className="mb-5 grid grid-cols-2 overflow-hidden rounded-card bg-white desk:grid-cols-4">
        {TABS.map(([key, count, text]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className="px-[1.1rem] py-3.5 text-left leading-tight font-medium shadow-[1px_1px_0_var(--color-line)] hover:bg-mist aria-pressed:bg-sky aria-pressed:shadow-[inset_0_-4px_0_var(--color-red)]">
            <b className={`block text-[2.2rem]/none ${n[count] ? 'text-alert' : ''}`}>{n[count]}</b>{text}
          </button>
        ))}
      </div>
      <Open />
    </Page>
  )}</Ready>;
}
