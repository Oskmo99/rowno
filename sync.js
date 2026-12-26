import { store } from './store.js';
export const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

// Przyjmuje też wklejone z otoczeniem: „Klucz: …”, spacje, adres z /u/1/ przy kilku kontach.
export function cleanUrl(t) {
  const m = t.match(/script\.google\.com\/macros\/(?:u\/\d+\/)?s\/([\w-]{6,})\/exec/);
  return m ? `https://script.google.com/macros/s/${m[1]}/exec` : t.trim();
}
export const cleanKey = t => t.replace(/^\s*.*klucz\s*:/i, '').replace(/\s/g, '');

export const makeCode = ({ url, key }) => btoa(`${url}|${key}`);
export function readCode(code) {
  try {
    const [url, key] = atob(code.trim()).split('|');
    return URL_RE.test(url) && /^[\w-]{20,}$/.test(key) ? { url, key } : null;
  } catch { return null; }
}

export async function exchange(cfg, records, extra = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
  try {
    // text/plain: Apps Script nie obsługuje zapytań wstępnych CORS.
    const res = await fetch(cfg.url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: cfg.key, records, ...extra }), signal: ctl.signal,
    });
    const out = await res.json();
    if (!out.ok) throw Object.assign(new Error(out.error || 'server'), { code: out.error });
    if (extra.test) return out.sent ?? null;
    if (!Array.isArray(out.records)) throw new Error('format');
    Object.assign(status, { script: out.v ?? 1, vapid: out.vapid ?? null });
    return out.records;
  } finally { clearTimeout(t); }
}

export const status = { state: 'idle', error: null, last: null, script: null, vapid: null };
let running = false, again = false, timer;

export async function syncNow(onChange) {
  if (!store.sync || store.demo) return;
  if (running) { again = true; return; }
  running = true; status.state = 'busy'; onChange(0);
  const cfg = store.sync;
  let changed = 0;
  try {
    const sent = [...store.dirty].map(id => store.records[id]).filter(Boolean);
    const got = await exchange(cfg, sent);
    if (store.sync === cfg) {
      // Wpis zmieniony w trakcie wysyłania zostaje w kolejce.
      for (const r of sent) if (store.records[r.id]?.updated === r.updated) store.dirty.delete(r.id);
      changed = store.absorb(got);
      Object.assign(status, { state: 'ok', error: null, last: Date.now() });
    }
  } catch (e) {
    Object.assign(status, { state: 'error', error: e.code === 'key' ? 'key' : navigator.onLine ? 'server' : 'offline' });
  }
  running = false;
  onChange(changed);
  if (again) { again = false; syncNow(onChange); }
}
export function syncSoon(onChange) { clearTimeout(timer); timer = setTimeout(() => syncNow(onChange), 1200); }
