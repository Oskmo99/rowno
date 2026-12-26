import { merge } from './logic.js';
const KEY = 'rowno.records', DIRTY = 'rowno.dirty', SYNC = 'rowno.sync';
const demo = new URLSearchParams(location.search).has('demo') || globalThis.ROWNO_DEMO === true;
const read = (k, d) => { if (demo) return d; try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export const store = {
  demo,
  records: merge({}, Object.values(read(KEY, {}))),
  dirty: new Set(read(DIRTY, [])),
  sync: read(SYNC, null),
  saveFailed: false,

  save() {
    if (demo) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.records));
      localStorage.setItem(DIRTY, JSON.stringify([...this.dirty]));
      this.saveFailed = false;
    } catch { this.saveFailed = true; }
  },
  put(type, date, value, { id = `${type}:${date}`, deleted = false } = {}) {
    // Zawsze nowszy od poprzedniej wersji, nawet gdy zegary urządzeń się różnią.
    const updated = Math.max(Date.now(), (this.records[id]?.updated ?? 0) + 1);
    this.records[id] = { id, type, date, value, updated, deleted };
    this.dirty.add(id);
    this.save();
  },
  absorb(list, { markDirty = false } = {}) {
    const next = merge(this.records, list);
    let n = 0;
    for (const id in next) if (next[id] !== this.records[id]) { n++; if (markDirty) this.dirty.add(id); }
    this.records = next;
    this.save();
    return n;
  },
  setSync(cfg) {
    this.sync = cfg;
    if (cfg) this.dirty = new Set(Object.keys(this.records));
    if (!demo) cfg ? localStorage.setItem(SYNC, JSON.stringify(cfg)) : localStorage.removeItem(SYNC);
    this.save();
  },
  wipe() {
    this.records = {}; this.dirty = new Set(); this.sync = null;
    if (!demo) [KEY, DIRTY, SYNC].forEach(k => localStorage.removeItem(k));
  },
};
