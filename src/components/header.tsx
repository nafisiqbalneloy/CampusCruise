'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps, ReactNode } from 'react';
import { initials } from '@/lib/format';
import { Icon } from './icon';
import { useMe, useMode } from './providers';

const TABS = {
  ride: [['/', 'find', 'Find'], ['/trips', 'trips', 'My trips'], ['/profile', 'profile', 'Profile']],
  drive: [['/drive', 'drive', 'Dashboard'], ['/drive/rides', 'trips', 'Rides'], ['/drive/earnings', 'earn', 'Earnings'], ['/profile', 'profile', 'Profile']],
} as const;

export const TopBar = ({ home, dark, children }: { home: string; dark?: boolean; children: ReactNode }) => (
  <div className="h-[calc(4rem+env(safe-area-inset-top))]"><header className={`bar top-0 pt-[env(safe-area-inset-top)] ${dark ? 'bg-navy text-white' : 'bg-sky'}`}><div className="wrap flex h-16 items-center gap-3 desk:gap-6">
    <Link href={home} aria-label="CampusCruise home"><img src="/lockup.svg" alt="CampusCruise" className="h-[3.1rem] w-auto" /></Link>{children}
  </div></header></div>
);

/** The button at the right end of the header, for people who aren't logged in. */
export const TopButton = ({ className = '', ...rest }: ComponentProps<typeof Link>) => (
  <Link className={`inline-flex min-h-11 items-center rounded-control bg-navy px-4.5 font-bold whitespace-nowrap text-white hover:bg-navy-deep active:translate-y-px ${className}`} {...rest} />
);

/** For drivers: are they driving or riding right now? */
function ModeSwitch() {
  const { mode, change } = useMode();
  return (
    <fieldset className="ml-auto flex rounded-full bg-white p-1"><legend className="sr-only">Use the app as</legend>
      {([['ride', 'Rider'], ['drive', 'Driver']] as const).map(([m, text]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => change(m)} className="min-h-9 rounded-full px-2.5 text-base font-semibold text-navy aria-pressed:bg-red aria-pressed:text-white desk:px-3.5">{text}</button>
      ))}
    </fieldset>
  );
}

/** The same header on every page: logo, menu and you. Sky for riders, navy for drivers. On phones the menu is at the bottom. */
export function Header() {
  const path = usePathname(), { user } = useMe(), { mode, drives } = useMode(), dark = mode === 'drive', tabs = TABS[mode];
  return <>
    <TopBar home={tabs[0][0]} dark={dark}>
      <nav aria-label="Main" className="hidden gap-1.5 desk:flex">
        {tabs.map(([href, , text]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className={`rounded-[0.6rem] px-3.5 py-2 font-medium ${dark ? 'hover:bg-white/15 aria-[current]:bg-white aria-[current]:text-navy' : 'hover:bg-white/50 aria-[current]:bg-navy aria-[current]:text-white'}`}>{text}</Link>)}
      </nav>
      {drives && <ModeSwitch />}
      <Link href="/profile" aria-label={`Your profile, ${user.name}`} className={`grid size-11 shrink-0 place-items-center rounded-full bg-white font-bold text-navy ${drives ? 'max-desk:hidden' : 'ml-auto'}`}>{initials(user.name)}</Link>
    </TopBar>
    <nav aria-label="Main" className="bar bottom-0 flex border-t typing:hidden border-line bg-white px-2 pt-1.5 pb-[calc(0.4rem+env(safe-area-inset-bottom))] desk:hidden">
      {tabs.map(([href, icon, text]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="group grid flex-1 justify-items-center gap-0.5 py-1.5 text-sm font-medium text-soft aria-[current]:font-bold aria-[current]:text-navy">
          <span className="rounded-full px-3.5 py-0.5 group-aria-[current]:bg-sky"><Icon name={icon} /></span>{text}
        </Link>
      ))}
    </nav>
  </>;
}
