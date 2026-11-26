// Practice: flashcards with spaced repetition, plus three quiz types built from the real sentences.
import * as D from './data.js';
import * as St from './store.js';
import { S } from './store.js';
import { $, $$, esc, ICON, highlight, blankOut, empty } from './ui.js';
import { speak } from './native.js';

const say = (t) => speak(t, { lang: S.settings.accent, rate: S.settings.rate });
const MODES = [
  ['flash', 'Flashcards', 'See the word, recall the meaning, rate yourself.', 'cards'],
  ['meaning', 'Meaning quiz', 'Pick the right definition.', 'quiz'],
  ['blank', 'Fill the blank', 'Complete a real sentence.', 'blank'],
  ['hindi', 'Hindi → English', 'See the Hindi, pick the English word.', 'hindi'],
];

function sources() {
  const out = [];
  const due = St.dueWords().length;
  out.push(['due', `Due now · ${due}`, due]);
  out.push(['daily', `Today’s words · ${S.daily.words.length}`, S.daily.words.length]);
  out.push(['saved', `Saved · ${St.savedWords().length}`, St.savedWords().length]);
  out.push(['learned', `All learned · ${Object.keys(S.srs).length}`, Object.keys(S.srs).length]);
  for (const l of S.labels) out.push([`label:${l.id}`, `🏷 ${l.name} · ${l.words.length}`, l.words.length]);
  for (const l of D.lists()) out.push([`list:${l.id}`, l.name, l.words.length]);
  return out;
}

function wordsFor(src) {
  if (src === 'due') return St.dueWords();
  if (src === 'daily') return S.daily.words.slice();
  if (src === 'saved') return St.savedWords();
  if (src === 'learned') return D.shuffle(Object.keys(S.srs));
  if (src.startsWith('label:')) return (St.label(src.slice(6))?.words || []).slice();
  if (src.startsWith('list:')) {
    const ws = D.list(src.slice(5))?.words || [];
    const seen = D.shuffle(ws.filter((w) => St.status(w) !== 'new'));
    const fresh = ws.filter((w) => St.status(w) === 'new').slice(0, 30);
    return [...seen.slice(0, 6), ...D.shuffle(fresh)];
  }
  return [];
}

export function practiceView(view, q) {
  const src = sources();
  let pick = q.get('src') || (src[0][2] ? 'due' : S.daily.words.length ? 'daily' : 'list:business');
  const draw = () => {
    const cur = src.find((s) => s[0] === pick) || src[0];
    view.innerHTML = `
      <div class="hello"><h1>Practice</h1><p>Recall beats rereading. Ten minutes a day is enough.</p></div>
      <div class="section-title"><h2>Words from</h2></div>
      <div class="source-pick">${src.map(([id, t, n]) => `<button class="chip ${id === pick ? 'on' : ''}" data-src="${esc(id)}" ${n ? '' : 'style="opacity:.55"'}>${esc(t)}</button>`).join('')}</div>
      <div class="section-title"><h2>Mode</h2></div>
      <div class="modes">${MODES.map(([id, t, d, ic]) => `<a class="mode" href="#/play/${id}/${encodeURIComponent(pick)}"><div class="mi">${ICON[ic]}</div><h3>${t}</h3><p>${d}</p></a>`).join('')}</div>
      ${cur[2] ? '' : `<p class="small muted" style="margin-top:14px">“${esc(cur[1].split(' · ')[0])}” has no words yet. Pick another source.</p>`}`;
    $$('.source-pick .chip', view).forEach((b) => { b.onclick = () => { pick = b.dataset.src; draw(); }; });
  };
  draw();
}

function distractors(r, n, field) {
  const all = D.allWords();
  const out = [], used = new Set([r.w]);
  const vals = new Set([r[field]]);
  for (let tries = 0; out.length < n && tries < 400; tries++) {
    const x = D.row(all[(Math.random() * all.length) | 0]);
    if (used.has(x.w) || !x[field] || vals.has(x[field])) continue;
    if (tries < 250 && x.p !== r.p) continue; // same part of speech makes it harder
    used.add(x.w); vals.add(x[field]); out.push(x);
  }
  return out;
}

