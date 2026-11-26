// The Words tab: a calm, full-screen vertical feed. One word per screen, swipe up for the next.
import * as D from './data.js';
import * as St from './store.js';
import { S } from './store.js';
import { $, $$, esc, ICON, highlight, toast, openSheet, closeSheet } from './ui.js';
import { speak, shareText } from './native.js';

const say = (t) => speak(t, { lang: S.settings.accent, rate: S.settings.rate });
export const SCENES = [
  ['morning', 'Morning light'], ['sage', 'Sage garden'], ['blush', 'Blush dusk'], ['mist', 'Sea mist'], ['night', 'Night lamp'],
];
const ABBR = { noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', phrase: 'phr.', 'phrasal verb': 'phr. v.', interjection: 'interj.', proverb: 'prov.' };

function sourceName(src) {
  if (src === 'foryou') return 'For you';
  if (src === 'saved') return 'Saved';
  if (src.startsWith('label:')) return St.label(src.slice(6))?.name || 'Label';
  if (src.startsWith('list:')) return D.list(src.slice(5))?.name || 'List';
  return 'For you';
}

// For you = reviews that are due, then new words from your tracks (round-robin, most useful first)
function queue(src) {
  if (src === 'saved') return D.shuffle(St.savedWords());
  if (src.startsWith('label:')) return D.shuffle((St.label(src.slice(6))?.words || []).slice());
  if (src.startsWith('list:')) {
    const ws = D.list(src.slice(5))?.words || [];
    return [...ws.filter((w) => St.status(w) === 'new'), ...D.shuffle(ws.filter((w) => St.status(w) !== 'new'))];
  }
  const due = St.dueWords().slice(0, 8);
  const qs = (S.settings.tracks.length ? S.settings.tracks : ['business']).map((id) => (D.list(id)?.words || []).filter((w) => St.status(w) === 'new'));
  const out = [...due];
  for (let i = 0; out.length < 600 && qs.some((q) => q.length); i++) {
    const w = qs[i % qs.length].shift();
    if (w && !out.includes(w)) out.push(w);
  }
  return out;
}

function slide(w) {
  const r = D.row(w);
  return `<section class="slide" data-w="${esc(w)}">
    <div class="slide-body">
      <h2 class="fw${w.includes(' ') ? ' phrase' : ''}">${esc(w)}</h2>
      <button class="ipa-pill" data-act="say"><span class="ipa-t"></span>${ICON.speaker}</button>
      <p class="fdef"><span class="fpos">(${esc(ABBR[r.p] || r.p)})</span> ${esc(r.d)}</p>
      ${r.h ? `<p class="fhi">${esc(r.h)}</p>` : ''}
      <p class="fex"></p>
    </div>
    <div class="fact">
      <button data-act="info" aria-label="Details">${ICON.info}</button>
      <button data-act="share" aria-label="Share">${ICON.share}</button>
      <button data-act="save" aria-label="Save" class="${St.isSaved(w) ? 'on' : ''}">${ICON.heart}</button>
      <button data-act="label" aria-label="Label" class="${St.labelsOf(w).length ? 'on' : ''}">${ICON.bookmark}</button>
    </div>
    <div class="heart-pop">${ICON.heart}</div>
  </section>`;
}

async function fill(el) {
  const e = await D.entry(el.dataset.w);
  if (!e) return;
  $('.ipa-t', el).textContent = e.ipa || 'listen';
  const s = e.s.find((x) => x.length < 140) || e.s[0];
  if (s) $('.fex', el).innerHTML = highlight(s, e.f);
  if (e.h.length > 1 && $('.fhi', el)) $('.fhi', el).textContent = e.h.join(' · ');
}

export function feedView(view, { onLabel }) {
  const src = S.settings.feed || 'foryou';
  const words = queue(src);
  let shown = 0;
  document.body.classList.add('feed-mode');
  view.innerHTML = `
    <div class="feed-top">
      <button class="pill" id="feedSrc">${ICON.bookmark}<span>${esc(sourceName(src))}</span><span class="pbar"><i id="pfill"></i></span><b id="pcount"></b></button>
      <button class="round" id="sceneBtn" aria-label="Background">${ICON.palette}</button>
    </div>
    <div class="feed" id="feed"></div>`;
  const feed = $('#feed');
  const progress = () => {
    const n = S.daily.day === St.today() ? S.daily.done.length : 0;
    $('#pcount').textContent = `${Math.min(n, S.settings.goal)}/${S.settings.goal}`;
    $('#pfill').style.width = `${Math.min(100, (100 * n) / S.settings.goal)}%`;
  };
  if (S.daily.day !== St.today()) { S.daily = { day: St.today(), words: [], done: [] }; St.save(); }
  progress();

  const seenTimers = new Map();
  const io = new IntersectionObserver((ents) => {
    for (const en of ents) {
      const el = en.target, w = el.dataset.w;
      if (en.isIntersecting && en.intersectionRatio > 0.6) {
        seenTimers.set(w, setTimeout(() => {
          St.markSeen(w);
          if (!S.daily.done.includes(w)) { S.daily.done.push(w); if (!S.daily.words.includes(w)) S.daily.words.push(w); St.touch(); }
          progress();
          if (S.daily.done.length === S.settings.goal) toast(`Daily goal done: ${S.settings.goal} words 🌿`);
        }, 1500));
        if (el === feed.lastElementChild || el === feed.children[feed.children.length - 4]) more();
      } else clearTimeout(seenTimers.get(w));
    }
  }, { root: feed, threshold: [0, 0.6] });

  const more = () => {
    const next = words.slice(shown, shown + 10);
    shown += next.length;
    for (const w of next) {
      feed.insertAdjacentHTML('beforeend', slide(w));
      const el = feed.lastElementChild;
      fill(el);
      io.observe(el);
    }
    if (!words.length) feed.innerHTML = `<section class="slide"><div class="slide-body"><h2 class="fw" style="font-size:40px">All caught up</h2><p class="fdef">Every word in this feed is learned. Pick another source above.</p></div></section>`;
  };
  more();

  const refresh = (el) => {
    const w = el.dataset.w;
    $('[data-act=save]', el).classList.toggle('on', St.isSaved(w));
    $('[data-act=label]', el).classList.toggle('on', St.labelsOf(w).length > 0);
  };
  feed.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    const el = ev.target.closest('.slide');
    if (!b || !el || !el.dataset.w) return;
    const w = el.dataset.w, act = b.dataset.act;
    if (act === 'say') say(w);
    else if (act === 'info') location.hash = '#/word/' + encodeURIComponent(w);
    else if (act === 'share') {
      const e = await D.entry(w);
      const r = await shareText(w, `${w} ${e.ipa || ''}\n${e.d[0].t}\nहिंदी: ${e.h.join(', ')}\n\n“${e.s[0]}”\n\nvia Shabd`);
      if (r === 'copied') toast('Copied to clipboard');
    } else if (act === 'save') {
      const on = St.toggleSave(w);
      if (on) St.markSeen(w);
      refresh(el);
      toast(on ? 'Saved' : 'Removed');
    } else if (act === 'label') onLabel(w, () => refresh(el));
  });
  // double-tap anywhere on a word to save it
  let lastTap = 0;
  feed.addEventListener('pointerup', (ev) => {
    if (ev.target.closest('button')) return;
    const el = ev.target.closest('.slide');
    if (!el || !el.dataset.w) return;
    const now = Date.now();
    if (now - lastTap < 300) {
      if (!St.isSaved(el.dataset.w)) { St.toggleSave(el.dataset.w); St.markSeen(el.dataset.w); }
      refresh(el);
      const h = $('.heart-pop', el);
      h.classList.remove('go'); void h.offsetWidth; h.classList.add('go');
      lastTap = 0;
    } else lastTap = now;
  });

  $('#sceneBtn').onclick = () => openSheet(`<h3>Background</h3><div class="scenes">${SCENES.map(([id, t]) =>
    `<button class="scene-opt ${(S.settings.scene || 'morning') === id ? 'on' : ''}" data-s="${id}"><span class="scene-sw scene-${id}"></span>${t}</button>`).join('')}</div>`, (sh) => {
    $$('.scene-opt', sh).forEach((b) => { b.onclick = () => { S.settings.scene = b.dataset.s; St.save(); window.applyTheme(); closeSheet(); }; });
  });
  $('#feedSrc').onclick = () => {
    const opts = [['foryou', 'For you · new words + reviews'], ['saved', `Saved · ${St.savedWords().length}`],
      ...S.labels.map((l) => [`label:${l.id}`, `🏷 ${l.name} · ${l.words.length}`]),
      ...D.lists().map((l) => [`list:${l.id}`, l.name])];
    openSheet(`<h3>Words from</h3><div class="source-pick">${opts.map(([id, t]) => `<button class="chip ${id === src ? 'on' : ''}" data-src="${esc(id)}">${esc(t)}</button>`).join('')}</div>`, (sh) => {
      $$('.chip', sh).forEach((b) => { b.onclick = () => { S.settings.feed = b.dataset.src; St.save(); closeSheet(); feedView(view, { onLabel }); }; });
    });
  };
}
