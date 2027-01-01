// Notifications on people's phones and computers (Web Push). Off unless both VAPID keys are set.
import { eq, inArray } from 'drizzle-orm';
import * as webpush from 'web-push';
import type { Db } from './db/client.ts';
import { pushSubs } from './db/schema.ts';

export type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
export type PushOptions = { publicKey?: string; privateKey?: string; send?: (sub: Sub, text: string) => Promise<unknown> };

// Browsers only ever hand out addresses at these companies. Anything else is refused, so nobody can make the server call a site of their choice.
export const PUSH_SERVICES = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;

export type Push = ReturnType<typeof makePush>;

export function makePush(db: Db, { publicKey, privateKey, send }: PushOptions = {}) {
  const on = Boolean(publicKey && privateKey);
  if (publicKey && privateKey) webpush.setVapidDetails('https://campuscruise-ten.vercel.app', publicKey, privateKey);
  const deliver = send ?? ((sub: Sub, text: string) => webpush.sendNotification(sub, text, { TTL: 3600, urgency: 'high', timeout: 4000 }));
  return {
    key: on ? (publicKey as string) : null,
    async tell(userIds: number[], title: string, body: string, url: string) {
      if (!on || !userIds.length) return;
      try {
        const subs = await db.select().from(pushSubs).where(inArray(pushSubs.user_id, userIds));
        await Promise.all(subs.map(async (s) => {
          try {
            await deliver(JSON.parse(s.sub) as Sub, JSON.stringify({ title, body: body.slice(0, 140), url }));
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) await db.delete(pushSubs).where(eq(pushSubs.endpoint, s.endpoint)); // that browser is gone
            else console.error('Notification not sent:', code ?? (e as Error).message);
          }
        }));
      } catch (e) {
        console.error('Notifications:', (e as Error).message);
      }
    },
  };
}
