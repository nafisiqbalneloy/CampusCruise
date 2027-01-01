import { connection } from 'next/server';
import { ButtonLink, Empty } from '@/components/ui';

export default async function NotFound() {
  await connection(); // made per visit, so its scripts carry this visit's security code
  return <main className="wrap pt-16"><Empty text="There’s no page here."><ButtonLink href="/">Find a ride</ButtonLink></Empty></main>;
}
