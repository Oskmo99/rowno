import * as L from './logic.js';
import { store } from './store.js';
import { syncNow, syncSoon, status, exchange, makeCode, readCode, cleanUrl, cleanKey, URL_RE } from './sync.js';
import { drawChart, kg, shortDate } from './chart.js';
import { pushSupported, pushOn, deviceId, enablePush, renewPush, disablePush, shareWithWorker } from './push.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => L.iso(new Date());
const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const dni = n => `${n} ${plural(n, 'dzień', 'dni', 'dni')}`;

const VERSION = 6; // ten sam numer co w sw.js
const DEFAULTS = {
  mode: 'loss', start: null, goal: null, goalDate: '', stageDate: '', interval: 7, alarmKg: 3, alarmDays: 14, bike: 3, stepsGoal: null,
  habits: ['sleep', 'breakfast', 'meal', 'dinner', 'supper', 'bike'], reminders: [],
  rules: 'Nie opuszczam dwa razy z rzędu.\nNie odrabiam głodówką ani podwójnym treningiem.\nJem w ciągu dnia, żeby nie nadrabiać w nocy.\nNa gorszy dzień robię wersję minimum.',
};
const SHORTS = ['Nie wchodzą', 'Wchodzą', 'Dopinają się', 'Wygodne'];
const ENERGY = ['', 'Słaba', 'Średnia', 'Dobra'];
const settings = () => ({ ...DEFAULTS, ...(store.records.settings?.value ?? {}) });
const setSettings = v => store.put('settings', '', { ...settings(), ...v }, { id: 'settings' });

const ui = { tab: 'today', day: 0, range: 90, more: false, choice: 'loss' };
const app = $('#app'), dlg = $('#dlg');
let formDirty = false, shownDay = today();

// ---------- Dane przykładowe (?demo) ----------
function seedDemo() {
  const t = today(), add = (type, date, value, id = `${type}:${date}`) => { store.records[id] = { id, type, date, value, updated: 1, deleted: false }; };
  const w = [104, 103.6, 103.9, 102.8, 102.5, 101.6, 102.1, 101.3, 100.4, 100.6, 99.7, 99.2, 99.5, 98.6];
  w.forEach((v, i) => add('weight', L.addDays(t, -7 * (w.length - 1 - i) - 1), { kg: v, energy: i % 3 ? 3 : 2, note: { 6: 'Urodziny, słona kolacja', 10: 'Pierwszy pełny tydzień treningów' }[i] || '' }));
  for (let i = 0; i < 14; i++) {
    const d = L.addDays(t, -i);
    if (i) add('health', d, { steps: 4300 + (i * 977) % 3100, minutes: 12 + (i * 7) % 30 });
    L.HABITS.forEach((h, k) => {
      const l = h === 'bike' ? [0, 3, 2, 3, 1, 3, 2][i % 7] : i === 0 ? (k < 3 ? [2, 1, 2][k] : 0) : [2, 2, 1, 2, 3, 2, 2][(i + k * 3) % 7];
      if (l) add('check', d, { level: l }, `check:${d}:${h}`);
    });
  }
  add('shorts', L.addDays(t, -12), { level: 1 });
  add('settings', '', { ...DEFAULTS, start: 104, goal: 96, stageDate: L.addDays(t, -92), goalDate: L.addDays(t, 40), stepsGoal: 5500, reminders: [{ id: 'a', kind: 'bike', title: '', time: '17:00', days: [0, 2, 4], on: true }, { id: 'b', kind: 'weight', title: '', time: '07:30', days: [5], on: true }] }, 'settings');
}

// ---------- Elementy ----------
const icon = {
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4z"/></svg>',
  progress: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v15h16M7.5 9.5l4 4 3-2.5 4.5 5"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/></svg>',
};
const seg = (act, items, cur, label) => `<div class="seg" role="group" aria-label="${label}">${items.map(([v, t]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;

function chip() {
  if (store.demo) return '';
  if (store.saveFailed) return `<button class="chip error" data-act="tab" data-v="settings"><i></i>Brak miejsca, zapis nieudany</button>`;
  if (!store.sync) return `<button class="chip" data-act="tab" data-v="settings"><i></i>Tylko to urządzenie</button>`;
  const n = store.dirty.size;
  const t = status.state === 'busy' ? 'Synchronizuję' : status.state === 'error'
    ? { key: 'Zły klucz', offline: n ? `Offline, czeka: ${n}` : 'Offline', server: 'Błąd synchronizacji' }[status.error]
    : n ? `Czeka: ${n}` : status.last ? 'Zsynchronizowano' : 'Połączono';
  return `<button class="chip ${status.state}" data-act="sync" aria-label="${t}. Synchronizuj teraz"><i></i>${t}</button>`;
}

const SHORT = { sleep: 'Sen', breakfast: 'Śniadanie', meal: 'Posiłek', dinner: 'Obiad', supper: 'Kolacja', water: 'Woda', bike: 'Orbitrek' };
const P = {
  sleep: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>', breakfast: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2.5M12 3v2.5"/>',
  meal: '<path d="M12 8c-2-2-7-1.5-7 4 0 4 2.5 8 5 8 1 0 1.3-.5 2-.5s1 .5 2 .5c2.5 0 5-4 5-8 0-5.5-5-6-7-4zM12 8c0-2 1-4 3-4.5"/>', dinner: '<path d="M4 11h16a8 8 0 0 1-5 7.5V20H9v-1.5A8 8 0 0 1 4 11zM9 4c-1 1.2 1 2.3 0 3.5M14 4c-1 1.2 1 2.3 0 3.5"/>',
  supper: '<path d="M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17 21v-7h-2.5V7c0-2.5 1.5-4 2.5-4z"/>', water: '<path d="M12 3.5c3 3.5 6 6.7 6 10.2a6 6 0 0 1-12 0c0-3.5 3-6.7 6-10.2z"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l3.5-7h5L18 16M9.5 9l3 7H6M14.5 9V6H17"/>', weight: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9.5a5.5 5.5 0 0 1 8 0l-2.5 2.5h-3z"/>', custom: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4"/>',
};
const badge = k => `<span class="badge b-${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg></span>`;
const shownHabits = () => L.HABITS.filter(h => settings().habits.includes(h));
// [nazwa, podpowiedź, etykieta środkowej odpowiedzi]
function habitText(name, date) {
  const weekend = L.weekday(date) > 4;
  if (name === 'bike') {
    const n = L.bikeWeek(store.records, date), g = settings().bike;
    return ['Orbitrek', `${n} z ${g} w tygodniu${n >= g ? ' ✓' : ''}`, '10 min'];
  }
  return {
    sleep: ['Sen', 'Ok. 7 godzin', 'Mało'],
    breakfast: ['Śniadanie', 'Może być małe', 'Mało'],
    meal: ['Drugi posiłek', weekend ? 'Choćby kanapka' : 'W szkole lub w domu', 'Mało'],
    dinner: ['Obiad', weekend ? 'O stałej porze' : 'Zaraz po powrocie', 'Mało'],
    supper: ['Kolacja', 'Nie za późno', 'Mało'],
    water: ['Woda', 'Zamiast słodkich napojów', 'Mało'],
  }[name];
}

