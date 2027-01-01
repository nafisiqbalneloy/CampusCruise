// The front page for people who aren't logged in. They see it at "/" (see src/proxy.ts).
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { TryButton } from '@/components/door';
import { TopBar } from '@/components/header';
import { Icon, Shape } from '@/components/icon';
import { Progress } from '@/components/pieces';
import { ButtonLink } from '@/components/ui';
import { currentMe, demoIsOn } from '@/server/session';

export const metadata: Metadata = { title: { absolute: 'CampusCruise: share a bike to UIU' }, alternates: { canonical: '/' } };

const Example = ({ home, time, from, to }: { home?: boolean; time: string; from: string; to: string }) => (
  <div className="ticket">
    <div className="p-[1rem_1.1rem]">
      <p className="text-[1.9rem]/none font-bold tracking-[-0.01em]">{time}</p>
      <ol aria-label="From and to" className="stops my-3 grid gap-2 text-[1.1875rem]/[1.25] font-semibold"><li>{from}</li><li>{to}</li></ol>
      <p className="text-base text-soft">13.1 km</p>
    </div>
    <div className={`flex flex-col justify-between border-l-2 border-dashed border-white px-2.5 py-4 text-center text-white ${home ? 'bg-navy' : 'bg-red'}`}>
      <p className="text-[2.05rem]/none font-bold">৳75<small className="block text-base/tight font-semibold">a seat</small></p>
      <div><Shape name="seat" className="mx-auto mb-0.5 size-6" /><small className="block text-base/tight font-semibold">1 seat left</small></div>
    </div>
  </div>
);

const Stop = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <li className="group grid gap-5 desk:grid-cols-2 desk:items-center desk:gap-44">
    <div className="desk:group-even:order-2"><h3 className="text-[1.7rem]! text-balance desk:text-[2.1rem]!">{title}</h3><p className="mt-2 max-w-[34ch] text-[1.1875rem]/[1.4]">{text}</p></div>
    <div aria-hidden="true" className="min-w-0">{children}</div>
  </li>
);
const Bubble = ({ mine, children }: { mine?: boolean; children: ReactNode }) => (
  <div className={`w-fit max-w-[85%] rounded-2xl px-4 py-2.5 ${mine ? 'ml-auto rounded-br-sm bg-navy text-white' : 'rounded-bl-sm bg-white'}`}>{children}</div>
);
const Fact = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="border-t-2 border-white/25 pt-4"><dt className="text-[1.3rem]/[1.2] font-bold">{title}</dt><dd className="mt-1.5 text-white/85">{children}</dd></div>
);

