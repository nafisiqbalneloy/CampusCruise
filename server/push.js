// Notifications on people's phones and computers (Web Push). Off unless VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set.
import * as webpush from 'web-push';

// Browsers only ever hand out addresses at these companies. Anything else is refused, so nobody can make the server call a site of their choice.
const SERVICES = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;

export function makePush(db, { publicKey, privateKey, send } = {}) {
  const on = Boolean(publicKey && privateKey);
  if (on) webpush.setVapidDetails('https://campuscruise-ten.vercel.app', publicKey, privateKey);
  const deliver = send || ((sub, text) => webpush.sendNotification(sub, text, { TTL: 3600, urgency: 'high', timeout: 4000 }));
  return {
    key: on ? publicKey : null,
    valid: (sub) => on && typeof sub?.endpoint === 'string' && sub.endpoint.length < 1000 && SERVICES.test(sub.endpoint) && typeof sub.keys?.p256dh === 'string' && typeof sub.keys?.auth === 'string',
    async tell(userIds, title, body, url) {
      if (!on || !userIds.length) return;
      try {
        const subs = await db.all('SELECT endpoint,sub FROM push_subs WHERE user_id = ANY(?)', userIds);
        await Promise.all(subs.map(async (s) => {
          try { await deliver(JSON.parse(s.sub), JSON.stringify({ title, body: body.slice(0, 140), url })); } catch (e) {
            if (e.statusCode === 404 || e.statusCode === 410) await db.run('DELETE FROM push_subs WHERE endpoint=?', s.endpoint); // that browser is gone
            else console.error('Notification not sent:', e.statusCode || e.message);
          }
        }));
      } catch (e) { console.error('Notifications:', e.message); }
    },
  };
}
