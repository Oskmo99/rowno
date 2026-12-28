// NODE_PATH=$(npm root -g) node tests/e2e.cjs <katalog na zrzuty>
const { chromium, devices } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '..'), out = process.argv[2];
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
(async () => {
  const { fakeGoogle } = await import('./fake-google.mjs'); const g = fakeGoogle();
  const srv = http.createServer((q, r) => { let f = q.url.split('?')[0].slice(1) || 'index.html'; f = path.join(root, f); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'text/plain' }); fs.createReadStream(f).pipe(r); }).listen(8123);
  const URLX = 'https://script.google.com/macros/s/abcDEF_123/exec', b = await chromium.launch(), errs = [];
  const dev = async (opt) => { const c = await b.newContext({ locale: 'pl-PL', timezoneId: 'Europe/Warsaw', ...opt }); c.off = false; c.setDefaultTimeout(5000); await c.route(URLX, async r => c.off ? r.abort('internetdisconnected') : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(g.post(r.request().postData())) }));
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_INTERNET|ERR_FAILED/.test(m.text()) && errs.push(m.text())); return { c, p }; };
  const over = async (p, n) => { const r = await p.evaluate(() => { const w = document.documentElement.clientWidth; return [document.documentElement.scrollWidth - w, [...document.querySelectorAll('#app *')].filter(e => e.getBoundingClientRect().right > w + 1).slice(0, 3).map(e => e.className || e.tagName)]; }); assert.equal(r[0] <= 0, true, `${n} wychodzi poza ekran: ${r[1]}`); };
  const cards = async (p, n) => { const bad = await p.evaluate(() => [...document.querySelectorAll('.card')].filter(c => c.offsetWidth).flatMap(c => { const r = c.getBoundingClientRect().right - 8; return [...c.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > r).map(e => e.className.baseVal ?? e.className); })); assert.deepEqual(bad, [], n + ' wystaje z karty'); };
  const base = 'http://localhost:8123/'; const phone = devices['iPhone 15'] ?? devices['iPhone 13']; delete phone.defaultBrowserType;
  // telefon: start
  const A = await dev(phone), a = A.p; // Przeglądarka testowa zawsze odmawia powiadomień, więc zgoda i subskrypcja są podstawione.
  await A.c.addInitScript(() => { let p = 'default', sub = null; Object.defineProperty(Notification, 'permission', { get: () => p }); Notification.requestPermission = async () => (p = 'granted');
    PushManager.prototype.getSubscription = async () => sub; PushManager.prototype.subscribe = async o => { if (o.applicationServerKey.length !== 65) throw Error('klucz'); return (sub = { endpoint: 'https://web.push.apple.com/tel', options: o, unsubscribe: async () => { sub = null; } }); }; });
  await a.goto(base);
  await a.screenshot({ path: `${out}/start.png`, fullPage: true }); await over(a, 'start');
  await a.fill('[data-form=start] [name=kg]', '104,2'); await a.fill('[name=goal]', '110'); await a.click('text=Zaczynam');
  assert.match(await a.textContent('[data-form=start] .err'), /niższy/);
  await a.fill('[name=goal]', '98'); await a.click('text=Zaczynam');
  assert.match(await a.textContent('.hero'), /104,2kg.*Zostało 6,2 kg/);
  // nawyk, przełączanie
  await a.click('[data-h=bike][data-v="1"]'); assert.match(await a.textContent('.today'), /1 z 3 w tygodniu/);
  await a.click('[data-h=bike][data-v="1"]'); assert.match(await a.textContent('.today'), /0 z 3 w tygodniu/);
  await a.click('[data-h=bike][data-v="3"]'); assert.match(await a.textContent('.today'), /0 z 3 w tyg/); assert.equal(await a.getAttribute('[data-h=bike][data-v="3"]', 'aria-pressed'), 'true');
  assert.equal(await a.locator('.habit').count(), 6); await a.click('[data-h=meal][data-v="2"]'); await a.click('[data-act=shorts][data-v="1"]');
  // połączenie
  await a.click('nav >> text=Ustawienia'); await a.click('summary');
  await a.fill('[name=url]', URLX); await a.fill('[name=key]', 'zly'); await a.click('button:text-is("Połącz")');
  await a.waitForFunction(() => /Klucz się nie/.test(document.querySelector('[data-form=connect] .err').textContent));
  await a.fill('[name=url]', 'https://script.google.com/macros/s/AKfy…długi ciąg…/exec'); await a.click('button:text-is("Połącz")'); assert.match(await a.textContent('[data-form=connect] .err'), /nie jest pełny/);
  await a.fill('[name=url]', ' ' + URLX.replace('/s/', '/u/1/s/') + ' '); await a.fill('[name=key]', '15:02:11 Info Klucz: ' + g.props.KEY + ' '); await a.click('button:text-is("Połącz")'); await a.waitForSelector('.chip.ok');
  // stary skrypt: synchronizacja działa, przypomnienia proszą o aktualizację
  { const O = await dev(phone); await O.c.addInitScript(() => { Object.defineProperty(Notification, 'permission', { get: () => 'default' }); }); await O.c.unroute(URLX); await O.c.route(URLX, r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ ok: true, records: g.post({ key: g.props.KEY, records: [] }).records }) }));
    await O.p.goto(base); await O.p.click('summary'); await O.p.fill('[name=code]', Buffer.from(`${URLX}|${g.props.KEY}`).toString('base64')); await O.p.click('button:text-is("Połącz")'); await O.p.waitForSelector('.chip.ok'); await O.p.click('nav >> text=Ustawienia'); assert.match(await O.p.textContent('#reminders'), /Zaktualizuj skrypt Google.*Nowa wersja/); await over(O.p, 'stary skrypt'); await O.p.locator('#reminders .note').scrollIntoViewIfNeeded(); await O.p.screenshot({ path: `${out}/stary.png` }); await O.c.close(); }
  // PC: połączenie kodem
  const code = Buffer.from(`${URLX}|${g.props.KEY}`).toString('base64');
  const B = await dev({ viewport: { width: 1280, height: 900 } }), p = B.p; await p.goto(base);
  await p.click('summary'); await p.fill('[name=code]', code); await p.click('button:text-is("Połącz")'); await p.waitForSelector('.hero');
  assert.match(await p.textContent('.hero'), /104,2/);
  // offline na telefonie, w tym start bez sieci
  await a.waitForTimeout(800); A.c.off = true; await A.c.setOffline(true); await a.reload(); await a.waitForSelector('.hero');
  await a.click('text=Dodaj pomiar'); await a.fill('dialog [name=kg]', '95'); await a.click('dialog .btn.main');
  assert.match(await a.textContent('dialog .err'), /zostanie zastąpiony/);
  await a.click('dialog [data-n="0.1"]'); assert.equal(await a.inputValue('dialog [name=kg]'), '95,1');
  await a.fill('dialog [name=kg]', '103,4'); await a.fill('[name=note]', '<img src=x onerror=alert(1)>'); await a.click('dialog .btn.main'); await a.click('dialog .btn.main');
  await a.waitForSelector('.chip.error'); assert.match(await a.textContent('.chip'), /Offline, czeka: 1/);
  A.c.off = false; await A.c.setOffline(false); await a.waitForSelector('.chip.ok');
  await p.click('.chip'); await p.waitForFunction(() => /103,4/.test(document.querySelector('.hero').textContent));
  assert.equal(await p.locator('.hist img').count(), 0);
  // usunięcie + cofnięcie
  await p.click('.hist button'); await p.click('dialog [data-del]'); assert.match(await p.textContent('.hero'), /Brak pomiarów/);
  await p.click('#toast button'); assert.match(await p.textContent('.hero'), /103,4/);
  // niezapisany plan przeżywa synchronizację
  await p.click('nav >> text=Ustawienia'); await p.fill('[name=rules]', 'Moja zasada'); await p.click('.chip'); await p.waitForTimeout(500);
  assert.equal(await p.inputValue('[name=rules]'), 'Moja zasada'); await p.uncheck('[value=breakfast]'); await p.check('[value=water]'); await p.click('text=Zapisz plan'); assert.match(await p.textContent('#toast'), /Plan zapisany/); await p.waitForTimeout(1800);
  await a.click('[data-act=sync]'); await a.waitForTimeout(500); assert.deepEqual([await a.locator('[data-h=breakfast]').count(), await a.locator('[data-h=water]').count()], [0, 3]); assert.equal(await a.evaluate(() => JSON.parse(localStorage['rowno.records']).settings.value.rules), 'Moja zasada');
  // kopia: zapis i odczyt na czystym urządzeniu
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Zapisz kopię')]); const f = await dl.path(); const txt = fs.readFileSync(f, 'utf8'); assert.equal(txt.includes(g.props.KEY), false);
  await p.click('text=Usuń dane z tego'); await p.click('dialog >> text=Anuluj'); assert.ok(await p.evaluate(() => localStorage['rowno.records']));
  await p.click('text=Usuń dane z tego'); await p.click('dialog button[value=yes]'); await p.waitForSelector('.start');
  await p.fill('[data-form=start] [name=kg]', '100'); await p.fill('[data-form=start] [name=goal]', '95'); await p.click('text=Zaczynam'); await p.click('nav >> text=Ustawienia'); await p.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await p.waitForSelector('#toast >> text=To nie jest kopia');
  // przypomnienia: zapis, przełącznik, synchronizacja, niezapisany plan obok zostaje
  await a.click('nav >> text=Ustawienia'); await a.fill('[name=rules]', 'Niezapisane'); await a.click('[data-act=remAdd]'); await a.click('[data-k=custom]'); await a.click('dialog .btn.main'); assert.match(await a.textContent('dialog .err'), /Wpisz, o czym/);
  await a.fill('dialog [name=title]', '<b>Leki</b>'); await a.fill('dialog [name=time]', '08:15'); await a.click('[data-day="6"]'); await a.click('dialog .btn.main');
  assert.match(await a.textContent('#reminders'), /<b>Leki<\/b>.*08:15, pn, śr, pt, nd/); assert.equal(await a.inputValue('[name=rules]'), 'Niezapisane');
  await a.click('[data-act=remToggle]'); assert.equal(await a.getAttribute('.switch', 'aria-checked'), 'false'); await a.waitForTimeout(1900);
  const sv = g.post({ key: g.props.KEY, records: [] }).records.find(r => r.id === 'settings').value; assert.equal(sv.reminders[0].on, false); assert.equal(sv.tz, 'Europe/Warsaw');
  await a.click('[data-act=pushOn]'); await a.waitForSelector('[data-act=pushTest]'); await a.waitForTimeout(400);
  await a.click('[data-act=pushTest]'); await a.waitForFunction(() => /Wysłane/.test(document.querySelector('#reminders').textContent)); assert.equal(g.pushes.at(-1).url, 'https://web.push.apple.com/tel');
  g.push.code = 403; await a.click('[data-act=pushTest]'); await a.waitForFunction(() => /kod 403/.test(document.querySelector('#reminders').textContent)); g.push.code = 201;
  await a.click('[data-act=pushOff]'); await a.waitForSelector('[data-act=pushOn]'); await a.waitForTimeout(500); assert.deepEqual(g.post({ key: g.props.KEY, test: true }).sent, []);
  await a.click('[data-act=pushOn]'); await a.waitForSelector('[data-act=pushTest]'); await a.waitForTimeout(400); assert.equal(g.post({ key: g.props.KEY, test: true }).sent.length, 1);
  // treść powiadomienia w prawdziwym service workerze
  const sw = A.c.serviceWorkers()[0], say = d => sw.evaluate(async d => { const n = new Date(Date.now() - (d.ago ?? 0) * 6e4), time = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); await (await caches.open('dane-rowno')).put('przypomnienia.json', new Response(JSON.stringify({ test: d.test ? Date.now() : 0, reminders: [{ on: d.on ?? true, time, days: [(n.getDay() + 6) % 7], title: 'Orbitrek', body: '10 minut' }] }))); return (await message()).title; }, d);
  assert.deepEqual([await say({}), await say({ ago: 40 }), await say({ ago: 200 }), await say({ on: false }), await say({ test: 1 })], ['Orbitrek', 'Orbitrek', 'Równo', 'Równo', 'Powiadomienia działają']);
  console.log('przepływy OK');
  // wygląd
  for (const [n, o] of [['tel', phone], ['tel-ciemny', { ...phone, colorScheme: 'dark' }], ['maly', { ...phone, viewport: { width: 320, height: 640 } }], ['tablet', { viewport: { width: 820, height: 1180 } }], ['pc', { viewport: { width: 1280, height: 900 } }], ['pc-ciemny', { viewport: { width: 1280, height: 900 }, colorScheme: 'dark' }]]) {
    const { p: q, c } = await dev({ deviceScaleFactor: 2, ...o }); await q.goto(base + '?demo');
    for (const [k, l] of [['dzis', 'Dziś'], ['postep', 'Postęp'], ['ustawienia', 'Ustawienia']]) { const t = q.locator('nav button', { hasText: l }).first(); if (!await t.isVisible()) continue; await t.click(); if (k === 'postep') await q.locator('.chart svg').hover(); await over(q, n + k); await cards(q, n + k); await q.screenshot({ path: `${out}/${n}-${k}.png`, fullPage: !/^pc/.test(n) }); }
    if (n === 'tel' || n === 'maly') { await q.locator('nav button').first().click(); await q.click('text=Dodaj pomiar'); await q.screenshot({ path: `${out}/${n}-okno.png` }); await q.keyboard.press('Escape'); await q.locator('nav button').last().click(); await q.click('[data-act=remAdd]'); await q.screenshot({ path: `${out}/${n}-przyp.png` }); }
    if (/^(tel|maly|tablet)/.test(n)) { // pasek stoi na dole także po przewinięciu i po klawiaturze
      await q.locator('nav button').first().click().catch(() => {}); if (await q.locator('dialog[open]').count()) { await q.keyboard.press('Escape'); await q.locator('nav button').first().click(); }
      const at = () => q.evaluate(() => { const r = document.querySelector('nav').getBoundingClientRect(); return [Math.round(innerHeight - r.bottom), scrollY, document.documentElement.scrollHeight - innerHeight]; });
      assert.deepEqual(await at(), [0, 0, 0], n); assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector('.shell')).position), 'fixed'); await q.evaluate(() => { document.querySelector('.scroll').scrollTop = 400; }); assert.deepEqual(await at(), [0, 0, 0], n);
      const y = await q.evaluate(() => document.querySelector('.scroll').scrollTop); await q.evaluate(() => document.querySelector('[data-h=supper][data-v="2"]').click()); assert.equal(await q.evaluate(() => document.querySelector('.scroll').scrollTop), y);
      assert.notEqual(await q.evaluate(() => getComputedStyle(document.querySelector('nav')).position), 'fixed'); }
    await c.close(); }
  // stany szczególne
  const day = i => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
  for (const [n, kgs, set, want, dark] of [['alarm', [99, 99, 102.5, 103, 103.2], { mode: 'loss', start: 104, goal: 96 }, /Czas wrócić do planu.*Nie odrabiam/], ['cel', [98, 97, 95.9, 95.5], { mode: 'loss', start: 104, goal: 96 }, /Etap zrobiony/], ['utrzymanie', [96.2, 95.8, 97, 96.4, 95.9], { mode: 'keep', start: 104, goal: 96 }, /W zakresie/, 1], ['szybko', [150, 147, 143.5, 141], { mode: 'loss', start: 150, goal: 130 }, /spada bardzo szybko.*słaba energia/]]) {
    const { p: q, c } = await dev({ ...phone, colorScheme: dark ? 'dark' : 'light' });
    const rec = { settings: { id: 'settings', type: 'settings', date: '', value: set, updated: 1 } };
    kgs.forEach((v, i) => { const d = day((kgs.length - 1 - i) * 7); rec['weight:' + d] = { id: 'weight:' + d, type: 'weight', date: d, value: { kg: v, energy: n === 'szybko' ? 1 : 3 }, updated: 1 }; });
    await c.addInitScript(r => { if (!localStorage['rowno.records']) localStorage['rowno.records'] = r; }, JSON.stringify(rec));
    await q.goto(base); assert.match(await q.textContent('.today'), want); await over(q, n);
    await q.screenshot({ path: `${out}/s-${n}.png`, fullPage: true });
    if (n === 'cel') { await q.click('text=Nowy etap'); await q.fill('dialog [name=goal]', '90'); await q.fill('dialog [name=goalDate]', day(-14)); await q.click('dialog .btn.main'); assert.match(await q.textContent('dialog .err'), /za szybko/); await q.fill('dialog [name=goalDate]', ''); await q.click('dialog .btn.main'); assert.match(await q.textContent('.hero'), /Zostało 5,5 kg/); }
    if (n === 'utrzymanie') { await q.click('nav >> text=Postęp'); assert.match(await q.textContent('.progress'), /1 z 1|5 z 5/); await q.screenshot({ path: `${out}/s-utrz-postep.png`, fullPage: true }); }
    await c.close(); }
  console.log('stany OK');
  const { p: s } = await dev({}); await s.goto('file://' + root + '/podglad.html'); await s.waitForSelector('.chart svg'); console.log('podglad OK');
  assert.deepEqual(errs.filter(e => !/404/.test(e)), []); console.log('bez błędów w konsoli'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
