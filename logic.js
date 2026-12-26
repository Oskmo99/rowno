// Czysta logika: bez DOM i bez sieci, żeby dało się ją testować.
const DAY = 86400000;
export const HABITS = ['sleep', 'breakfast', 'meal', 'dinner', 'supper', 'water', 'bike'];

export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const dayNum = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY);
export const addDays = (s, n) => new Date((dayNum(s) + n) * DAY).toISOString().slice(0, 10);
export const weekday = s => (new Date(dayNum(s) * DAY).getUTCDay() + 6) % 7; // pn = 0
export const weekStart = s => addDays(s, -weekday(s));

export function parseKg(text) {
  const t = String(text).trim().replace(',', '.');
  if (!/^\d{2,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Math.round(Number(t) * 10) / 10;
  return n >= 30 && n <= 350 ? n : null;
}

export function weightsOf(records) {
  return Object.values(records)
    .filter(r => r.type === 'weight' && !r.deleted && typeof r.value?.kg === 'number')
    .map(r => ({ date: r.date, kg: r.value.kg, note: r.value.note || '', energy: r.value.energy || 0 }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Średnia wykładnicza zależna od czasu: działa przy ważeniu codziennym i cotygodniowym.
export function trend(ws, tau = 7) {
  let v = null, prev = null;
  return ws.map(w => {
    if (v === null) v = w.kg;
    else v += (1 - Math.exp(-(dayNum(w.date) - prev) / tau)) * (w.kg - v);
    prev = dayNum(w.date);
    return { date: w.date, kg: v };
  });
}

// Tempo w kg/tydzień: prosta najmniejszych kwadratów z ostatnich 28 dni.
export function pace(ws, days = 28) {
  if (ws.length < 3) return null;
  const end = dayNum(ws.at(-1).date);
  const p = ws.filter(w => end - dayNum(w.date) <= days);
  if (p.length < 3 || end - dayNum(p[0].date) < 14) return null;
  const x = p.map(w => dayNum(w.date)), y = p.map(w => w.kg);
  const mx = x.reduce((a, b) => a + b) / x.length, my = y.reduce((a, b) => a + b) / y.length;
  let n = 0, d = 0;
  x.forEach((xi, i) => { n += (xi - mx) * (y[i] - my); d += (xi - mx) ** 2; });
  return (n / d) * 7;
}

// Punkt odniesienia alarmu. Przy chudnięciu najniższa średnia z dwóch kolejnych
// pomiarów (pojedynczy odwodniony dzień nie zaniża progu), przy utrzymaniu cel.
export function reference(ws, s) {
  if (s.mode === 'keep') return s.goal;
  const from = ws.filter(w => !s.stageDate || w.date >= s.stageDate);
  if (!from.length) return null;
  if (from.length === 1) return from[0].kg;
  let m = Infinity;
  for (let i = 1; i < from.length; i++) m = Math.min(m, (from[i].kg + from[i - 1].kg) / 2);
  return m;
}

export function alarm(ws, s) {
  const ref = reference(ws, s);
  if (ref === null || !ws.length) return { level: 'none' };
  const limit = ref + s.alarmKg;
  let i = ws.length;
  while (i > 0 && ws[i - 1].kg >= limit - 1e-9) i--;
  if (i === ws.length) return { level: 'ok', limit };
  const since = ws[i].date, days = dayNum(ws.at(-1).date) - dayNum(since);
  return { level: days >= s.alarmDays ? 'alarm' : 'watch', limit, since, days };
}

// Utrata szybsza niż 1% masy tygodniowo to sygnał, żeby zwolnić.
export function tooFast(ws) {
  const p = pace(ws);
  return p !== null && p < -0.01 * ws.at(-1).kg;
}

export function progress(ws, s) {
  if (!ws.length || s.mode === 'keep' || !(s.start > s.goal)) return null;
  return Math.max(0, Math.min(1, (s.start - ws.at(-1).kg) / (s.start - s.goal)));
}

// Cel uznajemy po dwóch kolejnych pomiarach, nie po jednym szczęśliwym.
export const goalReached = (ws, s) => s.mode !== 'keep' && ws.length >= 2 && ws.slice(-2).every(w => w.kg <= s.goal);

export function requiredPace(kg, goal, today, date) {
  const weeks = (dayNum(date) - dayNum(today)) / 7;
  return weeks > 0 ? (kg - goal) / weeks : null;
}

export function habit(records, date, name) {
  const r = records[`check:${date}:${name}`];
  return r && !r.deleted ? r.value.level : 0; // 0 nie zaznaczono, 1 mało, 2 tak, 3 nie
}
export const done = level => level === 1 || level === 2;
export function bikeWeek(records, date) {
  const s = weekStart(date);
  return [0, 1, 2, 3, 4, 5, 6].filter(i => done(habit(records, addDays(s, i), 'bike'))).length;
}

const valid = r => r && typeof r.id === 'string' && ['weight', 'check', 'shorts', 'settings', 'health', 'push'].includes(r.type)
  && Number.isFinite(r.updated) && r.value !== null && typeof r.value === 'object'
  && r.id !== '__proto__' && /^(\d{4}-\d{2}-\d{2})?$/.test(r.date ?? '');

// Nowszy wpis wygrywa. Usunięcia też są wpisami, więc nie „odżywają”.
export function merge(local, incoming) {
  const out = { ...local };
  for (const r of incoming) {
    if (!valid(r)) continue;
    if (r.type === 'weight' && !(r.value.kg >= 30 && r.value.kg <= 350)) continue;
    if (!out[r.id] || r.updated > out[r.id].updated) out[r.id] = r;
  }
  return out;
}

// Średnia dzienna kroków z 7 pełnych dni przed dzisiaj (dzisiejszy dzień jeszcze trwa).
export function stepsAvg(records, today) {
  const v = [];
  for (let i = 1; i <= 7; i++) {
    const n = records[`health:${addDays(today, -i)}`]?.value.steps;
    if (Number.isFinite(n)) v.push(n);
  }
  return v.length ? { avg: Math.round(v.reduce((a, b) => a + b) / v.length), days: v.length } : null;
}

// Dwa ostatnie pomiary z niską energią: możliwy znak, że jedzenia jest za mało.
export function lowEnergy(records) {
  const w = Object.values(records).filter(r => r.type === 'weight' && !r.deleted)
    .sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-2);
  return w.length === 2 && w.every(r => r.value.energy === 1);
}
