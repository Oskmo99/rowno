/**
 * Równo: synchronizacja przez Arkusz Google.
 * 1. W arkuszu: Rozszerzenia → Apps Script, wklej ten plik i zapisz.
 * 2. Uruchom funkcję „przygotuj” i zezwól na dostęp. Klucz pojawi się w dzienniku wykonania.
 *    Dostęp do zewnętrznych usług i wyzwalaczy jest potrzebny do przypomnień.
 * 3. Wdróż → Nowe wdrożenie → Aplikacja internetowa. Wykonaj jako: ja. Dostęp: każdy.
 * Aktualizacja: podmień kod, uruchom „przygotuj”, a potem Wdróż → Zarządzaj wdrożeniami →
 * ołówek → Wersja: Nowa wersja → Wdróż. Adres i klucz zostają te same.
 * Karta „Dane” należy do aplikacji. Nie edytuj jej ręcznie.
 */
var WERSJA = 2;
var STRONA = 'https://oskmo99.github.io/rowno/';
var HEAD = ['id', 'typ', 'data', 'zmieniono', 'usunieto', 'json'];

function przygotuj() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', SpreadsheetApp.getActiveSpreadsheet().getId());
  if (!props.getProperty('KEY')) nowyKlucz();
  dane_();
  if (!props.getProperty('VAPID_D')) {
    var d = losowa_();
    props.setProperty('VAPID_D', d.toString(16));
    props.setProperty('VAPID_PUB', b64_(punktBajty_(mnoz_(d, G_))));
  }
  var jest = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'przypomnienia'; });
  if (!jest) ScriptApp.newTrigger('przypomnienia').timeBased().everyMinutes(5).create();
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
    if (body.health) return out_({ ok: true });
    if (body.test) return out_({ ok: true, sent: wyslij_(records) });
    return out_({ ok: true, records: records, v: WERSJA, vapid: PropertiesService.getScriptProperties().getProperty('VAPID_PUB') });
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
    ['weight', 'check', 'shorts', 'settings', 'health', 'push'].indexOf(r.type) >= 0 &&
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

// ---------- Przypomnienia ----------

/** Uruchamiana co 5 minut przez wyzwalacz. Wysyła przypomnienia, których pora właśnie minęła. */
function przypomnienia() {
  var props = PropertiesService.getScriptProperties(), now = Date.now();
  var last = Math.max(Number(props.getProperty('OSTATNIO')) || now - 5 * 60000, now - 30 * 60000);
  props.setProperty('OSTATNIO', String(now));
  var records = scal_([]), byId = {};
  records.forEach(function (r) { if (!r.deleted) byId[r.id] = r; });
  var s = byId.settings && byId.settings.value;
  if (!s || !Array.isArray(s.reminders) || !s.reminders.length) return;
  var due = false;
  for (var m = Math.floor(last / 60000) + 1; m <= Math.floor(now / 60000); m++) {
    var p = Utilities.formatDate(new Date(m * 60000), s.tz || 'Europe/Warsaw', 'yyyy-MM-dd HH:mm u').split(' ');
    s.reminders.forEach(function (r) {
      if (!r.on || r.time !== p[1] || r.days.indexOf(Number(p[2]) - 1) < 0) return;
      // Zaznaczone w planie dnia albo zważone dzisiaj: nie ma o czym przypominać.
      var c = byId['check:' + p[0] + ':' + r.kind];
      if (c && c.value.level) return;
      if (r.kind === 'weight' && byId['weight:' + p[0]]) return;
      due = true;
    });
  }
  if (due) wyslij_(records);
}

