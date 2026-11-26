// Integrity check for the generated word data (runs in CI before every APK build).
import fs from 'node:fs';
const read = (p) => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const index = read('data/index.json');
let fails = 0;
const check = (ok, msg) => { if (!ok) { fails++; if (fails < 20) console.error('FAIL', msg); } };
const shards = {};
for (const f of fs.readdirSync(new URL('../data/w/', import.meta.url))) Object.assign(shards, read('data/w/' + f));
const words = new Set(index.words.map((r) => r[0]));
check(words.size > 2000, `only ${words.size} words`);
for (const l of index.lists) {
  check(l.words.length > 100, `list ${l.id} has ${l.words.length} words`);
  for (const w of l.words) check(words.has(w), `${l.id}: ${w} not in index`);
}
let six = 0, hindi = 0;
for (const w of words) {
  const e = shards[w];
  check(e, `${w} has no detail entry`);
  if (!e) continue;
  check(e.d.length >= 1 && e.d.every((d) => d.t && d.p), `${w}: bad definitions`);
  check(e.s.length >= 3 && e.s.length <= 6, `${w}: ${e.s.length} sentences`);
  check(new Set(e.s).size === e.s.length, `${w}: duplicate sentences`);
  for (const s of e.s) check(e.f.some((f) => new RegExp(`\\b${f}\\b`, 'i').test(s)), `${w}: sentence without the word: ${s}`);
  check(e.h.length <= 3, `${w}: too many Hindi meanings`);
  if (e.s.length >= 5) six++;
  if (e.h.length) hindi++;
}
console.log(`${words.size} words, ${index.lists.length} lists, ${(100 * six / words.size).toFixed(1)}% with 5-6 sentences, ${(100 * hindi / words.size).toFixed(1)}% with Hindi`);
if (fails) { console.error(`${fails} failures`); process.exit(1); }
console.log('data ok');
