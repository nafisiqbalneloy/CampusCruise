'use client';
// The app's building blocks: buttons, fields, sheets and the small pieces used on every page.
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type ComponentProps, type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icon, type IconName } from './icon';

// ---------- doing things ----------
/** Runs an action once at a time, shows how it went, and refreshes what is on screen. */
export function useAction() {
  const client = useQueryClient(), [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      await client.invalidateQueries();
      if (done) toast.success(done);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

// ---------- buttons ----------
const LOOKS = {
  solid: 'bg-red text-white hover:bg-red-deep',
  plain: 'bg-white text-navy shadow-[inset_0_0_0_2px_var(--color-navy)] hover:bg-mist',
  quiet: 'px-1.5! text-[1.0625rem] font-medium text-navy underline underline-offset-[0.2em] hover:decoration-2',
  danger: 'bg-alert text-white hover:bg-[#8f1d16]',
  navy: 'bg-navy text-white hover:bg-navy-deep',
};
type Look = { look?: keyof typeof LOOKS; block?: boolean; icon?: IconName };
const buttonClass = ({ look = 'solid', block }: Look, more = '') =>
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-control px-5 py-2.5 text-[1.1875rem]/[1.2] font-bold active:translate-y-px disabled:cursor-progress disabled:opacity-50 ${LOOKS[look]} ${block ? 'w-full' : ''} ${more}`;

export const Button = ({ look, block, icon, className, children, type = 'button', ...rest }: ComponentProps<'button'> & Look) => (
  <button type={type} className={buttonClass({ look, block }, className)} {...rest}>{icon && <Icon name={icon} />}{children}</button>
);
/** A button that does something on the server. */
export function ActionButton({ work, done, ...rest }: ComponentProps<typeof Button> & { work: () => Promise<unknown>; done?: string }) {
  const { busy, run } = useAction();
  return <Button {...rest} disabled={busy || rest.disabled} onClick={() => run(work, done)} />;
}
export const ButtonLink = ({ look, block, icon, className, children, ...rest }: ComponentProps<typeof Link> & Look) => (
  <Link className={buttonClass({ look, block }, className)} {...rest}>{icon && <Icon name={icon} />}{children}</Link>
);
export const OutLink = ({ look = 'plain', block, icon, className, children, ...rest }: ComponentProps<'a'> & Look) => (
  <a className={buttonClass({ look, block }, className)} {...rest}>{icon && <Icon name={icon} />}{children}</a>
);

// ---------- forms ----------
export function Form({ work, done, children, className = 'stack', submit, look }: { work: (data: Record<string, string>) => Promise<unknown>; done?: string; children: ReactNode; className?: string; submit: ReactNode; look?: Look['look'] }) {
  const { busy, run } = useAction();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void run(() => work(data), done);
  };
  return <form className={className} onSubmit={onSubmit}>{children}<Button type="submit" block look={look} disabled={busy}>{submit}</Button></form>;
}
export function Field({ label, ...rest }: ComponentProps<'input'> & { label: string }) {
  const id = useId();
  return <div><label htmlFor={id}>{label}</label><input id={id} className="control" {...rest} /></div>;
}
export function TextArea({ label, ...rest }: ComponentProps<'textarea'> & { label: string }) {
  const id = useId();
  return <div><label htmlFor={id}>{label}</label><textarea id={id} className="control" {...rest} /></div>;
}
export function Stepper({ label, value, set, min = 0, max = 5000, step = 1 }: { label: string; value: number; set: (n: number) => void; min?: number; max?: number; step?: number }) {
  const id = useId(), to = (n: number) => set(Math.min(max, Math.max(min, n)));
  const side = 'grid min-h-11 place-items-center rounded-control text-[1.6rem] leading-none font-bold hover:bg-mist';
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="grid grid-cols-[3rem_1fr_3rem] items-center rounded-control border-2 border-line bg-white focus-within:border-navy">
        <button type="button" className={side} aria-label={`Less: ${label}`} onClick={() => to(value - step)}>−</button>
        <input id={id} type="number" inputMode="numeric" min={min} max={max} value={Number.isNaN(value) ? '' : value} onChange={(e) => set(e.target.valueAsNumber)} className="min-h-11 w-full [appearance:textfield] bg-transparent text-center text-xl font-semibold outline-none" />
        <button type="button" className={side} aria-label={`More: ${label}`} onClick={() => to((value || 0) + step)}>+</button>
      </div>
    </div>
  );
}

// ---------- sheets ----------
/** Slides over the page: from the bottom on a phone, in the middle on a computer. */
export function Sheet({ title, close, children, tall }: { title: string; close: () => void; children: ReactNode; tall?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog
    <dialog ref={ref} aria-label={title} onClose={(e) => { if (e.target === ref.current) close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}
      className={`mx-auto mt-auto mb-0 w-full max-w-120 overscroll-contain rounded-t-[1.2rem] bg-white text-navy backdrop:bg-navy/60 desk:my-auto desk:rounded-[1.2rem] ${tall ? 'h-[92dvh] max-w-136 open:flex open:flex-col desk:h-[min(44rem,90dvh)]' : 'max-h-[92dvh]'}`}>
      <div className={`flex items-center justify-between gap-3 px-5 pt-5 ${tall ? 'pb-2' : ''}`}><h2>{title}</h2><Button look="quiet" aria-label="Close" icon="close" onClick={close} /></div>
      <div className={tall ? 'flex min-h-0 flex-1 flex-col gap-3 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]' : 'stack px-5 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]'}>{children}</div>
    </dialog>
  );
}
/** A button that opens a sheet. */
export function SheetButton({ title, children, sheet, ...rest }: ComponentProps<typeof Button> & { sheet: (close: () => void) => ReactNode; title: string }) {
  const [open, setOpen] = useState(false), close = () => setOpen(false);
  return <><Button {...rest} onClick={() => setOpen(true)}>{children}</Button>{open && <Sheet title={title} close={close}>{sheet(close)}</Sheet>}</>;
}
/** Asks before anything that can't be taken back. */
export function ConfirmButton({ ask, text, yes, work, done, ...rest }: ComponentProps<typeof Button> & { ask: string; text: string; yes: string; work: () => Promise<unknown>; done: string }) {
  return (
    <SheetButton {...rest} title={ask} sheet={(close) => <>
      <p>{text}</p>
      <ActionButton block look={rest.look === 'danger' ? 'danger' : 'solid'} done={done} work={async () => { await work(); close(); }}>{yes}</ActionButton>
      <Button block look="plain" onClick={close}>Go back</Button>
    </>} />
  );
}

// ---------- small pieces ----------
export const Page = ({ children }: { children: ReactNode }) => <div className="wrap pt-5 pb-8">{children}</div>;
export const Panel = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`stack rounded-card bg-white p-[1.1rem] shadow-[inset_0_0_0_1.5px_var(--color-line)] ${className}`}>{children}</div>;
export const Columns = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 desk:grid-cols-[1.15fr_1fr] desk:gap-5 *:min-w-0">{children}</div>;
export const Back = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 font-medium"><Icon name="back" />{children}</Link>;
export const Empty = ({ text, children }: { text: ReactNode; children?: ReactNode }) => (
  <div className="px-4 py-10 text-center"><img src="/scooter.svg" alt="" className="mx-auto mb-3 h-22" /><p className="mb-4 text-soft">{text}</p>{children}</div>
);
export const Loading = () => <div className="px-4 py-16 text-center" role="status"><img src="/scooter-riding.svg" alt="Loading" className="mx-auto h-22" /></div>;
/** Shows the page once its data is here, or says what went wrong. */
export function Ready<T>({ of, children }: { of: { data: T | undefined; error: Error | null }; children: (data: T) => ReactNode }) {
  if (of.data !== undefined) return children(of.data);
  return of.error ? <Page><Empty text={of.error.message}><ButtonLink href="/">Find a ride</ButtonLink></Empty></Page> : <Loading />;
}

const STATUS = {
  pending: ['text-wait', 'Waiting'], accepted: ['text-go', 'Confirmed'], rejected: ['text-alert', 'Declined'], cancelled: ['text-soft', 'Cancelled'],
  open: ['text-go', 'Open'], started: ['text-go', 'On the road'], done: ['text-soft', 'Arrived'],
  approved: ['text-go', 'Approved'], banned: ['text-alert', 'Banned'], resolved: ['text-soft', 'Resolved'],
} as const;
export const Status = ({ of, children }: { of: keyof typeof STATUS; children?: ReactNode }) => (
  <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${STATUS[of][0]}`}><i className="size-2.5 rounded-full bg-current" />{children ?? STATUS[of][1]}</span>
);
export const statusText = (s: keyof typeof STATUS) => STATUS[s][1];
