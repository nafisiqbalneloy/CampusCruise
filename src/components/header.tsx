'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps, ReactNode } from 'react';
import { initials } from '@/lib/format';
import { Icon } from './icon';
import { useMe } from './providers';

const TABS = [['/', 'find', 'Find'], ['/trips', 'trips', 'My trips'], ['/drive', 'drive', 'Drive'], ['/profile', 'profile', 'Profile']] as const;

export const TopBar = ({ home, children }: { home: string; children: ReactNode }) => (
  <div className="h-[calc(4rem+env(safe-area-inset-top))]"><header className="bar top-0 bg-sky pt-[env(safe-area-inset-top)] shadow-[0_2px_0_var(--color-navy)]"><div className="wrap flex h-16 items-center gap-6">
    <Link href={home} aria-label="CampusCruise home"><img src="/lockup.svg" alt="CampusCruise" className="h-[3.1rem] w-auto" /></Link>{children}
  </div></header></div>
);

/** The button at the right end of the header, for people who aren't logged in. */
export const TopButton = ({ className = '', ...rest }: ComponentProps<typeof Link>) => (
  <Link className={`inline-flex min-h-11 items-center rounded-control bg-navy px-4.5 font-bold whitespace-nowrap text-white hover:bg-navy-deep active:translate-y-px ${className}`} {...rest} />
);

/** The same header on every page: logo, menu and you. On phones the menu is at the bottom. */
export function Header() {
  const path = usePathname(), { user } = useMe();
  return <>
    <TopBar home="/">
      <nav aria-label="Main" className="hidden gap-1.5 desk:flex">
        {TABS.map(([href, , text]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="rounded-[0.6rem] px-3.5 py-2 font-medium hover:bg-white/50 aria-[current]:bg-navy aria-[current]:text-white">{text}</Link>)}
      </nav>
      <Link href="/profile" aria-label={`Your profile, ${user.name}`} className="ml-auto grid size-11 place-items-center rounded-full bg-white font-bold">{initials(user.name)}</Link>
    </TopBar>
    <nav aria-label="Main" className="bar bottom-0 flex border-t typing:hidden border-line bg-white px-2 pt-1.5 pb-[calc(0.4rem+env(safe-area-inset-bottom))] desk:hidden">
      {TABS.map(([href, icon, text]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="group grid flex-1 justify-items-center gap-0.5 py-1.5 text-sm font-medium text-soft aria-[current]:font-bold aria-[current]:text-navy">
          <span className="rounded-full px-3.5 py-0.5 group-aria-[current]:bg-sky"><Icon name={icon} /></span>{text}
        </Link>
      ))}
    </nav>
  </>;
}
