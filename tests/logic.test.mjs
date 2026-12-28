import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
const W = (...a) => a.map(([date, kg]) => ({ date, kg }));
const S = { mode: 'loss', start: 100, goal: 90, alarmKg: 3, alarmDays: 14 };

test('parsowanie wagi', () => {
  assert.equal(L.parseKg('101,4'), 101.4);
  assert.equal(L.parseKg(' 99.25 '), 99.3);
  for (const x of ['', 'abc', '1014', '10', '1e2', '-90', '400']) assert.equal(L.parseKg(x), null);
});
test('daty: zmiana czasu, przełom roku, poniedziałek', () => {
  assert.equal(L.addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.weekStart('2026-12-27'), '2026-12-21');
  assert.equal(L.weekStart('2026-12-28'), '2026-12-28');
});
test('trend tłumi skok', () => {
  const t = L.trend(W(['2026-01-01', 100], ['2026-01-02', 104]));
  assert.ok(t[1].kg > 100 && t[1].kg < 100.6);
});
test('tempo', () => {
  assert.ok(Math.abs(L.pace(W(['2026-01-01', 100], ['2026-01-08', 99], ['2026-01-15', 98])) + 1) < 1e-9);
  assert.equal(L.pace(W(['2026-01-01', 100], ['2026-01-02', 99], ['2026-01-03', 98])), null);
});
test('alarm: jeden skok to nie alarm, dwa tygodnie tak', () => {
  const base = [['2026-01-01', 97], ['2026-01-08', 97]];
  assert.equal(L.alarm(W(...base), S).level, 'ok');
  assert.equal(L.alarm(W(...base, ['2026-01-15', 100]), S).level, 'watch');
  assert.equal(L.alarm(W(...base, ['2026-01-15', 100], ['2026-01-22', 100.5], ['2026-01-29', 101]), S).level, 'alarm');
  assert.equal(L.alarm(W(...base, ['2026-01-15', 100], ['2026-01-22', 98], ['2026-01-29', 101]), S).level, 'watch');
});
test('alarm w utrzymaniu liczy od celu', () => {
  const s = { ...S, mode: 'keep' };
  assert.equal(L.alarm(W(['2026-01-01', 92.9]), s).level, 'ok');
  assert.equal(L.alarm(W(['2026-01-01', 93]), s).level, 'watch');
});
test('nowy etap nie dziedziczy starego minimum', () => {
  const ws = W(['2025-01-01', 80], ['2025-01-08', 80], ['2026-01-01', 100]);
  assert.equal(L.alarm(ws, { ...S, stageDate: '2026-01-01' }).level, 'ok');
});
test('cel wymaga dwóch pomiarów', () => {
  assert.equal(L.goalReached(W(['2026-01-01', 91], ['2026-01-08', 90]), S), false);
  assert.equal(L.goalReached(W(['2026-01-01', 90], ['2026-01-08', 89.8]), S), true);
});
test('zbyt szybkie tempo', () => {
  assert.equal(L.tooFast(W(['2026-01-01', 100], ['2026-01-08', 98], ['2026-01-15', 96])), true);
  assert.equal(L.tooFast(W(['2026-01-01', 100], ['2026-01-08', 99.4], ['2026-01-15', 98.8])), false);
});
test('scalanie: nowszy wygrywa, usunięcie zostaje, śmieci odpadają', () => {
  const r = (updated, kg, deleted) => ({ id: 'weight:2026-01-01', type: 'weight', date: '2026-01-01', value: { kg }, updated, deleted });
  const a = { 'weight:2026-01-01': r(5, 90, true) };
  assert.equal(L.merge(a, [r(4, 91)])['weight:2026-01-01'].deleted, true);
  assert.equal(L.merge(a, [r(6, 91)])['weight:2026-01-01'].value.kg, 91);
  assert.equal(Object.keys(L.merge({}, [null, {}, r(1, 9999), { ...r(1, 90), date: '<b>' }])).length, 0);
});
test('orbitrek liczony od poniedziałku', () => {
  const c = d => ({ [`check:${d}:bike`]: { value: { level: 1 } } });
  const rec = { 'check:2026-12-23:bike': { value: { level: 3 } }, ...c('2026-12-20'), ...c('2026-12-21'), ...c('2026-12-27') };
  assert.equal(L.bikeWeek(rec, '2026-12-24'), 2);
});

import fs from 'node:fs';
test('numer wersji w aplikacji i w sw.js jest ten sam, a układ nie używa vh', () => {
  const r = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.equal(r('app.js').match(/VERSION = (\d+)/)[1], r('sw.js').match(/rowno-(\d+)/)[1]);
  assert.doesNotMatch(r('style.css').match(/\.shell\{[^}]*\}/g).join(''), /\d[dls]?vh/);
});
