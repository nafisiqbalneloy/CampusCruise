import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { TopBar } from '@/components/header';
import { LogOut } from '@/components/pieces';
import { LoggedIn } from '@/components/providers';
import { currentMe } from '@/server/session';

export const metadata = { title: 'Admin' };
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await currentMe();
  if (me?.user.role !== 'admin') redirect(me ? '/' : '/login');
  return <LoggedIn me={me}><TopBar home="/admin"><div className="ml-auto"><LogOut /></div></TopBar><main>{children}</main></LoggedIn>;
}
