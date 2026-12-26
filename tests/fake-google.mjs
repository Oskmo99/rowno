// Minimalna atrapa usług Google, żeby uruchomić prawdziwy Kod.gs poza Google.
import fs from 'node:fs'; import vm from 'node:vm'; import { createHash } from 'node:crypto';
export function fakeGoogle() {
  const props = {}, sheets = {}, triggers = [], pushes = [], push = { code: 201 }, clock = { now: null };
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(FakeDate.now()); } static now() { return clock.now ?? Date.now(); } }
  const mk = () => { const g = []; let max = 1000; const sh = {
    g, getMaxRows: () => max, insertRowsAfter: (_, n) => { max += n; }, setFrozenRows() {}, clearContents: () => { g.length = 0; },
    getLastRow: () => g.length,
    getRange: (r, c, h, w) => ({
      setNumberFormat() { return this; },
      setValues(v) { if (v.length !== h || v.some(x => x.length !== w)) throw Error('rozmiar'); if (r + h - 1 > max) throw Error('poza arkuszem'); v.forEach((x, i) => { g[r - 1 + i] = [...x]; }); return this; },
      getValues: () => Array.from({ length: h }, (_, i) => [...g[r - 1 + i]]) }) }; return sh; };
  const ss = { getId: () => 'X', getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mk()) };
  const ctx = vm.createContext({ console: { error() {}, warn() {} }, Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss }, Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeDigest: (_, t) => [...new Int8Array(createHash('sha256').update(t, 'utf8').digest())],
      base64EncodeWebSafe: x => Buffer.from(typeof x === 'string' ? x : Uint8Array.from(x)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      formatDate: (d, tz, f) => { if (f !== 'yyyy-MM-dd HH:mm u') throw Error(f); const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1}`; } },
    ScriptApp: { getProjectTriggers: () => triggers.map(n => ({ getHandlerFunction: () => n })), newTrigger: n => ({ timeBased() { return this; }, everyMinutes() { return this; }, create: () => triggers.push(n) }) },
    UrlFetchApp: { fetch: (url, o) => { pushes.push({ url, ...o }); return { getResponseCode: () => push.code }; } },
    Date: FakeDate,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) } });
  vm.runInContext(fs.readFileSync(new URL('../apps-script/Kod.gs', import.meta.url), 'utf8'), ctx);
  ctx.przygotuj();
  return { props, sheets, ctx, triggers, pushes, push, clock, post: b => JSON.parse(ctx.doPost({ postData: { contents: typeof b === 'string' ? b : JSON.stringify(b) } }).t) };
}
