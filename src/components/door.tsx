'use client';
// Log in and sign up: the road on one side, the form on the other.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, send } from '@/lib/api';
import { keepMode } from '@/lib/mode';
import { TopBar, TopButton } from './header';
import { ActionButton, Field, Form } from './ui';

// A full page load, so the server hands over everything about the person who just came in.
const enter = async () => { keepMode(null); window.location.assign('/'); await new Promise(() => {}); };

/** Opens the app as a made-up student. */
export const TryButton = ({ as, children }: { as: 'rider' | 'driver'; children: ReactNode }) => (
  <ActionButton look="plain" work={async () => { await send(api.demo.$post({ json: { as } })); await enter(); }}>{children}</ActionButton>
);

export function Door({ joining, demo }: { joining?: boolean; demo?: boolean }) {
  return <>
    <TopBar home="/"><TopButton href={joining ? '/login' : '/register'} className="ml-auto">{joining ? 'Log in' : 'Sign up'}</TopButton></TopBar>
    <main className="-mb-20 grid min-h-[calc(100dvh-4rem)] grid-rows-[auto_auto_1fr] bg-sky desk:mb-0 desk:grid-cols-[1.2fr_1fr] desk:grid-rows-[1fr_auto_1fr]">
      <p className="mx-auto max-w-104 px-5 pt-6 pb-1 text-[1.7rem]/[1.12] font-bold tracking-[-0.01em] text-balance desk:mx-0 desk:max-w-none desk:self-end desk:pr-8 desk:pl-[max(2rem,calc(50vw-31rem))] desk:text-[3.1rem]/[1.12]">Share a bike to campus with verified UIU students.</p>
      <div className="road h-[6.4rem] desk:h-60"><img src="/scooter.svg" alt="" className="left-5 h-22 desk:left-[max(2rem,calc(50vw-31rem))] desk:h-56" /></div>
      <div className="bg-white px-5 pt-7 pb-10 desk:col-start-2 desk:row-span-3 desk:row-start-1 desk:grid desk:items-center">
        <div className="mx-auto w-full max-w-104">
          <Form submit={joining ? 'Create account' : 'Log in'} work={async (d) => {
            const { email = '', password = '', name = '', student_id = '', phone = '' } = d;
            await (joining ? send(api.register.$post({ json: { email, password, name, student_id, phone } })) : send(api.login.$post({ json: { email, password } })));
            await enter();
          }}>
            <h1 className="text-[2rem]!">{joining ? 'Create your account' : 'Log in'}</h1>
            {joining && <Field label="Full name" name="name" autoComplete="name" maxLength={80} required />}
            <Field label="UIU email" name="email" type="email" placeholder="you@bscse.uiu.ac.bd" autoComplete="email" required />
            {joining && <>
              <Field label="Student ID" name="student_id" inputMode="numeric" minLength={5} maxLength={20} required />
              <Field label="Phone" name="phone" type="tel" autoComplete="tel" placeholder="01…" maxLength={20} />
            </>}
            <Field label={joining ? 'Password (8 characters or more)' : 'Password'} name="password" type="password" minLength={joining ? 8 : undefined} autoComplete={joining ? 'new-password' : 'current-password'} required />
          </Form>
          <p className="mt-4">{joining ? 'Already have an account? ' : 'New here? '}<Link href={joining ? '/login' : '/register'}>{joining ? 'Log in' : 'Create an account'}</Link></p>
          {demo && <div className="stack mt-8"><p>Just looking? Try it with a made-up student.</p>
            <div className="grid grid-cols-2 gap-3 *:px-2"><TryButton as="rider">Try as rider</TryButton><TryButton as="driver">Try as driver</TryButton></div></div>}
        </div>
      </div>
    </main>
  </>;
}
