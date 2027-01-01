import { redirect } from 'next/navigation';
import { currentMe, wantsToDrive } from '@/server/session';
import { FindPage } from './find';

/** Opening the app takes drivers to their dashboard and everyone else to the search. */
export default async function Home() {
  const me = await currentMe();
  if (me?.vehicle?.status === 'approved' && await wantsToDrive()) redirect('/drive');
  return <FindPage />;
}
