import { dayNum, addDays } from './logic.js';
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
export const kg = (n, d = 1) => n.toFixed(d).replace('.', ',').replace('-', '−');
export const shortDate = s => `${+s.slice(8)} ${MON[+s.slice(5, 7) - 1]}`;

function step(span) { for (const s of [0.5, 1, 2, 5, 10, 20, 50]) if (span / s <= 5) return s; return 100; }

export function drawChart(el, { ws, tr, settings, days, today }) {
  const from = days ? addDays(today, -days) : ws[0]?.date;
  const idx = ws.map((_, i) => i).filter(i => ws[i].date >= from);
  if (idx.length < 2) {
    el.innerHTML = `<p class="empty">${ws.length < 2 ? 'Wykres pojawi się po drugim pomiarze.' : 'Za mało pomiarów w tym okresie. Wybierz dłuższy.'}</p>`;
    return;
  }
  const W = Math.max(200, el.clientWidth), H = W < 520 ? 230 : 290;
  const m = { l: 38, r: 14, t: 14, b: 26 };
  const x0 = dayNum(ws[idx[0]].date), x1 = Math.max(dayNum(ws[idx.at(-1)].date), x0 + 7);
  const keep = settings.mode === 'keep';
  const vals = idx.flatMap(i => [ws[i].kg, tr[i].kg]).concat(settings.goal, keep ? [settings.goal - settings.alarmKg, settings.goal + settings.alarmKg] : []);
  const lo = Math.min(...vals), hi = Math.max(...vals), st = step(hi - lo || 1);
  const y0 = Math.floor((lo - st * 0.2) / st) * st, y1 = Math.ceil((hi + st * 0.2) / st) * st;
  const X = d => m.l + (dayNum(d) - x0) / (x1 - x0) * (W - m.l - m.r);
  const Y = v => m.t + (y1 - v) / (y1 - y0) * (H - m.t - m.b);
  let s = '';
  for (let v = y0; v <= y1 + 1e-9; v += st) s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tick" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${st < 1 ? kg(v) : v}</text>`;
  const n = Math.min(W < 520 ? 3 : 5, x1 - x0);
  for (let i = 0; i <= n; i++) {
    const d = addDays(ws[idx[0]].date, Math.round((x1 - x0) * i / n));
    s += `<text class="tick" x="${X(d)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}">${shortDate(d)}</text>`;
  }
  if (keep) {
    const a = Y(settings.goal + settings.alarmKg), b = Y(settings.goal - settings.alarmKg);
    s += `<rect class="band" x="${m.l}" y="${a}" width="${W - m.l - m.r}" height="${b - a}"/>`;
  }
  const gy = Y(settings.goal);
  s += `<line class="goal" x1="${m.l}" x2="${W - m.r}" y1="${gy}" y2="${gy}"/>`;
  const label = keep
    ? `<text class="goal-label" x="${m.l + 6}" y="${Y(settings.goal + settings.alarmKg) + 16}">Zakres ${kg(settings.goal - settings.alarmKg)}–${kg(settings.goal + settings.alarmKg)} kg</text>`
    : `<text class="goal-label" x="${m.l + 4}" y="${gy - 6}">Cel ${kg(settings.goal)} kg</text>`;
  s += `<path class="trend" d="${idx.map((i, k) => `${k ? 'L' : 'M'}${X(tr[i].date).toFixed(1)} ${Y(tr[i].kg).toFixed(1)}`).join('')}"/>`;
  s += idx.map(i => `<circle class="dot" cx="${X(ws[i].date)}" cy="${Y(ws[i].kg)}" r="${idx.length > 60 ? 2.5 : 4}"/>`).join('');
  s += label + `<g class="hover" hidden><line class="cross" y1="${m.t}" y2="${H - m.b}"/><circle class="hdot" r="6"/></g>`;
  const a = ws[idx[0]], b = ws[idx.at(-1)];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" tabindex="0" aria-label="Wykres wagi od ${shortDate(a.date)} (${kg(a.kg)} kg) do ${shortDate(b.date)} (${kg(b.kg)} kg). Strzałki przechodzą po pomiarach. Pełna lista jest w historii.">${s}</svg><div class="tip" hidden></div>`;

  const svg = el.firstChild, tip = el.lastChild, h = svg.querySelector('.hover');
  let cur = idx.length - 1;
  const show = k => {
    cur = Math.max(0, Math.min(idx.length - 1, k));
    const w = ws[idx[cur]], x = X(w.date);
    h.removeAttribute('hidden');
    h.firstChild.setAttribute('x1', x); h.firstChild.setAttribute('x2', x);
    h.lastChild.setAttribute('cx', x); h.lastChild.setAttribute('cy', Y(w.kg));
    tip.hidden = false;
    tip.innerHTML = `<b>${kg(w.kg)} kg</b><span>${shortDate(w.date)} ${w.date.slice(0, 4)}</span><span>trend ${kg(tr[idx[cur]].kg)} kg</span>`;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(W - half, x))}px`;
    // Pod punktem, gdy nad nim brakuje miejsca.
    const top = Y(w.kg) - tip.offsetHeight - 14;
    tip.style.top = `${top < 0 ? Y(w.kg) + 14 : top}px`;
  };
  const hide = () => { h.setAttribute('hidden', ''); tip.hidden = true; };
  const move = e => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    let best = 0;
    idx.forEach((i, k) => { if (Math.abs(X(ws[i].date) - px) < Math.abs(X(ws[idx[best]].date) - px)) best = k; });
    show(best);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') show(tip.hidden ? cur : cur - 1);
    else if (e.key === 'ArrowRight') show(tip.hidden ? cur : cur + 1);
    else if (e.key === 'Escape') hide();
    else return;
    e.preventDefault();
  });
}