function alerts(ws, s) {
  const a = L.alarm(ws, s), out = [];
  const rules = s.rules.split('\n').map(x => x.trim()).filter(Boolean);
  if (a.level === 'alarm') out.push(`<section class="note"><h2>⚠ Czas wrócić do planu</h2><p>Waga jest powyżej ${kg(a.limit)} kg od ${a.days === 1 ? "1 dnia" : dni(a.days)}. To sygnał, żeby zareagować teraz, a nie powód do głodówki.</p>${rules.length ? `<ul>${rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</section>`);
  if (L.tooFast(ws)) out.push('<section class="note"><h2>⚠ Waga spada bardzo szybko</h2><p>To ponad 1% masy ciała tygodniowo. Możliwe, że jesz za mało. Zjedz więcej i omów tempo z lekarzem.</p></section>');
  if (L.lowEnergy(store.records)) out.push('<section class="note"><h2>⚠ Drugi raz z rzędu słaba energia</h2><p>Nie zaciskaj zębów. Sprawdź, czy nie jesz za mało i czy się wysypiasz, a jeśli to nie mija, powiedz o tym lekarzowi.</p></section>');
  if (L.goalReached(ws, s)) out.push(`<section class="note good"><h2>✓ Etap zrobiony: ${kg(s.goal)} kg</h2><p>Zanim ruszysz dalej, warto przez kilka tygodni utrzymać tę wagę.</p><div class="row"><button class="btn main" data-act="keep">Utrzymuję wagę</button><button class="btn" data-act="stage">Nowy etap</button></div></section>`);
  return out.join('');
}

function hero(ws, s, t) {
  const last = ws.at(-1);
  if (!last) return `<section class="card hero"><h2>Brak pomiarów</h2><p class="sub">Dodaj pierwszy, najlepiej rano, przed śniadaniem.</p><button class="btn main wide" data-act="add">Dodaj pomiar</button></section>`;
  const ago = L.dayNum(t) - L.dayNum(last.date), due = s.interval - ago, a = L.alarm(ws, s), p = L.progress(ws, s);
  let say, bar = '';
  if (s.mode === 'keep') {
    const d = last.kg - s.goal;
    say = a.level !== 'ok' ? 'Powyżej zakresu' : d <= -s.alarmKg ? 'Poniżej zakresu' : 'W zakresie';
    bar = `<p class="sub">Zakres: ${kg(s.goal - s.alarmKg)}–${kg(s.goal + s.alarmKg)} kg</p>`;
  } else {
    const left = last.kg - s.goal;
    say = left <= 0 ? 'Cel etapu osiągnięty' : `Zostało ${kg(left)} kg do końca etapu`;
    if (p !== null) bar = `<div class="bar" role="progressbar" aria-label="Postęp etapu" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}"><i style="width:${p * 100}%"></i></div><div class="ends"><span>Start ${kg(s.start)}</span><span>Cel ${kg(s.goal)}${s.goalDate ? `, do ${shortDate(s.goalDate)}` : ''}</span></div>`;
  }
  const watch = a.level === 'watch' ? `<p class="sub mt">Powyżej progu ${kg(a.limit)} kg. Na razie tylko obserwuj, pojedynczy skok to najczęściej woda.</p>` : '';
  const when = due > 0 ? `Następne ważenie za ${dni(due)}` : due === 0 ? 'Dziś dzień ważenia' : 'Czas na ważenie';
  return `<section class="card hero"><p class="sub">${ago === 0 ? 'Dzisiaj' : ago === 1 ? 'Wczoraj' : shortDate(last.date)}</p><p class="big">${kg(last.kg)}<small>kg</small></p><p class="say">${say}</p>${bar}${watch}<button class="btn hero-btn wide" data-act="add">Dodaj pomiar</button><p class="sub" style="text-align:center;margin-top:10px">${when}</p></section>`;
}

function habits(t) {
  const date = L.addDays(t, -ui.day), list = shownHabits();
  const rows = list.map(h => {
    const [title, sub, mid] = habitText(h, date), l = L.habit(store.records, date, h);
    const b = (v, cls, txt) => `<button class="${cls}" data-act="habit" data-h="${h}" data-d="${date}" data-v="${v}" aria-pressed="${l === v}" aria-label="${title}: ${txt.toLowerCase()}">${txt}</button>`;
    const at = settings().reminders.filter(r => r.on && r.kind === h && r.days.includes(L.weekday(date))).map(r => r.time).sort()[0];
    return `<div class="habit">${badge(h)}<div><b>${title}</b><div class="sub">${at ? `O ${at}${h === 'bike' ? `, ${sub.replace(' w tygodniu', '')}` : ''}` : sub}</div></div><div class="do">${b(3, 'no', 'Nie')}${b(1, 'min', mid)}${b(2, '', 'Tak')}</div></div>`;
  }).join('');
  const marked = list.filter(h => L.habit(store.records, date, h)).length;
  const none = d => !list.some(h => L.done(L.habit(store.records, d, h)));
  const had = [2, 3, 4, 5].some(i => !none(L.addDays(t, -i)));
  const back = ui.day === 0 && had && none(L.addDays(t, -1)) && none(t) ? '<p class="sub mt">Wczoraj puste? Nic nie odrabiasz. Dziś wystarczy „Mało”.</p>' : '';
  return `<section class="card"><div class="head"><div><h2>Plan dnia</h2><p class="sub">${marked === list.length ? 'Wszystko zaznaczone' : `Zaznaczone ${marked} z ${list.length}`}</p></div>${seg('day', [[1, 'Wczoraj'], [0, 'Dziś']], ui.day, 'Dzień')}</div>${rows}${back}</section>`;
}

