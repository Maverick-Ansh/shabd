// Word data: a compact index (all words) plus per-letter detail shards loaded on demand.
let INDEX = null;
const byWord = new Map();   // word -> {w, p, d, h, r}
const shards = new Map();   // letter -> Promise<object>

export async function loadIndex() {
  if (INDEX) return INDEX;
  const res = await fetch('data/index.json');
  INDEX = await res.json();
  for (const [w, p, d, h, r] of INDEX.words) byWord.set(w, { w, p, d, h, r });
  return INDEX;
}
export const lists = () => INDEX.lists;
export const list = (id) => INDEX.lists.find((l) => l.id === id);
export const row = (w) => byWord.get(w);
export const has = (w) => byWord.has(w);
export const allWords = () => INDEX.words.map((r) => r[0]);

export function entry(w) {
  const k = w[0];
  if (!shards.has(k)) {
    shards.set(k, fetch(`data/w/${k}.json`).then((r) => r.json()).catch((e) => { shards.delete(k); throw e; }));
  }
  return shards.get(k).then((d) => d[w] || null);
}
export const entries = (ws) => Promise.all(ws.map(entry));

// search: exact/prefix on the word first, then Hindi meaning, then definitions
export function search(q, limit = 60) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const pre = [], hin = [], def = [];
  for (const r of byWord.values()) {
    if (r.w.startsWith(q)) pre.push(r);
    else if (r.h && r.h.includes(q)) hin.push(r);
    else if (q.length > 2 && r.d.toLowerCase().includes(q)) def.push(r);
  }
  pre.sort((a, b) => (a.w === q ? -1 : b.w === q ? 1 : a.w.length - b.w.length || a.r - b.r));
  def.sort((a, b) => a.r - b.r);
  return [...pre, ...hin, ...def].slice(0, limit);
}

// stable pseudo-random pick for "word of the day"
export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function shuffle(a, seed = Math.random() * 1e9) {
  a = a.slice();
  let s = seed >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
