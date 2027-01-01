'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Shape } from '@/components/icon';
import { Back, Form, Page, Panel, TextArea } from '@/components/ui';
import { api, send } from '@/lib/api';

export default function RatePage() {
  const { ride, person } = useParams<{ ride: string; person: string }>(), router = useRouter(), [stars, setStars] = useState(0);
  return (
    <Page><Back href="/trips">My trips</Back>
      <Panel className="mx-auto max-w-120"><h1>How was the ride?</h1>
        <Form submit="Send rating" done="Thanks for rating" work={async ({ comment = '' }) => {
          if (!stars) throw new Error('Tap a star first.');
          await send(api.rides[':id'].ratings.$post({ param: { id: ride }, json: { to_id: Number(person), stars, comment } }));
          router.back();
        }}>
          <fieldset className="flex gap-0.5"><legend className="sr-only">Stars</legend>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={n === stars} onClick={() => setStars(n)} className={n <= stars ? 'text-[#e79a1c]' : 'text-line'}><Shape name="star" className="size-12" /></button>)}
          </fieldset>
          <TextArea label="Anything to add? (optional)" name="comment" rows={3} maxLength={300} />
        </Form>
      </Panel>
    </Page>
  );
}
