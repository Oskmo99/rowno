// Przy każdej zmianie plików podnieś numer wersji, inaczej urządzenia zostaną przy starej.
const VERSION = 'rowno-6';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'store.js', 'sync.js', 'push.js', 'chart.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rowno-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});

// ---------- Powiadomienia ----------
const fold = n => String(n).padStart(2, '0');
async function message() {
  const plain = { title: 'Równo', body: 'Zajrzyj do planu dnia.' };
  try {
    const r = await (await caches.open('dane-rowno')).match('przypomnienia.json');
    const d = r ? await r.json() : null;
    if (!d) return plain;
    if (Date.now() - d.test < 120000) return { title: 'Powiadomienia działają', body: 'Tak będą wyglądać przypomnienia.' };
    // Ostatnie przypomnienie z minionych 2 godzin i te z tej samej chwili.
    for (let m = 0, hit = [], first = 0; m <= 120; m++) {
      const t = new Date(Date.now() - m * 60000), hm = `${fold(t.getHours())}:${fold(t.getMinutes())}`, day = (t.getDay() + 6) % 7;
      hit.push(...d.reminders.filter(x => x.on && x.time === hm && x.days.includes(day)));
      if (hit.length && !first) first = m + 1;
      if (hit.length && (m >= first + 4 || m === 120)) return { title: hit.map(x => x.title).join(', '), body: hit.length === 1 ? hit[0].body : 'Zaznacz w planie dnia, gdy zrobione.' };
    }
    return plain;
  } catch { return plain; }
}
self.addEventListener('push', e => {
  e.waitUntil(message().then(m => self.registration.showNotification(m.title, { body: m.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'pl', tag: 'rowno' })));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => (l[0] ? l[0].focus() : self.clients.openWindow('./'))));
});
