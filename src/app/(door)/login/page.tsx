import { Door } from '@/components/door';
import { demoIsOn } from '@/server/session';

export const metadata = { title: 'Log in' };
export default function LoginPage() { return <Door demo={demoIsOn()} />; }
