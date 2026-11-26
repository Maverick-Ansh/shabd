// Everything the learner owns: saved words, labels, review schedule, streak, settings.
// Kept in localStorage and mirrored to Capacitor Preferences on Android so it survives WebView cache clears.
import { prefGet, prefSet } from './native.js';

const KEY = 'shabd-state';
const DAY = 86400000;
const blank = () => ({
  v: 1,
  saved: {},          // word -> savedAt (ms)
  labels: [],         // {id, name, color, words: [word]}
  srs: {},            // word -> {b: box 0..6, due: ms, seen: ms, n: reviews, lapses}
  daily: { day: '', words: [], done: [] },
  streak: { last: '', count: 0, best: 0 },
  history: {},        // 'YYYY-MM-DD' -> actions that day
  notes: {},          // word -> the learner's own sentence
  settings: { goal: 5, tracks: ['business', 'workplace', 'power', 'phrases'], rate: 0.95, accent: 'en-US', theme: '', reminder: '', scene: 'morning', feed: 'foryou' },
});

export let S = blank();

function merge(base, data) {
  for (const k of Object.keys(base)) {
    if (data && data[k] !== undefined) {
      base[k] = (typeof base[k] === 'object' && !Array.isArray(base[k]) && base[k] !== null)
        ? Object.assign(base[k], data[k]) : data[k];
    }
  }
  return base;
}

export async function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  if (!raw) raw = await prefGet(KEY);
  if (raw) {
    try { S = merge(blank(), JSON.parse(raw)); } catch { S = blank(); }
  }
  return S;
}

let timer = 0;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const raw = JSON.stringify(S);
    try { localStorage.setItem(KEY, raw); } catch {}
    prefSet(KEY, raw);
  }, 150);
}

export const today = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ---------- activity + streak
export function touch(kind = 'act') {
  const d = today();
  S.history[d] = (S.history[d] || 0) + 1;
  if (S.streak.last !== d) {
    const y = today(Date.now() - DAY);
    S.streak.count = S.streak.last === y ? S.streak.count + 1 : 1;
    S.streak.last = d;
    S.streak.best = Math.max(S.streak.best, S.streak.count);
  }
  save();
  return kind;
}
export function streakNow() {
  const d = today(), y = today(Date.now() - DAY);
  return (S.streak.last === d || S.streak.last === y) ? S.streak.count : 0;
}

// ---------- saved
export const isSaved = (w) => !!S.saved[w];
export function toggleSave(w) {
  if (S.saved[w]) delete S.saved[w]; else S.saved[w] = Date.now();
  save();
  return !!S.saved[w];
}
export const savedWords = () => Object.keys(S.saved).sort((a, b) => S.saved[b] - S.saved[a]);

// ---------- labels
export const COLORS = ['#f2b84b', '#4fd1c5', '#ff7a7a', '#8b8cff', '#5ad19a', '#f78fd2', '#6bb7ff'];
export function addLabel(name, color) {
  const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  S.labels.push({ id, name: name.trim().slice(0, 40), color: color || COLORS[S.labels.length % COLORS.length], words: [] });
  save();
  return id;
}
export const label = (id) => S.labels.find((l) => l.id === id);
export function renameLabel(id, name) { const l = label(id); if (l) { l.name = name.trim().slice(0, 40); save(); } }
export function deleteLabel(id) { S.labels = S.labels.filter((l) => l.id !== id); save(); }
export function setInLabel(id, w, on) {
  const l = label(id);
  if (!l) return;
  const has = l.words.includes(w);
  if (on && !has) { l.words.unshift(w); S.saved[w] = S.saved[w] || Date.now(); }
  if (!on && has) l.words = l.words.filter((x) => x !== w);
  save();
}
export const labelsOf = (w) => S.labels.filter((l) => l.words.includes(w));

// ---------- spaced repetition (Leitner boxes with day intervals)
const STEPS = [0, 1, 3, 7, 16, 35, 90];
export function status(w) {
  const r = S.srs[w];
  if (!r) return 'new';
  return r.b >= 4 ? 'known' : 'learning';
}
export function markSeen(w) {
  if (!S.srs[w]) { S.srs[w] = { b: 0, due: Date.now() + 10 * 60000, seen: Date.now(), n: 0, lapses: 0 }; save(); }
}
export function markKnown(w, on = true) {
  if (on) S.srs[w] = { b: 5, due: Date.now() + STEPS[5] * DAY, seen: Date.now(), n: (S.srs[w]?.n || 0), lapses: S.srs[w]?.lapses || 0 };
  else delete S.srs[w];
  save();
}
// grade: 0 again, 1 hard, 2 good, 3 easy
export function grade(w, g) {
  const r = S.srs[w] || { b: 0, due: 0, seen: Date.now(), n: 0, lapses: 0 };
  if (g === 0) { r.b = 0; r.lapses++; r.due = Date.now() + 10 * 60000; }
  else {
    r.b = Math.min(6, Math.max(1, r.b + (g === 1 ? 0 : g === 2 ? 1 : 2)));
    const days = STEPS[r.b] * (g === 1 ? 0.6 : 1);
    r.due = Date.now() + Math.max(0.5, days) * DAY;
  }
  r.n++;
  S.srs[w] = r;
  touch();
  return r;
}
export const nextIn = (w, g) => {
  const r = S.srs[w] || { b: 0 };
  if (g === 0) return '10m';
  const b = Math.min(6, Math.max(1, r.b + (g === 1 ? 0 : g === 2 ? 1 : 2)));
  const d = STEPS[b] * (g === 1 ? 0.6 : 1);
  return d < 1 ? '12h' : `${Math.round(d)}d`;
};
export const dueWords = () => Object.keys(S.srs).filter((w) => S.srs[w].due <= Date.now()).sort((a, b) => S.srs[a].due - S.srs[b].due);
export const counts = () => {
  let known = 0, learning = 0;
  for (const w in S.srs) (S.srs[w].b >= 4 ? known++ : learning++);
  return { known, learning, saved: Object.keys(S.saved).length };
};

// ---------- backup
export function exportJSON() { return JSON.stringify({ app: 'shabd', exported: new Date().toISOString(), state: S }, null, 1); }
export function importJSON(text) {
  const data = JSON.parse(text);
  const st = data.state || data;
  if (!st || typeof st !== 'object' || !('saved' in st)) throw new Error('Not a Shabd backup file');
  S = merge(blank(), st);
  save();
}
export function resetAll() { S = blank(); save(); }