export default async function Welcome() {
  const me = await currentMe();
  if (me) redirect('/');
  const demo = demoIsOn();
  return <>
    <TopBar home="/">
      <nav aria-label="Account" className="ml-auto flex items-center gap-4 font-medium">
        <Link href="/login" className="inline-flex min-h-11 items-center px-1 underline underline-offset-4">Log in</Link>
        <Link href="/register" className="hidden min-h-11 items-center rounded-control bg-navy px-4 font-bold text-white hover:bg-navy-deep desk:inline-flex">Sign up</Link>
      </nav>
    </TopBar>
    <main className="-mb-[calc(5rem+env(safe-area-inset-bottom))] overflow-x-clip desk:mb-0">
      <section className="bg-sky pt-7 desk:pt-16">
        <div className="wrap grid gap-8 desk:grid-cols-[1.15fr_1fr] desk:items-start desk:gap-14">
          <div>
            <h1 className="text-[clamp(2.9rem,13vw,5.4rem)]/[0.95]!">Share a bike to campus.</h1>
            <p className="mt-4 max-w-[36ch] text-[1.25rem]/[1.4]">Find a UIU student riding your way and take the back seat. Or ride your own bike and fill yours.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="/register">Sign up</ButtonLink>
              {demo && <TryButton as="rider">Try the demo</TryButton>}
            </div>
          </div>
          <figure className="grid gap-3.5 desk:pt-2">
            <Example time="8:00 AM" from="Uttara" to="UIU Campus" />
            <Example home time="4:30 PM" from="UIU Campus" to="Uttara" />
            <figcaption className="text-base">Example rides: there for class, and home again.</figcaption>
          </figure>
        </div>
        <div className="road pointer-events-none h-28 desk:-mt-10 desk:h-44"><img src="/scooter.svg" alt="" className="arrive left-4 h-24 desk:left-[max(1rem,calc(50%-31rem))] desk:h-40" /></div>
      </section>

      <section className="wrap pt-12 desk:pt-20">
        <h2 className="text-[2.1rem]! desk:text-center desk:text-[3rem]!">How a ride goes</h2>
        <div className="relative mt-8 pl-19 desk:mt-12 desk:pl-0">
          <div aria-hidden="true" className="roaddown absolute inset-y-0 left-0 rounded-t-full desk:left-1/2 desk:-translate-x-1/2"><img src="/scooter-front.svg" alt="" /></div>
          <ol className="grid gap-18 pt-6 pb-20 desk:gap-28 desk:pt-14 desk:pb-28">
            <Stop title="Say where you’re going" text="You see every ride that passes near you, not only the ones that start at your door.">
              <div className="fromto pr-4! text-[1.1875rem] font-semibold"><p className="py-2.5"><span className="block text-base font-medium text-soft">From</span>Airport</p><p className="border-t-2 border-mist py-2.5"><span className="block text-base font-medium text-soft">To</span>UIU Campus</p></div>
            </Stop>
            <Stop title="Pick your spot" text="Put the pin where you’ll be standing. The driver gets directions straight to it.">
              <div className="rounded-card bg-white p-4"><p className="flex items-start gap-2.5"><Icon name="pin" className="mt-0.5 text-red" /><span><span className="block text-base text-soft">Pick me up at</span><strong className="text-[1.1875rem]">Airport bus stand</strong></span></p><p className="mt-4 rounded-control bg-red py-3 text-center text-[1.1875rem] font-bold text-white">Send request</p></div>
            </Stop>
            <Stop title="Agree on the fare" text="The app suggests a fair one from the distance. Chat and settle it before you leave.">
              <div className="grid gap-2"><Bubble>I can stop at the bus stand. 7:50 okay?</Bubble><Bubble mine>Yes! Is this fare okay?<strong className="block text-[1.35rem]">৳60</strong></Bubble><Bubble>Done. See you there.</Bubble></div>
            </Stop>
            <Stop title="Watch the bike come to you" text="Once the driver starts, you follow the bike on the map. When you arrive, you rate each other.">
              <div className="rounded-card bg-white p-4 pt-1 max-[23rem]:[&_li:not([aria-current])]:invisible [&_ol]:text-[0.78rem] desk:[&_ol]:text-sm"><Progress booking="accepted" ride="started" /></div>
            </Stop>
          </ol>
        </div>
      </section>

      <section className="bg-navy py-14 text-white desk:py-20">
        <div className="wrap grid gap-8 desk:grid-cols-[1fr_1.6fr] desk:gap-14">
          <h2 className="text-[2.1rem]/[1.05]! text-balance desk:text-[3rem]/[1.02]!">You know who you’re riding with.</h2>
          <dl className="grid gap-7 desk:grid-cols-2 desk:gap-x-8">
            <Fact title="UIU students only">You sign up with a UIU email, and an admin checks your student ID before your first ride.</Fact>
            <Fact title="Drivers are checked too">An admin looks at the bike and the licence number before anyone can offer a ride.</Fact>
            <Fact title="Your number stays hidden">Phone numbers show only after a seat is confirmed.</Fact>
            <Fact title="SOS on every trip">It sends your name, ride and location to the admins. In danger, call 999 first.</Fact>
          </dl>
        </div>
      </section>

      <section className="bg-sky pt-14 desk:pt-20">
        <div className="wrap">
          <h2 className="max-w-[16ch] text-[2.6rem]/[1]! text-balance desk:text-[4rem]/[0.98]!">Riding there anyway? Fill the back seat.</h2>
          <p className="mt-4 max-w-[40ch] text-[1.25rem]/[1.4]">Post your time and road once. Students on your way ask for a seat, and you choose who rides.</p>
          <div className="mt-6 flex flex-wrap gap-3"><ButtonLink href="/register">Sign up</ButtonLink>{demo && <TryButton as="driver">Try it as a driver</TryButton>}</div>
        </div>
        <div className="road pointer-events-none mt-4 h-28 desk:-mt-24 desk:h-44"><img src="/scooter-riding.svg" alt="" className="right-5 h-24 desk:right-[max(1rem,calc(50%-31rem))] desk:h-40" /></div>
      </section>
      <footer className="bg-white pb-[env(safe-area-inset-bottom)]"><div className="wrap flex flex-wrap items-center gap-x-8 gap-y-1 py-5 text-base">
        <p>A project by UIU students, not an official UIU service.</p>
        <a href="https://github.com/nafisiqbalneloy/CampusCruise" className="inline-flex min-h-11 items-center underline underline-offset-4 desk:ml-auto">See the code on GitHub</a>
      </div></footer>
    </main>
  </>;
}