const lastShorts = () => Object.values(store.records).filter(r => r.type === 'shorts' && !r.deleted).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
function shorts() {
  const l = lastShorts();
  return `<section class="card"><h2>Test spodenek</h2><p class="sub">${l ? `Ostatnio: ${shortDate(l.date)}. Przymierz co 2–4 tygodnie.` : 'Przymierz i zaznacz, od czego zaczynasz.'}</p><div class="steps4" role="group" aria-label="Test spodenek">${SHORTS.map((n, i) => `<button data-act="shorts" data-v="${i}" class="${l && i <= l.value.level ? 'on' : ''}" aria-pressed="${l?.value.level === i}">${n}</button>`).join('')}</div></section>`;
}

function progressCol(ws, s, t) {
  const p = L.pace(ws), st = L.stepsAvg(store.records, t), stats = [];
  if (ws.length) {
    if (s.mode === 'keep') {
      const l = ws.filter(w => w.date >= (s.stageDate || '') && L.dayNum(t) - L.dayNum(w.date) <= 90);
      stats.push([`${l.filter(w => Math.abs(w.kg - s.goal) < s.alarmKg).length} z ${l.length}`, 'pomiarów w zakresie']);
    } else if (s.start) { const d = ws.at(-1).kg - s.start; stats.push([`${d > 0 ? '+' : ''}${kg(d)} kg`, 'od startu']); }
    stats.push([p === null ? '–' : `${p > 0.05 ? '+' : ''}${kg(Math.abs(p) < 0.05 ? 0 : p)} kg`, p === null ? 'tempo po 3 pomiarach' : 'na tydzień']);
  }
  if (st) stats.push([st.avg.toLocaleString('pl-PL', { useGrouping: 'always' }), 'kroków dziennie']);
  const days = [6, 5, 4, 3, 2, 1, 0].map(i => L.addDays(t, -i));
  const week = `<div class="week"><span></span>${days.map(d => `<span class="d ${d === t ? 't' : ''}">${['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'][L.weekday(d)]}</span>`).join('')}${shownHabits().map(h => `<span>${SHORT[h]}</span>${days.map(d => { const l = L.habit(store.records, d, h); return `<span class="cell ${['', 'm', 'f', 'x'][l]}" role="img" aria-label="${shortDate(d)}: ${['nie zaznaczono', 'mało', 'tak', 'nie'][l]}">${['', '·', '✓', '–'][l]}</span>`; }).join('')}`).join('')}</div>`;
  const list = ws.map((w, i) => ({ ...w, diff: i ? w.kg - ws[i - 1].kg : null })).reverse();
  const shown = ui.more ? list : list.slice(0, 6);
  return `<section class="card"><div class="head"><h2>Waga</h2>${seg('range', [[30, '1 mies.'], [90, '3 mies.'], [365, 'Rok'], [0, 'Całość']], ui.range, 'Zakres wykresu')}</div>${stats.length ? `<div class="stats">${stats.map(([b, x]) => `<div class="stat"><b>${b}</b><span>${x}</span></div>`).join('')}</div>` : ''}<div class="chart"></div>${ws.length > 1 ? '<div class="legend"><span><i></i>Pomiar</span><span><i class="l"></i>Trend</span></div>' : ''}</section>
  <section class="card"><div class="head"><h2>Ostatnie 7 dni</h2></div>${week}</section>
  <section class="card"><div class="head"><h2>Historia</h2></div>${list.length ? `<ul class="hist">${shown.map(w => `<li><button data-act="edit" data-d="${w.date}" aria-label="Edytuj pomiar z ${shortDate(w.date)}, ${kg(w.kg)} kg"><span>${shortDate(w.date)} ${w.date.slice(0, 4)}</span><span class="diff">${w.diff === null ? '' : `${w.diff > 0 ? '+' : ''}${kg(w.diff)}`}</span><b>${kg(w.kg)} kg</b>${w.note || w.energy ? `<span class="n">${esc([w.energy ? `Energia: ${ENERGY[w.energy].toLowerCase()}` : '', w.note].filter(Boolean).join('. '))}</span>` : ''}</button></li>`).join('')}</ul>${list.length > 6 ? `<button class="btn wide mt" data-act="more">${ui.more ? 'Zwiń' : `Pokaż wszystkie (${list.length})`}</button>` : ''}` : '<p class="empty">Tu pojawią się Twoje pomiary.</p>'}</section>`;
}

const field = (name, label, val, hint = '', extra = 'inputmode="decimal"') => `<label class="f">${label}${hint ? `<span class="hint">${hint}</span>` : ''}<input class="in" name="${name}" value="${esc(val)}" autocomplete="off" ${extra}></label>`;
const num = n => (n == null ? '' : String(n).replace('.', ','));

function connectForm() {
  return `<form data-form="connect"><label class="f">Kod połączenia z drugiego urządzenia<input class="in" name="code" autocomplete="off" autocapitalize="off" spellcheck="false"></label><details class="mt"><summary>Mam adres i klucz</summary>${field('url', 'Adres aplikacji internetowej', '', 'Kończy się na /exec', 'inputmode="url" autocapitalize="off" spellcheck="false"')}${field('key', 'Klucz', '', 'Z dziennika funkcji „przygotuj”', 'autocapitalize="off" spellcheck="false"')}</details><p class="err" role="alert"></p><button class="btn main wide mt">Połącz</button></form>`;
}

