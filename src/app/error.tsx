'use client';
import { useEffect } from 'react';
import { Button, Empty } from '@/components/ui';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main className="wrap pt-16"><Empty text="Something went wrong on our side. Try again in a minute."><Button onClick={reset}>Try again</Button></Empty></main>;
}
