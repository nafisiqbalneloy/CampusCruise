import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Header } from '@/components/header';
import { LoggedIn } from '@/components/providers';
import { currentMe, wantsToDrive } from '@/server/session';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await currentMe();
  if (!me) redirect('/login');
  if (me.user.role === 'admin') redirect('/admin');
  return <LoggedIn me={me} driving={await wantsToDrive()}><Header /><main>{children}</main></LoggedIn>;
}