function settingsCol(s) {
  const plan = `<form class="card" data-form="settings"><div class="head"><h2>Plan</h2></div>${seg('mode', [['loss', 'Chudnę'], ['keep', 'Utrzymuję wagę']], ui.mode ?? s.mode, 'Tryb')}
  <div class="two">${field('goal', 'Cel (kg)', num(s.goal))}${field('start', 'Start etapu (kg)', num(s.start))}</div>
  ${field('goalDate', 'Termin etapu', s.goalDate, 'Możesz zostawić puste', 'type="date"')}
  <div class="two">${field('interval', 'Ważenie co (dni)', s.interval, '', 'inputmode="numeric"')}${field('bike', 'Orbitrek na tydzień', s.bike, '', 'inputmode="numeric"')}</div>
  <div class="two">${field('alarmKg', 'Alarm od (+kg)', num(s.alarmKg))}${field('alarmDays', 'przez (dni)', s.alarmDays, '', 'inputmode="numeric"')}</div>
  ${field('stepsGoal', 'Cel kroków dziennie', num(s.stepsGoal), 'Średnia z 7 dni, opcjonalnie', 'inputmode="numeric"')}
  <fieldset><legend>W planie dnia pokazuj</legend>${L.HABITS.map(h => `<label class="check"><input type="checkbox" name="habit" value="${h}" ${s.habits.includes(h) ? 'checked' : ''}>${SHORT[h]}</label>`).join('')}</fieldset>
  <label class="f">Moje zasady<span class="hint">Jedna w linii. Aplikacja pokaże je przy alarmie.</span><textarea class="in" name="rules" rows="5" maxlength="1500">${esc(s.rules)}</textarea></label>
  <p class="err" role="alert"></p><button class="btn main wide mt">Zapisz plan</button></form>`;
  const sync = `<section class="card"><div class="head"><h2>Synchronizacja</h2></div>${store.demo ? '<p class="sub">Wyłączona w podglądzie.</p>' : store.sync
    ? `<p class="sub">Połączono z Twoim Arkuszem Google.${status.error === 'key' ? ' Klucz jest nieprawidłowy, połącz urządzenie ponownie.' : status.error === 'server' ? ' Ostatnia próba się nie udała. Dane są bezpieczne na urządzeniu i zostaną wysłane później.' : ''}</p><div class="row mt"><button class="btn main" data-act="sync">Synchronizuj</button><button class="btn" data-act="code">Kopiuj kod dla drugiego urządzenia</button><button class="btn" data-act="unlink">Odłącz</button></div><p class="sub mt">Kod daje pełny dostęp do pomiarów. Traktuj go jak hasło.</p>`
    : `<p class="sub" style="margin-bottom:16px">Dane są teraz tylko na tym urządzeniu.</p>${connectForm()}`}</section>`;
  const data = `<section class="card"><div class="head"><h2>Kopia danych</h2></div><p class="sub">Plik zawiera pomiary i plan, bez klucza synchronizacji.</p><div class="row mt"><button class="btn" data-act="export">Zapisz kopię</button><button class="btn" data-act="import">Wczytaj kopię</button></div><input type="file" id="file" accept=".json,application/json" hidden>${store.demo ? '' : '<button class="btn danger wide mt" data-act="wipe">Usuń dane z tego urządzenia</button>'}</section>`;
  return `${plan}<div style="display:flex;flex-direction:column;gap:14px;min-width:0">${reminderCard()}${sync}${data}<p class="ver">Wersja ${VERSION}</p></div>`;
}

const KINDS = { bike: ['Orbitrek', 'Na gorszy dzień wystarczy 10 minut.'], weight: ['Ważenie', 'Rano, przed śniadaniem.'], breakfast: ['Śniadanie', 'Może być małe.'], meal: ['Drugi posiłek', 'Choćby kanapka.'], dinner: ['Obiad', 'Zjedz, zanim położysz się spać.'], supper: ['Kolacja', 'Żeby nie nadrabiać w nocy.'], water: ['Woda', 'Szklanka wystarczy.'], sleep: ['Pora spać', 'Jutro będzie łatwiej.'], custom: ['Własne', ''] };
const DAYS = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];
const remTitle = r => (r.kind === 'custom' ? r.title : KINDS[r.kind][0]);
const daysText = d => (d.length === 7 ? 'codziennie' : d.join() === '0,1,2,3,4' ? 'pn–pt' : d.join() === '5,6' ? 'weekend' : d.map(x => DAYS[x]).join(', '));
const SCRIPT = 'https://github.com/Oskmo99/rowno/blob/main/apps-script/Kod.gs';
let pushMsg = '';

function pushState() {
  const need = t => `<p class="sub mt">${t}</p>`;
  if (store.demo) return need('W podglądzie powiadomienia są wyłączone.');
  if (!pushSupported()) return need(/iPhone|iPad/.test(navigator.userAgent) ? 'Powiadomienia działają tylko w aplikacji otwartej z ikony na ekranie początkowym.' : 'Ta przeglądarka nie obsługuje powiadomień. Użyj Edge lub Chrome.');
  if (!store.sync) return need('Powiadomienia wysyła Twój skrypt Google, więc najpierw włącz synchronizację.');
  if (status.script === null) return need('Sprawdzam połączenie ze skryptem…');
  if (status.script < 2 || !status.vapid) return `<div class="note mt"><h2>Zaktualizuj skrypt Google</h2><ol><li>Skopiuj <a href="${SCRIPT}" target="_blank" rel="noopener">nowy kod</a> i podmień nim cały stary w Apps Script.</li><li>Zapisz i uruchom <b>przygotuj</b>, zatwierdź dostęp.</li><li>Wdróż → Zarządzaj wdrożeniami → ołówek → Wersja: <b>Nowa wersja</b> → Wdróż.</li></ol><div class="row"><button class="btn" data-act="sync">Sprawdź ponownie</button></div></div>`;
  if (Notification.permission === 'denied') return need('Powiadomienia są zablokowane w ustawieniach systemu. Odblokuj je dla „Równo” i wróć tutaj.');
  return pushOn() ? `<div class="row mt"><button class="btn" data-act="pushTest">Wyślij próbne</button><button class="btn" data-act="pushOff">Wyłącz na tym urządzeniu</button></div>${pushMsg ? need(pushMsg) : ''}` : `<button class="btn main wide mt" data-act="pushOn">Włącz powiadomienia tutaj</button>${pushMsg ? need(pushMsg) : need('Każde urządzenie włączasz osobno.')}`;
}
function reminderCard() {
  const list = [...settings().reminders].sort((a, b) => (a.time < b.time ? -1 : 1));
  return `<section class="card" id="reminders"><div class="head"><div><h2>Przypomnienia</h2><p class="sub">Przychodzą do 5 minut po ustawionej porze. Gdy rzecz jest już zaznaczona, nie przychodzą.</p></div></div>${list.map(r => `<div class="rem">${badge(r.kind)}<button class="rem-main" data-act="remEdit" data-id="${esc(r.id)}"><b>${esc(remTitle(r))}</b><span class="sub">${r.time}, ${daysText(r.days)}</span></button><button class="switch" role="switch" aria-checked="${r.on}" aria-label="${esc(remTitle(r))}, ${r.time}" data-act="remToggle" data-id="${esc(r.id)}"><i></i></button></div>`).join('')}<button class="btn wide mt" data-act="remAdd">Dodaj przypomnienie</button>${pushState()}</section>`;
}
// Tylko ta karta, żeby nie skasować niezapisanego planu obok.
const drawReminders = () => { const el = $('#reminders'); if (el) el.outerHTML = reminderCard(); };
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
function saveReminders(list) { setSettings({ reminders: list, tz: tz() }); tellWorker(); drawReminders(); syncSoon(onSync); }
const tellWorker = (test = 0) => shareWithWorker({ test, reminders: settings().reminders.map(r => ({ on: r.on, time: r.time, days: r.days, title: remTitle(r), body: KINDS[r.kind][1] || 'Przypomnienie z Równo.' })) });

