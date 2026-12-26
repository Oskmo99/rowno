import { store } from './store.js';
const DEV = 'rowno.device', CACHE = 'dane-rowno';
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export const pushSupported = () => !store.demo && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export function deviceId() {
  let id = localStorage.getItem(DEV);
  if (!id) localStorage.setItem(DEV, id = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join(''));
  return `push:${id}`;
}
export function pushOn() {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  const r = store.records[deviceId()];
  return !!r && !r.deleted;
}
// Najpierw zgoda, od razu po dotknięciu: iOS odrzuca pytanie zadane później.
export async function enablePush(vapid) {
  if (await Notification.requestPermission() !== 'granted') throw Object.assign(new Error(), { code: 'denied' });
  await subscribe(vapid);
}
async function subscribe(vapid) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const k = sub?.options?.applicationServerKey;
  if (sub && k && String(new Uint8Array(k)) !== String(b64(vapid))) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(vapid) });
  const id = deviceId(), cur = store.records[id];
  if (!cur || cur.deleted || cur.value.endpoint !== sub.endpoint) { store.put('push', '', { endpoint: sub.endpoint }, { id }); return true; }
  return false;
}
// System potrafi po cichu wymienić adres powiadomień.
export async function renewPush(vapid) {
  if (!vapid || !pushOn()) return false;
  try { return await subscribe(vapid); } catch { return false; }
}
export async function disablePush() {
  const id = deviceId(), cur = store.records[id];
  if (cur && !cur.deleted) store.put('push', '', cur.value, { id, deleted: true });
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch { /* wpis i tak jest usunięty */ }
}
// Powiadomienie przychodzi puste, więc service worker musi mieć plan pod ręką.
export async function shareWithWorker(data) {
  if (!pushSupported()) return;
  try { await (await caches.open(CACHE)).put('przypomnienia.json', new Response(JSON.stringify(data))); } catch { /* bez tego będzie treść ogólna */ }
}
