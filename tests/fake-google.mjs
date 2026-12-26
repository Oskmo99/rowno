// Minimalna atrapa usług Google, żeby uruchomić prawdziwy Kod.gs poza Google.
import fs from 'node:fs'; import vm from 'node:vm';
export function fakeGoogle() {
  const props = {}, sheets = {};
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
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss }, Utilities: { getUuid: () => crypto.randomUUID() },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) } });
  vm.runInContext(fs.readFileSync(new URL('../apps-script/Kod.gs', import.meta.url), 'utf8'), ctx);
  ctx.przygotuj();
  return { props, sheets, ctx, post: b => JSON.parse(ctx.doPost({ postData: { contents: typeof b === 'string' ? b : JSON.stringify(b) } }).t) };
}