/** Powiadomienie jest puste: treść dobiera telefon, więc nie widzą jej Apple ani Google. */
function wyslij_(records) {
  var sent = [], dead = [], jwt = {};
  records.filter(function (r) { return r.type === 'push' && !r.deleted; }).forEach(function (r) {
    var m = /^https:\/\/([\w.-]+)\//.exec(r.value.endpoint || '');
    if (!m || !/(^|\.)(push\.apple\.com|fcm\.googleapis\.com|notify\.windows\.com|push\.services\.mozilla\.com)$/.test(m[1])) return;
    var code;
    try {
      var aud = 'https://' + m[1];
      jwt[aud] = jwt[aud] || token_(aud);
      code = UrlFetchApp.fetch(r.value.endpoint, {
        method: 'post', payload: '', muteHttpExceptions: true,
        headers: { TTL: '3600', Urgency: 'high', Authorization: 'vapid t=' + jwt[aud] + ', k=' + PropertiesService.getScriptProperties().getProperty('VAPID_PUB') }
      }).getResponseCode();
    } catch (err) { console.error(err); code = 0; }
    if (code === 404 || code === 410) dead.push({ id: r.id, type: 'push', date: '', value: r.value, updated: Math.max(Date.now(), r.updated + 1), deleted: true });
    sent.push({ id: r.id, code: code });
  });
  if (dead.length) scal_(dead);
  return sent;
}

// ---------- Podpis ES256 (Apps Script nie ma go w bibliotece) ----------
var P_ = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var N_ = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var G_ = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
var ZERO_ = BigInt(0), ONE_ = BigInt(1);

function mod_(a, m) { var r = a % m; return r < ZERO_ ? r + m : r; }
function odwroc_(a, m) {
  var r0 = m, r1 = mod_(a, m), t0 = ZERO_, t1 = ONE_;
  while (r1 > ZERO_) { var q = r0 / r1, x = r0 - q * r1; r0 = r1; r1 = x; x = t0 - q * t1; t0 = t1; t1 = x; }
  return mod_(t0, m);
}
function dodaj_(a, b) {
  if (!a) return b;
  if (!b) return a;
  var l;
  if (a[0] === b[0]) {
    if (a[1] !== b[1]) return null;
    l = BigInt(3) * (a[0] * a[0] - ONE_) * odwroc_(BigInt(2) * a[1], P_); // a = -3
  } else l = (b[1] - a[1]) * odwroc_(b[0] - a[0], P_);
  l = mod_(l, P_);
  var x = mod_(l * l - a[0] - b[0], P_);
  return [x, mod_(l * (a[0] - x) - a[1], P_)];
}
function mnoz_(k, pt) {
  var r = null;
  for (; k > ZERO_; k = k / BigInt(2)) { if (k % BigInt(2) === ONE_) r = dodaj_(r, pt); pt = dodaj_(pt, pt); }
  return r;
}
function bajty_(n) {
  var h = n.toString(16), out = [];
  while (h.length < 64) h = '0' + h;
  for (var i = 0; i < 64; i += 2) { var b = parseInt(h.substr(i, 2), 16); out.push(b > 127 ? b - 256 : b); }
  return out;
}
function liczbaZ_(bytes) { return BigInt('0x' + bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('')); }
function sha_(text) { return liczbaZ_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)); }
function losowa_() {
  var u = '';
  for (var i = 0; i < 4; i++) u += Utilities.getUuid();
  return mod_(sha_(u), N_ - ONE_) + ONE_;
}
function punktBajty_(pt) { return [4].concat(bajty_(pt[0]), bajty_(pt[1])); }
function b64_(x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); }

function token_(aud) {
  var d = BigInt('0x' + PropertiesService.getScriptProperties().getProperty('VAPID_D'));
  var body = b64_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: STRONA }));
  var z = sha_(body), r = ZERO_, s = ZERO_;
  while (r === ZERO_ || s === ZERO_) {
    var k = losowa_();
    r = mod_(mnoz_(k, G_)[0], N_);
    s = mod_(odwroc_(k, N_) * (z + r * d), N_);
  }
  return body + '.' + b64_(bajty_(r).concat(bajty_(s)));
}
