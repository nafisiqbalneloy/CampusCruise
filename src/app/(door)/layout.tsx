import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { currentMe } from '@/server/session';

export default async function DoorLayout({ children }: { children: ReactNode }) {
  const me = await currentMe();
  if (me) redirect(me.user.role === 'admin' ? '/admin' : '/');
  return children;
}
