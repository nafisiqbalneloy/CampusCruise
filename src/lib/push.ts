import { api, send } from './api';

export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function turnOnPush(ask = false) {
  const { key } = await send(api.push.$get());
  if (!key) throw new Error('Notifications aren’t set up on this site yet.');
  if (ask && await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
  const reg = await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  const { endpoint, keys } = sub.toJSON();
  await send(api.push.$post({ json: { sub: { endpoint: endpoint ?? '', keys: { p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' } } } }));
}

export async function turnOffPush() {
  const sub = canPush() && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await send(api.push.off.$post({ json: { endpoint: sub.endpoint } }));
  await sub.unsubscribe();
}