function reminderDialog(id) {
  const all = settings().reminders, cur = all.find(r => r.id === id);
  let kind = cur?.kind ?? 'bike', days = new Set(cur?.days ?? [0, 2, 4]);
  dlg.innerHTML = `<form method="dialog" novalidate><h2>${cur ? 'Zmień przypomnienie' : 'Nowe przypomnienie'}</h2><div class="kinds" role="group" aria-label="O czym przypomnieć">${Object.entries(KINDS).map(([k, [t]]) => `<button type="button" data-k="${k}" aria-pressed="${k === kind}">${badge(k)}${t}</button>`).join('')}</div>
  <div class="own" ${kind === 'custom' ? '' : 'hidden'}>${field('title', 'Treść', cur?.title ?? '', '', 'maxlength="60"')}</div>${field('time', 'Godzina', cur?.time ?? '17:00', '', 'type="time" required')}
  <p class="lbl">Dni</p><div class="days" role="group" aria-label="Dni">${DAYS.map((d, i) => `<button type="button" data-day="${i}" aria-pressed="${days.has(i)}">${d}</button>`).join('')}</div>
  <p class="err" role="alert"></p><div class="row mt">${cur ? '<button type="button" class="btn danger" data-del>Usuń</button>' : '<button type="button" class="btn" data-close>Anuluj</button>'}<button class="btn main">Zapisz</button></div></form>`;
  const f = $('form', dlg), err = $('.err', dlg);
  dlg.onclick = e => {
    const b = e.target.closest('button');
    if (e.target === dlg || b?.dataset.close !== undefined) return dlg.close();
    if (b?.dataset.k) { kind = b.dataset.k; dlg.querySelectorAll('[data-k]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('.own', dlg).hidden = kind !== 'custom'; }
    if (b?.dataset.day) { const d = +b.dataset.day; days.has(d) ? days.delete(d) : days.add(d); b.setAttribute('aria-pressed', days.has(d)); }
    if (b?.dataset.del !== undefined) { dlg.close(); saveReminders(all.filter(r => r !== cur)); toast('Przypomnienie usunięte', () => saveReminders([...settings().reminders, cur])); }
  };
  f.onsubmit = e => {
    e.preventDefault();
    const title = f.title.value.trim();
    if (kind === 'custom' && !title) { err.textContent = 'Wpisz, o czym przypomnieć.'; return f.title.focus(); }
    if (!/^\d{2}:\d{2}$/.test(f.time.value)) { err.textContent = 'Wybierz godzinę.'; return; }
    if (!days.size) { err.textContent = 'Wybierz przynajmniej jeden dzień.'; return; }
    if (!cur && all.length >= 15) { err.textContent = 'To już 15 przypomnień. Usuń któreś, żeby dodać nowe.'; return; }
    const r = { id: cur?.id ?? Date.now().toString(36), kind, title, time: f.time.value, days: [...days].sort(), on: true };
    dlg.close(); saveReminders([...settings().reminders.filter(x => x.id !== r.id), r]);
    toast(store.demo || pushOn() ? 'Zapisano' : 'Zapisano. Włącz jeszcze powiadomienia poniżej');
  };
  dlg.showModal();
}

function startScreen() {
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const loss = ui.choice === 'loss';
  return `<main class="start"><h1>Równo</h1><p>Raz w tygodniu waga, codziennie kilka prostych rzeczy. Reszta to trend.</p>
  ${ios && !installed ? '<div class="note"><h2>Najpierw dodaj ikonę</h2><p>W Safari wybierz Udostępnij, a potem „Do ekranu początkowego”, i otwórz aplikację z ikony. Dane wpisane tutaj tam się nie pojawią.</p></div>' : ''}
  <form class="card" data-form="start">${seg('choice', [['loss', 'Chudnę'], ['keep', 'Utrzymuję wagę']], ui.choice, 'Tryb')}<div class="two">${field('kg', 'Waga dziś (kg)', '')}${field('goal', loss ? 'Cel etapu (kg)' : 'Waga do utrzymania (kg)', '')}</div>${loss ? field('goalDate', 'Termin etapu', '', 'Możesz zostawić puste', 'type="date"') : ''}<p class="err" role="alert"></p><button class="btn main wide mt">Zaczynam</button></form>
  <details class="card"><summary>Mam już dane na innym urządzeniu</summary>${connectForm()}</details></main>`;
}

function render() {
  const t = today(), s = settings();
  if (t !== shownDay) { ui.day = 0; shownDay = t; }
  if (!s.goal) { app.innerHTML = startScreen(); return; }
  const ws = L.weightsOf(store.records), y = scrollY, inner = $('.scroll')?.scrollTop ?? 0;
  const focus = document.activeElement?.dataset?.act ? { ...document.activeElement.dataset } : null;
  const title = { today: 'Dziś', progress: 'Postęp', settings: 'Ustawienia' };
  const long = new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  app.innerHTML = `<div class="shell" data-tab="${ui.tab}"><div class="scroll"><div class="page"><header class="top"><div><h1>${title[ui.tab]}</h1><div class="date">${long}</div></div>${chip()}</header>
  ${store.demo ? '<p class="banner">Podgląd z przykładowymi danymi. Zmiany nie są zapisywane.</p>' : ''}
  <main class="cols">${ui.tab === 'settings' ? `<div class="col settings">${settingsCol(s)}</div>` : `<div class="col today">${alerts(ws, s)}${hero(ws, s, t)}${habits(t)}${shorts()}</div><div class="col progress">${progressCol(ws, s, t)}</div>`}</main></div></div><nav aria-label="Główna">${Object.keys(title).map(k => `<button class="${k === 'progress' ? 'np' : ''}" data-act="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${icon[k]}${title[k]}</button>`).join('')}</nav></div>`;
  formDirty = false;
  chart();
  scrollTo(0, y);
  $('.scroll').scrollTop = inner;
  if (focus) [...app.querySelectorAll(`[data-act="${focus.act}"]`)].find(b => ['v', 'h', 'd'].every(k => b.dataset[k] === focus[k]))?.focus({ preventScroll: true });
}
function chart() {
  const el = $('.chart');
  if (!el || !el.clientWidth) return;
  const ws = L.weightsOf(store.records);
  drawChart(el, { ws, tr: L.trend(ws), settings: settings(), days: ui.range, today: today() });
}

// Odświeżenie po synchronizacji nie może skasować niezapisanego formularza.
function refresh() {
  const typing = document.activeElement?.matches?.('input,textarea');
  if (formDirty || typing) { const c = $('.chip'); if (c) c.outerHTML = chip(); return; }
  render();
}
const onSync = () => {
  refresh(); drawReminders(); tellWorker();
  if (status.state === 'ok') renewPush(status.vapid).then(n => n && syncSoon(onSync));
};
const changed = () => { render(); syncSoon(onSync); };

let toastTimer;
function toast(text, undo) {
  const el = $('#toast');
  el.innerHTML = `<div><span>${esc(text)}</span>${undo ? '<button>Cofnij</button>' : ''}</div>`;
  if (undo) $('button', el).onclick = () => { el.innerHTML = ''; undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.innerHTML = ''; }, undo ? 7000 : 3500);
}

// ---------- Okna ----------
function weightDialog(date) {
  const ws = L.weightsOf(store.records), cur = ws.find(w => w.date === date), base = cur ?? ws.at(-1);
  let energy = cur?.energy ?? 0, confirmed = '';
  dlg.innerHTML = `<form method="dialog" novalidate><h2>${cur ? 'Popraw pomiar' : 'Nowy pomiar'}</h2><div class="dial"><button type="button" data-n="-0.1" aria-label="Mniej o 0,1 kg">−</button><input name="kg" inputmode="decimal" autocomplete="off" aria-label="Waga w kilogramach" value="${base ? kg(base.kg) : ''}"><button type="button" data-n="0.1" aria-label="Więcej o 0,1 kg">+</button></div>
  <p class="sub" style="margin-bottom:6px">Energia w ostatnich dniach</p><div class="seg" role="group" aria-label="Energia">${[1, 2, 3].map(i => `<button type="button" data-e="${i}" aria-pressed="${energy === i}">${ENERGY[i]}</button>`).join('')}</div>
  <div class="mt"></div>${field('date', 'Data', date ?? today(), '', `type="date" max="${today()}"`)}${field('note', 'Notatka', cur?.note ?? '', 'Np. choroba, święta, słona kolacja', 'maxlength="200"')}
  <p class="err" role="alert"></p><div class="row mt">${cur ? '<button type="button" class="btn danger" data-del>Usuń</button>' : '<button type="button" class="btn" data-close>Anuluj</button>'}<button class="btn main">Zapisz</button></div></form>`;
  const f = $('form', dlg), err = $('.err', dlg);
  dlg.onclick = e => {
    const b = e.target.closest('button');
    if (e.target === dlg || b?.dataset.close !== undefined) return dlg.close();
    if (b?.dataset.n) { const v = L.parseKg(f.kg.value); if (v) f.kg.value = kg(Math.round((v + +b.dataset.n) * 10) / 10); }
    if (b?.dataset.e) { energy = energy === +b.dataset.e ? 0 : +b.dataset.e; dlg.querySelectorAll('[data-e]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.e === energy)); }
    if (b?.dataset.del !== undefined) {
      const r = store.records[`weight:${date}`];
      store.put('weight', date, r.value, { deleted: true });
      dlg.close(); changed();
      toast('Pomiar usunięty', () => { store.put('weight', date, r.value); changed(); });
    }
  };
  f.onsubmit = e => {
    e.preventDefault();
    const v = L.parseKg(f.kg.value), d = f.date.value;
    if (!v) { err.textContent = 'Wpisz wagę w kilogramach, np. 98,4.'; return f.kg.focus(); }
    if (!d || d > today()) { err.textContent = 'Wybierz datę, nie późniejszą niż dziś.'; return; }
    const near = ws.filter(w => w.date !== d && w.date !== date).sort((a, b) => Math.abs(L.dayNum(a.date) - L.dayNum(d)) - Math.abs(L.dayNum(b.date) - L.dayNum(d)))[0];
    const taken = d !== date && ws.find(w => w.date === d);
    const stamp = `${v}|${d}`;
    const doubt = taken ? `Z tego dnia jest już pomiar ${kg(taken.kg)} kg i zostanie zastąpiony.` : near && Math.abs(near.kg - v) > 5 ? `To o ${kg(Math.abs(near.kg - v))} kg inaczej niż ${shortDate(near.date)}.` : '';
    if (doubt && confirmed !== stamp) { confirmed = stamp; err.textContent = `${doubt} Jeśli się zgadza, zapisz jeszcze raz.`; return; }
    if (cur && d !== date) store.put('weight', date, store.records[`weight:${date}`].value, { deleted: true });
    store.put('weight', d, { kg: v, note: f.note.value.trim(), energy });
    dlg.close(); changed(); toast('Zapisano');
  };
  dlg.showModal();
  f.kg.focus(); f.kg.select();
}

function stageDialog() {
  const last = L.weightsOf(store.records).at(-1);
  dlg.innerHTML = `<form method="dialog" novalidate><h2>Nowy etap</h2>${field('goal', 'Nowy cel (kg)', '', `Teraz: ${kg(last.kg)} kg. Mniejsze etapy łatwiej utrzymać.`)}${field('goalDate', 'Termin', '', 'Możesz zostawić puste', 'type="date"')}<p class="err" role="alert"></p><div class="row mt"><button type="button" class="btn" data-close>Anuluj</button><button class="btn main">Zaczynam etap</button></div></form>`;
  const f = $('form', dlg);
  dlg.onclick = e => { if (e.target === dlg || e.target.dataset.close !== undefined) dlg.close(); };
  let warned = '';
  f.onsubmit = e => {
    e.preventDefault();
    const g = L.parseKg(f.goal.value), m = checkGoal(last.kg, g, f.goalDate.value, warned);
    if (m) { warned = m.stamp; $('.err', dlg).textContent = m.text; return; }
    setSettings({ mode: 'loss', start: last.kg, goal: g, goalDate: f.goalDate.value, stageDate: last.date });
    dlg.close(); changed();
  };
  dlg.showModal();
}

function checkGoal(from, goal, date, warned) {
  if (!goal) return { text: 'Wpisz cel w kilogramach, np. 96.' };
  if (goal >= from) return { text: 'Cel musi być niższy niż obecna waga. Jeśli chcesz ją zachować, wybierz „Utrzymuję wagę”.' };
  if (date && date <= today()) return { text: 'Termin musi być w przyszłości.' };
  const p = date && L.requiredPace(from, goal, today(), date), stamp = `${goal}|${date}`;
  if (p > from * 0.01 && warned !== stamp) return { stamp, text: `To wymaga ${kg(p)} kg tygodniowo, czyli za szybko. Wybierz późniejszy termin albo zapisz jeszcze raz, jeśli lekarz zatwierdził takie tempo.` };
  return null;
}

function ask(title, text, yes, fn) {
  dlg.innerHTML = `<form method="dialog"><h2>${title}</h2><p>${text}</p><div class="row mt"><button class="btn" value="no">Anuluj</button><button class="btn danger" value="yes">${yes}</button></div></form>`;
  dlg.onclick = null;
  dlg.returnValue = '';
  dlg.addEventListener('close', () => { if (dlg.returnValue === 'yes') fn(); }, { once: true });
  dlg.showModal();
}

async function exportData() {
  const name = `rowno-${today()}.json`;
  const file = new File([JSON.stringify({ app: 'rowno', version: 1, records: Object.values(store.records).filter(r => r.type !== 'push') }, null, 1)], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function importData(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'rowno' || !Array.isArray(d.records)) throw 0;
    const n = store.absorb(d.records, { markDirty: true });
    changed();
    toast(n ? `Wczytano wpisy: ${n}` : 'Wszystko z tej kopii już tu jest');
  } catch { toast('To nie jest kopia z tej aplikacji'); }
}

// ---------- Zdarzenia ----------
const actions = {
  tab: d => { const go = () => { ui.tab = d.v; ui.mode = undefined; formDirty = false; render(); scrollTo(0, 0); $('.scroll').scrollTop = 0; }; formDirty && d.v !== 'settings' ? ask('Porzucić zmiany?', 'Plan nie został zapisany.', 'Porzuć', go) : go(); },
  day: d => { ui.day = +d.v; render(); },
  range: d => { ui.range = +d.v; render(); },
  more: () => { ui.more = !ui.more; render(); },
  add: () => weightDialog(),
  edit: d => weightDialog(d.d),
  habit: d => { const cur = L.habit(store.records, d.d, d.h); store.put('check', d.d, { level: cur === +d.v ? 0 : +d.v }, { id: `check:${d.d}:${d.h}` }); changed(); },
  shorts: d => {
    const t = today(), prev = store.records[`shorts:${t}`];
    store.put('shorts', t, { level: +d.v }); changed();
    toast(`Zapisano: ${SHORTS[+d.v].toLowerCase()}`, () => { store.put('shorts', t, prev?.value ?? { level: 0 }, { deleted: !prev || prev.deleted }); changed(); });
  },
  mode: (d, b) => { ui.mode = d.v; formDirty = true; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
  choice: d => { const f = $('[data-form=start]'), k = f.kg.value; ui.choice = d.v; render(); $('[data-form=start]').kg.value = k; },
  keep: () => { const s = settings(); setSettings({ mode: 'keep', stageDate: today() }); changed(); toast('Tryb utrzymania włączony', () => { setSettings(s); changed(); }); },
  stage: stageDialog,
  sync: () => syncNow(onSync),
  code: async () => {
    const c = makeCode(store.sync);
    try { await navigator.clipboard.writeText(c); toast('Kod skopiowany'); } catch { prompt('Skopiuj kod:', c); }
  },
  unlink: () => ask('Odłączyć synchronizację?', 'Dane zostaną na urządzeniu i w arkuszu, ale przestaną się wymieniać.', 'Odłącz', async () => { if (pushOn()) { await disablePush(); await syncNow(onSync); } store.setSync(null); render(); }),
  remAdd: () => reminderDialog(),
  remEdit: d => reminderDialog(d.id),
  remToggle: d => saveReminders(settings().reminders.map(r => (r.id === d.id ? { ...r, on: !r.on } : r))),
  pushOn: async () => {
    pushMsg = '';
    try { await enablePush(status.vapid); await tellWorker(); toast('Powiadomienia włączone'); syncNow(onSync); } catch (e) { pushMsg = e.code === 'denied' ? 'Bez zgody systemu powiadomienia nie przyjdą.' : 'Nie udało się włączyć. Zamknij aplikację, otwórz ponownie i spróbuj jeszcze raz.'; }
    drawReminders();
  },
  pushOff: async () => { pushMsg = ''; await disablePush(); drawReminders(); syncNow(onSync); },
  pushTest: async () => {
    pushMsg = 'Wysyłam…'; drawReminders();
    await tellWorker(Date.now());
    try {
      const got = await exchange(store.sync, [...store.dirty].map(id => store.records[id]).filter(r => r?.type === 'push'), { test: true });
      const me = got?.find(x => x.id === deviceId());
      pushMsg = me && me.code >= 200 && me.code < 300 ? 'Wysłane. Powinno pojawić się w ciągu minuty.' : `Serwer powiadomień odrzucił wysyłkę (kod ${me?.code ?? 'brak'}). Wyłącz powiadomienia i włącz je ponownie.`;
    } catch { pushMsg = 'Skrypt nie odpowiedział. Sprawdź internet i spróbuj ponownie.'; }
    drawReminders();
  },
  export: exportData,
  import: () => $('#file').click(),
  wipe: () => ask('Usunąć dane z tego urządzenia?', store.sync && !store.dirty.size ? 'Kopia w Arkuszu Google zostanie.' : 'Nie wszystko jest w arkuszu. Najpierw zapisz kopię, bo tych danych nie da się odzyskać.', 'Usuń', async () => { if (pushOn()) { await disablePush(); await syncNow(onSync); } store.wipe(); ui.tab = 'today'; render(); }),
};
app.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act](b.dataset, b); });
app.addEventListener('input', e => { if (e.target.closest('form')) formDirty = true; });
app.addEventListener('change', e => { if (e.target.id === 'file' && e.target.files[0]) { importData(e.target.files[0]); e.target.value = ''; } });

let startWarned = '';
const forms = {
  start(f, err) {
    const w = L.parseKg(f.kg.value), keep = ui.choice === 'keep';
    if (!w) return err('Wpisz dzisiejszą wagę, np. 98,4.');
    const g = L.parseKg(f.goal.value), date = f.goalDate?.value ?? '';
    if (keep && !g) return err('Wpisz wagę, którą chcesz utrzymać.');
    const m = !keep && checkGoal(w, g, date, startWarned);
    if (m) { startWarned = m.stamp; return err(m.text); }
    store.put('weight', today(), { kg: w, note: '', energy: 0 });
    setSettings({ mode: ui.choice, start: w, goal: g, goalDate: date, stageDate: today() });
    navigator.storage?.persist?.();
    changed();
  },
  settings(f, err) {
    const g = L.parseKg(f.goal.value), st = L.parseKg(f.start.value), a = Number(f.alarmKg.value.replace(',', '.')), mode = ui.mode ?? settings().mode;
    const int = (n, lo, hi) => { const v = Number(f[n].value); return Number.isInteger(v) && v >= lo && v <= hi ? v : null; };
    const interval = int('interval', 1, 31), bike = int('bike', 1, 7), alarmDays = int('alarmDays', 1, 60);
    const raw = f.stepsGoal.value.replace(/\s/g, ''), stepsGoal = raw ? Number(raw) : null;
    const habits = [...f.querySelectorAll('[name=habit]:checked')].map(x => x.value);
    if (!g) return err('Cel: wpisz wagę w kilogramach, np. 96.');
    if (!st) return err('Start etapu: wpisz wagę w kilogramach.');
    if (mode === 'loss' && g >= st) return err('Cel musi być niższy niż waga na starcie etapu.');
    if (!interval) return err('Ważenie: podaj od 1 do 31 dni.');
    if (!bike) return err('Orbitrek: podaj od 1 do 7 razy.');
    if (!(a >= 0.5 && a <= 20)) return err('Alarm: podaj od 0,5 do 20 kg.');
    if (!alarmDays) return err('Alarm: podaj od 1 do 60 dni.');
    if (stepsGoal !== null && !(Number.isInteger(stepsGoal) && stepsGoal >= 500 && stepsGoal <= 50000)) return err('Kroki: podaj od 500 do 50 000 albo zostaw puste.');
    if (!habits.length) return err('Plan dnia: zostaw przynajmniej jedną rzecz.');
    setSettings({ mode, habits, goal: g, start: st, goalDate: f.goalDate.value, interval, bike, alarmKg: a, alarmDays, stepsGoal, rules: f.rules.value.trim(), ...(mode !== settings().mode ? { stageDate: today() } : {}) });
    ui.mode = undefined; changed(); toast('Plan zapisany');
  },
  async connect(f, err) {
    const code = f.code.value.trim();
    const cfg = code ? readCode(code) : { url: cleanUrl(f.url.value), key: cleanKey(f.key.value) };
    if (!cfg) return err('Kod jest niepełny. Skopiuj go jeszcze raz w całości.');
    if (!URL_RE.test(cfg.url)) return err('To nie jest pełny adres skryptu. Skopiuj go w Apps Script: Wdróż → Zarządzaj wdrożeniami → Aplikacja internetowa → Kopiuj.');
    if (!cfg.key) return err('Wpisz klucz.');
    const b = $('button.main', f); b.disabled = true; b.textContent = 'Łączę…'; err('');
    try {
      const got = await exchange(cfg, []);
      store.absorb(got); store.setSync(cfg);
      formDirty = false; document.activeElement?.blur(); render(); syncNow(onSync); toast('Połączono');
      if (!settings().goal) toast('Połączono, arkusz jest jeszcze pusty');
    } catch (e) {
      b.disabled = false; b.textContent = 'Połącz';
      err(e.code === 'key' ? 'Klucz się nie zgadza.' : 'Nie udało się połączyć. Sprawdź internet, adres i czy dostęp do wdrożenia ma „Każdy”.');
    }
  },
};
app.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, p = $('.err', f);
  forms[f.dataset.form](f, t => { p.textContent = t; if (t) p.scrollIntoView({ block: 'nearest' }); });
});

// iOS po schowaniu klawiatury potrafi zostawić przesunięte okno. Na telefonie przewija się
// tylko .scroll, więc samo okno zawsze wraca na górę.
const settle = () => { if ($('.scroll') && innerWidth < 960 && !document.activeElement?.matches?.('input,textarea')) scrollTo(0, 0); };
document.addEventListener('focusout', () => setTimeout(settle, 60));
visualViewport?.addEventListener('resize', () => setTimeout(settle, 60));

let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(chart, 120); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (today() !== shownDay) refresh(); syncNow(onSync); } });
addEventListener('online', () => syncNow(onSync));
// Druga karta przeglądarki zapisała dane: wczytaj je, zamiast nadpisać swoimi.
addEventListener('storage', e => {
  if (e.key === 'rowno.records' && e.newValue) { store.records = L.merge(store.records, Object.values(JSON.parse(e.newValue))); refresh(); }
  if (e.key === 'rowno.dirty' && e.newValue) JSON.parse(e.newValue).forEach(id => store.dirty.add(id));
});

if (store.demo) seedDemo();
render();
syncNow(onSync);

if ('serviceWorker' in navigator && !store.demo && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !dlg.open && !formDirty) location.reload(); });
}
