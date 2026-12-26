/**
 * Równo: synchronizacja przez Arkusz Google.
 * 1. W arkuszu: Rozszerzenia → Apps Script, wklej ten plik i zapisz.
 * 2. Uruchom funkcję „przygotuj” i zezwól na dostęp. Klucz pojawi się w dzienniku wykonania.
 * 3. Wdróż → Nowe wdrożenie → Aplikacja internetowa. Wykonaj jako: ja. Dostęp: każdy.
 * Karta „Dane” należy do aplikacji. Nie edytuj jej ręcznie.
 */
var HEAD = ['id', 'typ', 'data', 'zmieniono', 'usunieto', 'json'];

function przygotuj() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', SpreadsheetApp.getActiveSpreadsheet().getId());
  if (!props.getProperty('KEY')) nowyKlucz();
  dane_();
  Logger.log('Klucz: ' + props.getProperty('KEY'));
}

/** Uruchom, gdy klucz wycieknie. Potem połącz urządzenia od nowa. */
function nowyKlucz() {
  var k = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KEY', k);
  Logger.log('Klucz: ' + k);
}

function doGet() { return ContentService.createTextOutput('Równo działa.'); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse(e.postData.contents);
    var key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || typeof body.key !== 'string' || body.key !== key) return out_({ ok: false, error: 'key' });
    lock.waitLock(20000);
    var incoming = Array.isArray(body.records) ? body.records : [];
    if (body.health) incoming = incoming.concat(zdrowie_(body.health));
    var records = scal_(incoming);
    return out_(body.health ? { ok: true } : { ok: true, records: records });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: 'server' });
  } finally {
    lock.releaseLock();
  }
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function plik_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')); }

function dane_() {
  var ss = plik_(), sh = ss.getSheetByName('Dane');
  if (!sh) {
    sh = ss.insertSheet('Dane');
    // Tekst, żeby Arkusze nie zamieniały dat i liczb po swojemu.
    sh.getRange(1, 1, sh.getMaxRows(), HEAD.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function poprawny_(r) {
  return r && typeof r.id === 'string' && /^[a-z]+(:[\w:-]{1,40})?$/.test(r.id) &&
    ['weight', 'check', 'shorts', 'settings', 'health'].indexOf(r.type) >= 0 &&
    /^(\d{4}-\d{2}-\d{2})?$/.test(r.date || '') && isFinite(r.updated) &&
    r.value && typeof r.value === 'object' && JSON.stringify(r.value).length < 5000;
}

function scal_(incoming) {
  var sh = dane_(), n = sh.getLastRow() - 1;
  var rows = n > 0 ? sh.getRange(2, 1, n, HEAD.length).getValues() : [];
  var records = [], at = {};
  rows.forEach(function (r, i) {
    try {
      var rec = { id: r[0], type: r[1], date: r[2], updated: Number(r[3]), deleted: String(r[4]) === '1', value: JSON.parse(r[5]) };
      at[rec.id] = { row: i, rec: records.length };
      records.push(rec);
    } catch (err) { console.warn('Pominięto uszkodzony wiersz ' + (i + 2)); }
  });
  var changed = false;
  incoming.filter(poprawny_).forEach(function (r) {
    var rec = { id: r.id, type: r.type, date: r.date || '', updated: Number(r.updated), deleted: !!r.deleted, value: r.value };
    var line = [rec.id, rec.type, rec.date, String(rec.updated), rec.deleted ? '1' : '0', JSON.stringify(rec.value)];
    var p = at[rec.id];
    if (!p) {
      at[rec.id] = { row: rows.length, rec: records.length };
      rows.push(line); records.push(rec); changed = true;
    } else if (rec.updated > records[p.rec].updated) {
      rows[p.row] = line; records[p.rec] = rec; changed = true;
    }
  });
  if (changed) {
    var need = rows.length + 1 - sh.getMaxRows();
    if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need + 200);
    sh.getRange(2, 1, rows.length, HEAD.length).setNumberFormat('@').setValues(rows);
    pomiary_(records);
  }
  return records;
}

/** Czytelna tabela do podglądu lub pobrania do Excela. Nadpisywana przy każdej zmianie. */
function pomiary_(records) {
  var ss = plik_(), sh = ss.getSheetByName('Pomiary') || ss.insertSheet('Pomiary', 0);
  var energia = ['', 'słaba', 'średnia', 'dobra'];
  var t = records.filter(function (r) { return r.type === 'weight' && !r.deleted; })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; })
    .map(function (r) {
      var note = String(r.value.note || '');
      if (/^[=+\-@]/.test(note)) note = "'" + note;
      return [r.date, Number(r.value.kg), energia[r.value.energy] || '', note];
    });
  sh.clearContents();
  sh.getRange(1, 1, t.length + 1, 4).setValues([['Data', 'Waga (kg)', 'Energia', 'Notatka']].concat(t));
  sh.setFrozenRows(1);
}

/** Dane ze Skrótów na iPhonie: {"key": "...", "health": {"date": "2027-01-05", "steps": "5432"}} */
function zdrowie_(h) {
  var date = String(h.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Zła data: ' + h.date);
  var steps = liczba_(h.steps), minutes = liczba_(h.minutes), v = {};
  if (steps !== null && steps <= 150000) v.steps = Math.round(steps);
  if (minutes !== null && minutes <= 1440) v.minutes = Math.round(minutes);
  return Object.keys(v).length ? [{ id: 'health:' + date, type: 'health', date: date, updated: Date.now(), deleted: false, value: v }] : [];
}
/** Skróty wysyłają liczby zapisane po polsku: „5 432,7”. */
function liczba_(x) {
  if (x === undefined || x === null || x === '') return null;
  var n = Number(String(x).replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) && n >= 0 ? n : null;
}