export async function playView(view, mode, src) {
  const max = mode === 'flash' ? 20 : 10;
  let words = wordsFor(src).filter(D.has);
  if (mode === 'hindi') words = words.filter((w) => D.row(w).h);
  words = words.slice(0, max);
  if (!words.length) {
    view.innerHTML = empty('cards', 'Nothing to practise here', src === 'due' ? 'No reviews are due. Learn today’s words or save a few, then come back.' : 'This source has no words yet.', '<a class="btn primary" href="#/practice" style="margin-top:14px">Choose another</a>');
    return;
  }
  view.innerHTML = '<div class="loading">Preparing…</div>';
  const ents = (await D.entries(words)).filter(Boolean);
  if (mode !== 'flash') for (const e of ents) St.markSeen(e.w);
  let i = 0, right = 0;
  const missed = [];
  const header = () => `<div class="qhead"><span class="small muted">${i + 1}/${ents.length}</span><div class="bar"><i style="width:${(100 * i / ents.length).toFixed(1)}%"></i></div><span class="small muted">${MODES.find((m) => m[0] === mode)?.[1] || ''}</span></div>`;

  const finish = () => {
    St.touch();
    const pct = mode === 'flash' ? null : Math.round((100 * right) / ents.length);
    view.innerHTML = `<div class="result">
      <div class="big">${pct === null ? `${ents.length}` : `${pct}%`}</div>
      <div style="font-weight:700;font-size:18px">${pct === null ? 'cards reviewed' : `${right} of ${ents.length} right`}</div>
      <p class="muted">${pct === null || pct >= 80 ? 'Strong work. These words will come back just before you forget them.' : 'The missed words are now due again soon. Repetition is the whole game.'}</p></div>
      ${missed.length ? `<div class="section-title"><h2>Review these</h2></div><div class="list">${missed.map((w) => `<a class="wrow" href="#/word/${encodeURIComponent(w)}"><span class="dot learning"></span><div class="grow"><div class="wt">${esc(w)}</div><div class="wd">${esc(D.row(w).d)}</div></div><div class="wh">${esc(D.row(w).h)}</div></a>`).join('')}</div>` : ''}
      <div class="pager"><a class="btn" href="#/practice">Done</a><button class="btn primary" id="again">Go again</button></div>`;
    $('#again').onclick = () => playView(view, mode, src);
  };

  const feedback = (e, ok, sentence) => `<div class="feedback">
      <div class="row"><b style="font-family:var(--serif);font-size:20px" class="grow">${esc(e.w)}</b><span class="${ok ? '' : ''}" style="color:${ok ? 'var(--good)' : 'var(--bad)'};font-weight:700">${ok ? 'Correct' : 'Not quite'}</span></div>
      ${e.h.length ? `<div style="margin-top:4px">${esc(e.h.join(' · '))}</div>` : ''}
      <div class="small muted" style="margin-top:4px"><span class="pos">${esc(e.d[0].p)}</span> ${esc(e.d[0].t)}</div>
      ${sentence ? `<p style="font-family:var(--serif);margin:10px 0 0">${highlight(sentence, e.f)}</p>` : ''}
    </div><button class="btn primary block" id="next" style="margin-top:12px">${i + 1 < ents.length ? 'Next' : 'See results'}</button>`;

  const step = () => {
    if (i >= ents.length) { finish(); return; }
    const e = ents[i], r = D.row(e.w);
    if (mode === 'flash') {
      view.innerHTML = `${header()}<div class="flash"><div class="face front" id="card">
        <div><div class="prompt-w" style="font-family:var(--serif);font-size:40px;font-weight:700">${esc(e.w)}</div>
        <div class="muted small">${esc(e.p.join(' · '))}</div>
        <button class="btn sm" id="sayw" style="margin-top:14px">${ICON.speaker} Listen</button></div></div></div>
        <button class="btn primary block" id="show" style="margin-top:14px">Show meaning</button>`;
      $('#sayw').onclick = (ev) => { ev.stopPropagation(); say(e.w); };
      const show = () => {
        const s = e.s[(Math.random() * Math.min(3, e.s.length)) | 0];
        $('#card').classList.remove('front');
        $('#card').innerHTML = `<div class="row"><div class="grow" style="font-family:var(--serif);font-size:28px;font-weight:700">${esc(e.w)}</div><button class="icon-btn" id="sayw2">${ICON.speaker}</button></div>
          ${e.h.length ? `<div class="hindi" style="margin-top:6px">${e.h.map((x) => `<span class="hw">${esc(x)}</span>`).join('')}</div>` : ''}
          ${e.d.slice(0, 2).map((d) => `<div style="margin-top:12px"><span class="pos">${esc(d.p)}</span> ${esc(d.t)}</div>`).join('')}
          ${s ? `<p style="font-family:var(--serif);font-size:17px;margin:14px 0 0;border-left:3px solid var(--accent);padding-left:12px">${highlight(s, e.f)}</p>` : ''}`;
        $('#sayw2').onclick = () => say(e.w);
        const labels = [['Again', 0], ['Hard', 1], ['Good', 2], ['Easy', 3]];
        $('#show').outerHTML = `<div class="rate">${labels.map(([t, g]) => `<button class="btn" data-g="${g}">${t}<small>${St.nextIn(e.w, g)}</small></button>`).join('')}</div>`;
        $$('.rate .btn').forEach((b) => {
          b.onclick = () => { const g = +b.dataset.g; St.grade(e.w, g); if (g === 0) missed.push(e.w); i++; step(); };
        });
      };
      $('#show').onclick = show;
      $('#card').onclick = () => { if ($('#show')) show(); };
      return;
    }

    let prompt = '', opts = [], sentence = '';
    if (mode === 'meaning') {
      prompt = `<div class="small muted" style="text-align:center">What does this mean?</div><div class="prompt-w">${esc(e.w)}</div>`;
      opts = D.shuffle([r, ...distractors(r, 3, 'd')]).map((x) => ({ w: x.w, t: x.d }));
    } else if (mode === 'blank') {
      const withForm = e.s.filter((s) => e.f.some((f) => s.toLowerCase().includes(f.toLowerCase())));
      sentence = withForm[(Math.random() * withForm.length) | 0] || e.s[0];
      prompt = `<div class="small muted" style="margin-bottom:10px">Which word or phrase fits? (it may appear in another form, like -s or -ed)</div><div class="prompt-s">${blankOut(sentence, e.f)}</div>`;
      opts = D.shuffle([r, ...distractors(r, 3, 'w')]).map((x) => ({ w: x.w, t: x.w, serif: true }));
    } else {
      prompt = `<div class="small muted" style="text-align:center">Which English word means</div><div class="prompt-h">${esc(e.h.join(' · '))}</div>`;
      opts = D.shuffle([r, ...distractors(r, 3, 'h')]).map((x) => ({ w: x.w, t: x.w, serif: true }));
    }
    view.innerHTML = `${header()}<div class="qcard">${prompt}</div>
      <div class="opts">${opts.map((o) => `<button class="opt ${o.serif ? 'serif' : ''}" data-w="${esc(o.w)}">${esc(o.t)}</button>`).join('')}</div><div id="fb"></div>`;
    $$('.opt').forEach((b) => {
      b.onclick = () => {
        if (view.querySelector('.opt.right')) return;
        const ok = b.dataset.w === e.w;
        $$('.opt').forEach((x) => { if (x.dataset.w === e.w) x.classList.add('right'); });
        if (!ok) { b.classList.add('wrong'); missed.push(e.w); } else right++;
        St.grade(e.w, ok ? 2 : 0);
        $('#fb').innerHTML = feedback(e, ok, sentence || e.s[0]);
        if (ok) say(e.w);
        $('#next').onclick = () => { i++; step(); };
        $('#next').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
    });
  };
  step();
}
