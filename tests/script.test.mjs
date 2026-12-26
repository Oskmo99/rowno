import test from 'node:test'; import assert from 'node:assert/strict'; import { fakeGoogle } from './fake-google.mjs';
const w = (d, kg, updated, x = {}) => ({ id: `weight:${d}`, type: 'weight', date: d, value: { kg, note: '' }, updated, deleted: false, ...x });
test('zły klucz i zepsute zapytanie są odrzucane', () => {
  const g = fakeGoogle();
  for (const key of ['zly', undefined, null, {}]) assert.equal(g.post({ key, records: [] }).error, 'key');
  assert.equal(g.post('nie json').ok, false);
});
test('nowszy wygrywa, usunięcie zostaje, tabela jest czytelna', () => {
  const g = fakeGoogle(), key = g.props.KEY;
  g.post({ key, records: [w('2026-01-01', 90, 5, { value: { kg: 90, note: '=1+1', energy: 3 } }), w('2026-01-02', 89, 5)] });
  g.post({ key, records: [w('2026-01-01', 70, 4), w('2026-01-02', 89, 6, { deleted: true })] });
  const r = g.post({ key, records: [] }).records;
  assert.equal(r.length, 2); assert.equal(r[0].value.kg, 90); assert.equal(r[1].deleted, true);
  assert.deepEqual(g.sheets.Pomiary.g, [['Data', 'Waga (kg)', 'Energia', 'Notatka'], ['2026-01-01', 90, 'dobra', "'=1+1"]]);
});
test('śmieci nie trafiają do arkusza, arkusz sam się powiększa', () => {
  const g = fakeGoogle(), key = g.props.KEY;
  g.post({ key, records: [null, { id: '=cmd' }, w('x', 1, 1)] });
  assert.equal(g.sheets.Dane.g.length, 1);
  g.post({ key, records: Array.from({ length: 1500 }, (_, i) => ({ id: `check:n${i}`, type: 'check', date: '', value: { level: 1 }, updated: 1 })) });
  assert.equal(g.post({ key, records: [] }).records.length, 1500);
});
test('kroki ze Skrótów', () => {
  const g = fakeGoogle(), key = g.props.KEY;
  assert.deepEqual(g.post({ key, health: { date: '2027-01-05T21:00:00+01:00', steps: '5\u00a0432,7', minutes: '31' } }), { ok: true });
  assert.deepEqual(g.post({ key, records: [] }).records[0].value, { steps: 5433, minutes: 31 });
  assert.equal(g.post({ key, health: { date: '5 sty', steps: 1 } }).ok, false);
});

import { createPublicKey, verify } from 'node:crypto';
test('przygotuj można uruchomić ponownie bez zmiany kluczy', () => {
  const g = fakeGoogle(), a = JSON.stringify(g.props); g.ctx.przygotuj();
  assert.equal(JSON.stringify(g.props), a); assert.deepEqual(g.triggers, ['przypomnienia']);
});
const EP = 'https://web.push.apple.com/abc';
const push = (id, endpoint) => ({ id: `push:${id}`, type: 'push', date: '', value: { endpoint }, updated: 1, deleted: false });
const plan = (reminders) => ({ id: 'settings', type: 'settings', date: '', value: { tz: 'Europe/Warsaw', reminders }, updated: 1, deleted: false });
test('podpis powiadomienia sprawdza niezależna biblioteka', () => {
  for (let i = 0; i < 5; i++) {
    const g = fakeGoogle(), key = g.props.KEY;
    assert.equal(g.post({ key, records: [push('a', EP), push('b', 'https://zly.example/x')] }).vapid, g.props.VAPID_PUB);
    assert.deepEqual(g.post({ key, test: true }).sent, [{ id: 'push:a', code: 201 }]);
    const [, t, k] = g.pushes[0].headers.Authorization.match(/^vapid t=(\S+), k=(\S+)$/), pub = Buffer.from(k, 'base64url');
    assert.equal(pub.length, 65);
    const jwk = { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') };
    const [h, p, s] = t.split('.');
    assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
    const c = JSON.parse(Buffer.from(p, 'base64url')); assert.equal(c.aud, 'https://web.push.apple.com'); assert.match(c.sub, /^https:/);
  }
});
test('przypomnienie: raz, o właściwej porze, dniu i strefie; nie, gdy już zrobione', () => {
  const g = fakeGoogle(), key = g.props.KEY, r = { id: '1', kind: 'bike', time: '17:00', days: [0, 2], on: true };
  g.post({ key, records: [push('a', EP), plan([r])] });
  const tick = iso => { g.clock.now = Date.parse(iso); g.pushes.length = 0; g.ctx.przypomnienia(); return g.pushes.length; };
  assert.equal(tick('2027-01-04T15:58:10Z'), 0); // pn, 16:58 w Polsce
  assert.equal(tick('2027-01-04T16:03:10Z'), 1);
  assert.equal(tick('2027-01-04T16:08:10Z'), 0);
  tick('2027-01-05T15:58:00Z'); assert.equal(tick('2027-01-05T16:03:00Z'), 0); // wtorek
  tick('2027-07-05T14:58:00Z'); assert.equal(tick('2027-07-05T15:03:00Z'), 1); // czas letni
  tick('2027-01-06T15:58:00Z');
  g.post({ key, records: [{ id: 'check:2027-01-06:bike', type: 'check', date: '2027-01-06', value: { level: 2 }, updated: 5, deleted: false }] });
  assert.equal(tick('2027-01-06T16:03:00Z'), 0);
});
test('wygasłe urządzenie jest usuwane', () => {
  const g = fakeGoogle(), key = g.props.KEY; g.post({ key, records: [push('a', EP)] });
  g.push.code = 410; g.post({ key, test: true }); g.pushes.length = 0;
  assert.deepEqual(g.post({ key, test: true }).sent, []); assert.equal(g.pushes.length, 0);
});
