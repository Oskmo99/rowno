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
