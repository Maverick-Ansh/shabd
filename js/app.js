// Shabd: router + screens.
import * as D from './data.js';
import * as St from './store.js';
import { S } from './store.js';
import { $, $$, esc, ICON, wordRow, highlight, toast, openSheet, closeSheet, sheetOpen, empty } from './ui.js';
import { speak, shareText, downloadFile, onBack, exitApp, isNative, setReminder } from './native.js';
import { practiceView, playView } from './practice.js';
import { feedView, SCENES } from './feed.js';

const view = $('#view');
const say = (text) => speak(text, { lang: S.settings.accent, rate: S.settings.rate });
let ctx = null; // {words, title, from} for prev/next on the word page

// ---------------------------------------------------------------- shell
function applyTheme() {
  const sc = S.settings.scene || 'morning';
  const t = sc === 'night' ? 'dark' : 'light';
  document.documentElement.dataset.scene = sc;
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('shabd-scene', sc); } catch {}
  $('meta[name=theme-color]').content = t === 'light' ? '#f6efe4' : '#10141f';
}
window.applyTheme = applyTheme;
function setTop(title = '', back = false, tab = '') {
  $('#topTitle').textContent = title;
  $('#brand').hidden = !!title;
  $('#backBtn').hidden = !back;
  $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
}
$('#backBtn').onclick = () => history.back();
$('#searchBtn').onclick = () => { location.hash = '#/search'; };
$('#settingsBtn').onclick = () => { location.hash = '#/settings'; };
addEventListener('scroll', () => $('.top').classList.toggle('scrolled', scrollY > 4), { passive: true });

const scrollMem = new Map();
let currentHash = '';
async function route() {
  scrollMem.set(currentHash, scrollY);
  closeSheet();
  document.body.classList.remove('feed-mode');
  currentHash = location.hash || '#/';
  const [path, query = ''] = currentHash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const q = new URLSearchParams(query);
  const [a, b, c] = parts;
  try {
    if (!a) { setTop('', false, 'words'); feedView(view, { onLabel: labelSheet }); }
    else if (a === 'me') await todayView();
    else if (a === 'explore') exploreView();
    else if (a === 'list') listView(b, q);
    else if (a === 'word') await wordView(b);
    else if (a === 'learn') await learnView(Number(b || 0));
    else if (a === 'search') searchView(q.get('q') || '');
    else if (a === 'saved') savedView(b || 'words');
    else if (a === 'label') labelView(b);
    else if (a === 'practice') { setTop('', false, 'practice'); practiceView(view, q); }
    else if (a === 'play') { setTop('Practice', true, 'practice'); await playView(view, b, c || 'due'); }
    else if (a === 'settings') settingsView();
    else await todayView();
  } catch (e) {
    console.error(e);
    view.innerHTML = empty('quiz', 'Something went wrong', esc(e.message || e));
  }
  view.classList.remove('fade-in'); void view.offsetWidth; view.classList.add('fade-in');
  const keep = ['explore', 'list', 'saved', 'label', 'search'].includes(a);
  scrollTo(0, keep ? (scrollMem.get(currentHash) || 0) : 0);
}

// ---------------------------------------------------------------- daily words
function dailyWords() {
  const d = St.today();
  if (S.daily.day !== d) S.daily = { day: d, words: [], done: [] };
  if (S.daily.words.length < S.settings.goal) {   // words swiped in the feed count; top up the rest
    const tracks = S.settings.tracks.length ? S.settings.tracks : ['business'];
    const queues = tracks.map((id) => (D.list(id)?.words || []).filter((w) => St.status(w) === 'new' && !S.daily.words.includes(w)));
    for (let i = 0; S.daily.words.length < S.settings.goal && queues.some((q) => q.length); i++) {
      const w = queues[i % queues.length].shift();
      if (w && !S.daily.words.includes(w)) S.daily.words.push(w);
    }
    St.save();
  }
  return S.daily.words;
}

function wordOfDay() {
  const pool = (D.list('power')?.words || []).slice(0, 900);
  return pool[D.hash('wotd' + St.today()) % pool.length];
}

async function todayView() {
  setTop('', false, 'me');
  const h = new Date().getHours();
  const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const words = dailyWords();
  const done = S.daily.done.length;
  const due = St.dueWords().length;
  const c = St.counts();
  const wotd = wordOfDay();
  const we = await D.entry(wotd);
  view.innerHTML = `
    <div class="hello"><h1>${hello}</h1><p>${done >= words.length && words.length ? 'Today’s words are done. Keep the streak alive with a quick quiz.' : `${words.length - done} new word${words.length - done === 1 ? '' : 's'} waiting for you today.`}</p></div>
    <div class="stats">
      <div class="stat fire"><b>${St.streakNow()}🔥</b><span>day streak</span></div>
      <div class="stat"><b>${c.known + c.learning}</b><span>words learned</span></div>
      <div class="stat"><b>${c.saved}</b><span>saved</span></div>
    </div>
    ${we ? `<a class="wotd" href="#/word/${encodeURIComponent(wotd)}">
      <div class="kicker">Word of the day</div>
      <div class="w">${esc(wotd)}</div>
      <div class="hi">${esc(we.h.join(' · '))}</div>
      <div class="def"><span class="pos">${esc(we.d[0].p)}</span> ${esc(we.d[0].t)}</div>
      ${we.s[0] ? `<div class="ex">${highlight(we.s[0], we.f)}</div>` : ''}
    </a>` : ''}
    <div class="section-title"><h2>Today’s words · ${done}/${words.length}</h2><a href="#/settings">Goal ${S.settings.goal}</a></div>
    <div class="list">${words.map((w) => wordRow(D.row(w))).join('') || '<div class="empty">You have learned every word in your tracks. Pick more tracks in Settings.</div>'}</div>
    <div style="margin-top:12px"><a class="btn primary block" href="#/learn/${Math.min(done, Math.max(0, words.length - 1))}">${done ? (done >= words.length ? 'Review today’s words' : 'Continue learning') : 'Start learning'}</a></div>
    <div class="section-title"><h2>Practice</h2><a href="#/practice">All modes</a></div>
    <div class="card row">
      <div class="licon" style="background:var(--teal-soft);color:var(--teal)">${ICON.cards}</div>
      <div class="grow"><b>${due ? `${due} word${due === 1 ? '' : 's'} due for review` : 'No reviews due'}</b>
      <div class="small muted">${due ? 'Spaced repetition locks words into long-term memory.' : 'Learn or save words and they will come back here for review.'}</div></div>
      ${due ? `<a class="btn sm primary" href="#/play/flash/due">Review</a>` : ''}
    </div>
    ${done ? `<a class="card row" href="#/play/blank/daily" style="display:flex">
      <div class="licon">${ICON.blank}</div><div class="grow"><b>Fill the blank: today’s words</b><div class="small muted">Use each new word inside a real sentence.</div></div>${ICON.next}</a>` : ''}
  `;
}

async function learnView(i) {
  const words = dailyWords();
  if (!words.length) { location.hash = '#/me'; return; }
  i = Math.max(0, Math.min(i, words.length - 1));
  ctx = { words, title: 'Today', learn: true };
  await wordView(words[i], { learnIndex: i });
}

// ---------------------------------------------------------------- explore / lists / search
function exploreView() {
  setTop('', false, 'explore');
  const ls = D.lists();
  view.innerHTML = `
    <a class="search" href="#/search">${ICON.search}<span class="muted">Search ${D.allWords().length.toLocaleString()} words and phrases, or Hindi</span></a>
    <div class="section-title"><h2>Word lists</h2></div>
    <div class="lists">${ls.map((l) => {
      const n = l.words.length, k = l.words.filter((w) => St.status(w) !== 'new').length;
      return `<a class="lcard" href="#/list/${l.id}"><div class="licon">${ICON[l.icon] || ICON.star}</div>
        <div class="grow"><h3>${esc(l.name)}</h3><p>${esc(l.blurb)}</p>
        <div class="row"><div class="bar grow"><i style="width:${(100 * k / n).toFixed(1)}%"></i></div><span class="small muted">${k}/${n}</span></div></div></a>`;
    }).join('')}</div>
    <p class="small muted" style="margin:16px 2px">Lists come from published, corpus-based word lists. Open Settings → About for sources.</p>`;
}

const FILTERS = [['all', 'All'], ['new', 'New'], ['learning', 'Learning'], ['known', 'Known'], ['saved', 'Saved']];
const shown = new Map();
function listView(id, q) {
  const l = D.list(id);
  if (!l) { location.hash = '#/explore'; return; }
  setTop(l.name, true, 'explore');
  const f = q.get('f') || 'all';
  const words = l.words.filter((w) => f === 'all' || (f === 'saved' ? St.isSaved(w) : St.status(w) === f));
  const key = id + f;
  let n = shown.get(key) || 80;
  view.innerHTML = `
    <p class="muted" style="margin:6px 2px 0">${esc(l.blurb)}</p>
    <div class="seg">${FILTERS.map(([k, t]) => `<a class="chip ${k === f ? 'on' : ''}" href="#/list/${id}${k === 'all' ? '' : '?f=' + k}">${t}</a>`).join('')}</div>
    <div class="row" style="margin:8px 0 12px"><a class="btn sm primary" href="#/practice?src=list:${id}">${ICON.bolt} Practice this list</a><span class="small muted grow" style="text-align:right">${words.length} words · most useful first</span></div>
    <div class="list" id="rows"></div>
    <div id="more" style="height:40px"></div>`;
  const rows = $('#rows');
  const render = () => { rows.innerHTML = words.slice(0, n).map((w) => wordRow(D.row(w))).join('') || empty('star', 'Nothing here yet', 'Try another filter.'); };
  render();
  ctx = { words, title: l.name };
  const io = new IntersectionObserver((es) => {
    if (es[0].isIntersecting && n < words.length) { n += 80; shown.set(key, n); render(); }
  });
  io.observe($('#more'));
}

function searchView(q0) {
  setTop('Search', true, 'explore');
  view.innerHTML = `<label class="search">${ICON.search}<input id="q" type="search" placeholder="Type a word or हिंदी meaning" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(q0)}"></label>
    <div class="list" id="res" style="margin-top:12px"></div>`;
  const input = $('#q'), res = $('#res');
  const run = () => {
    const v = input.value;
    history.replaceState(null, '', '#/search' + (v ? '?q=' + encodeURIComponent(v) : ''));
    currentHash = location.hash;
    const r = D.search(v);
    ctx = { words: r.map((x) => x.w), title: 'Search' };
    res.style.display = v ? '' : 'none';
    res.innerHTML = r.map((x) => wordRow(x)).join('') || `<div class="empty">No match for “${esc(v)}”.</div>`;
  };
  input.oninput = run;
  run();
  setTimeout(() => input.focus(), 50);
}

// ---------------------------------------------------------------- word page
async function wordView(w, { learnIndex = -1 } = {}) {
  const e = await D.entry(w);
  if (!e) { view.innerHTML = empty('search', 'Word not found', esc(w)); setTop('', true); return; }
  const inCtx = ctx && ctx.words.includes(w) ? ctx : null;
  const learn = learnIndex >= 0;
  setTop(learn ? `Today · ${learnIndex + 1} of ${ctx.words.length}` : (inCtx ? inCtx.title : ''), true, learn ? 'me' : '');
  if (learn) {
    St.markSeen(w);
    if (!S.daily.done.includes(w)) { S.daily.done.push(w); St.touch(); }
  }
  const link = (x) => (D.has(x.toLowerCase()) ? `<a class="chip link" href="#/word/${encodeURIComponent(x.toLowerCase())}">${esc(x)}</a>` : `<span class="chip">${esc(x)}</span>`);
  const labels = St.labelsOf(w);
  const idx = inCtx ? inCtx.words.indexOf(w) : -1;
  const prevW = idx > 0 ? inCtx.words[idx - 1] : null, nextW = idx >= 0 && idx < inCtx.words.length - 1 ? inCtx.words[idx + 1] : null;
  const href = (x, i) => (learn ? `#/learn/${i}` : `#/word/${encodeURIComponent(x)}`);
  view.innerHTML = `
    <div class="whead">
      <div class="row"><div class="w grow${e.w.includes(' ') ? ' phrase' : ''}">${esc(e.w)}</div>
        <button class="icon-btn" id="say" aria-label="Pronounce" style="background:var(--accent-soft);color:var(--accent);width:48px;height:48px;border-radius:15px">${ICON.speaker}</button></div>
      <div class="poses">${e.ipa ? `<span class="ipa">${esc(e.ipa)}</span>` : ''}${e.p.map((p) => `<span class="pos">${esc(p)}</span>`).join('<span class="muted">·</span>')}</div>
      ${e.h.length ? `<div class="hindi"><span class="tag">हिंदी</span>${e.h.map((x) => `<span class="hw">${esc(x)}</span>`).join('')}</div>` : ''}
    </div>
    <div class="actions">
      <button class="btn ${St.isSaved(w) ? 'on' : ''}" id="saveBtn">${ICON.bookmark}<span>${St.isSaved(w) ? 'Saved' : 'Save'}</span></button>
      <button class="btn ${labels.length ? 'on' : ''}" id="labelBtn">${ICON.tag}<span>${labels.length ? labels.length + ' label' + (labels.length > 1 ? 's' : '') : 'Label'}</span></button>
      <button class="btn ${St.status(w) === 'known' ? 'on' : ''}" id="knowBtn">${ICON.check}<span>${St.status(w) === 'known' ? 'Known' : 'I know it'}</span></button>
    </div>
    ${labels.length ? `<div class="chips" style="margin-top:8px">${labels.map((l) => `<a class="chip" href="#/label/${l.id}"><span class="swatch" style="background:${l.color}"></span>${esc(l.name)}</a>`).join('')}</div>` : ''}
    <div class="section-title"><h2>Meaning</h2></div>
    <div class="card">${e.d.map((d, i) => `<div class="sense"><div class="n">${i + 1}</div><div class="grow"><div class="pos">${esc(d.p)}</div><div class="t">${esc(d.t)}</div>${d.x ? `<div class="x">“${esc(d.x)}”</div>` : ''}</div></div>`).join('')}</div>
    <div class="section-title"><h2>How it’s used · ${e.s.length} real sentences</h2></div>
    <div class="card">${e.s.map((s, i) => `<div class="sent"><p>${highlight(s, e.f)}</p><button class="say" data-i="${i}" aria-label="Listen">${ICON.speaker}</button></div>`).join('')}
      <div class="src-note">Real sentences from the Tatoeba project and the Leipzig news corpus.</div></div>
    <div class="section-title"><h2>Your sentence</h2><span class="small muted" id="noteSaved"></span></div>
    <textarea class="field note" id="note" rows="3" placeholder="Write your own sentence with “${esc(e.w)}”. Using a word is how you own it.">${esc(S.notes[w] || '')}</textarea>
    ${e.syn.length ? `<div class="section-title"><h2>Similar words</h2></div><div class="chips">${e.syn.map(link).join('')}</div>` : ''}
    ${e.ant.length ? `<div class="section-title"><h2>Opposites</h2></div><div class="chips">${e.ant.map(link).join('')}</div>` : ''}
    <div class="section-title"><h2>Found in</h2></div>
    <div class="chips">${e.l.map((id) => `<a class="chip" href="#/list/${id}">${esc(D.list(id)?.name || id)}</a>`).join('')}</div>
    ${inCtx ? `<div class="pager">
      ${prevW ? `<a class="btn" href="${href(prevW, idx - 1)}">${ICON.prev} ${learn ? 'Back' : esc(prevW)}</a>` : ''}
      ${nextW ? `<a class="btn primary" href="${href(nextW, idx + 1)}">${learn ? 'Next word' : esc(nextW)} ${ICON.next}</a>`
        : learn ? `<a class="btn primary" href="#/play/blank/daily">Quiz me on these ${ICON.next}</a>` : ''}
    </div>` : ''}`;
  $('#say').onclick = () => say(e.w);
  $$('.sent .say').forEach((b) => { b.onclick = () => say(e.s[+b.dataset.i]); });
  $('#saveBtn').onclick = () => {
    const on = St.toggleSave(w);
    if (on) St.markSeen(w);
    toast(on ? 'Saved' : 'Removed from saved');
    wordView(w, { learnIndex });
  };
  $('#knowBtn').onclick = () => {
    const on = St.status(w) !== 'known';
    St.markKnown(w, on);
    if (on) St.touch();
    toast(on ? 'Marked as known' : 'Back to learning');
    wordView(w, { learnIndex });
  };
  $('#labelBtn').onclick = () => labelSheet(w, () => wordView(w, { learnIndex }));
  $('#note').oninput = (ev) => {
    const v = ev.target.value.trim();
    if (v) S.notes[w] = v; else delete S.notes[w];
    if (v) St.markSeen(w);
    St.save();
    $('#noteSaved').textContent = v ? 'Saved' : '';
  };
  $('#note').onchange = () => { if (S.notes[w]) St.touch(); };
}

function labelSheet(w, after) {
  const body = () => `
    <h3>Add “${esc(w)}” to labels</h3>
    <div>${S.labels.map((l) => `<label class="check"><input type="checkbox" data-id="${l.id}" ${l.words.includes(w) ? 'checked' : ''}><span class="swatch" style="background:${l.color}"></span><span class="grow">${esc(l.name)}</span><span class="small muted">${l.words.length}</span></label>`).join('') || '<p class="muted">No labels yet. Make your first one below, for example “Meetings”, “Emails” or “Interview”.</p>'}</div>
    <div class="row" style="margin-top:12px"><input class="field" id="newLabel" placeholder="New label name" maxlength="40"><button class="btn primary" id="addLabel">${ICON.plus}</button></div>
    <button class="btn block" id="doneLabels" style="margin-top:12px">Done</button>`;
  openSheet(body(), (sh) => {
    const bind = () => {
      $$('input[type=checkbox]', sh).forEach((c) => { c.onchange = () => { St.setInLabel(c.dataset.id, w, c.checked); St.markSeen(w); }; });
      const add = () => {
        const name = $('#newLabel', sh).value.trim();
        if (!name) return;
        const id = St.addLabel(name);
        St.setInLabel(id, w, true);
        St.markSeen(w);
        sh.innerHTML = body();
        bind();
      };
      $('#addLabel', sh).onclick = add;
      $('#newLabel', sh).onkeydown = (ev) => { if (ev.key === 'Enter') add(); };
      $('#doneLabels', sh).onclick = () => closeSheet();
    };
    bind();
    return after;
  });
}

// ---------------------------------------------------------------- saved + labels
function savedView(tab) {
  setTop('', false, 'saved');
  const saved = St.savedWords();
  const seg = `<div class="seg"><a class="chip ${tab === 'words' ? 'on' : ''}" href="#/saved">Saved words · ${saved.length}</a><a class="chip ${tab === 'labels' ? 'on' : ''}" href="#/saved/labels">Labels · ${S.labels.length}</a></div>`;
  if (tab === 'labels') {
    view.innerHTML = `${seg}
      <div class="row" style="margin:8px 0 12px"><button class="btn sm primary" id="newL">${ICON.plus} New label</button><span class="small muted grow" style="text-align:right">Group words your way</span></div>
      ${S.labels.length ? `<div class="list">${S.labels.map((l) => `<a class="lbl" href="#/label/${l.id}"><span class="swatch" style="background:${l.color}"></span><div class="grow"><b>${esc(l.name)}</b><div class="small muted">${l.words.length} word${l.words.length === 1 ? '' : 's'}</div></div>${ICON.next}</a>`).join('')}</div>`
        : empty('tag', 'No labels yet', 'Make lists like “Client calls”, “Email phrases” or “Interview prep”, then add words from any word page.')}`;
    $('#newL').onclick = () => editLabelSheet(null);
    return;
  }
  ctx = { words: saved, title: 'Saved' };
  view.innerHTML = `${seg}
    ${saved.length ? `<div class="row" style="margin:8px 0 12px"><a class="btn sm primary" href="#/practice?src=saved">${ICON.bolt} Practice saved</a><span class="small muted grow" style="text-align:right">Newest first</span></div>
    <div class="list">${saved.map((w) => wordRow(D.row(w))).join('')}</div>`
      : empty('bookmark', 'Nothing saved yet', 'Tap <b>Save</b> on any word page to keep it here for revision.', '<a class="btn primary" href="#/explore" style="margin-top:14px">Explore words</a>')}`;
}

function editLabelSheet(id) {
  const l = id ? St.label(id) : null;
  let color = l ? l.color : St.COLORS[S.labels.length % St.COLORS.length];
  openSheet(`<h3>${l ? 'Edit label' : 'New label'}</h3>
    <input class="field" id="ln" placeholder="Label name" maxlength="40" value="${esc(l ? l.name : '')}">
    <div class="colors">${St.COLORS.map((c) => `<button style="background:${c}" data-c="${c}" class="${c === color ? 'on' : ''}" aria-label="colour"></button>`).join('')}</div>
    <button class="btn primary block" id="ls">${l ? 'Save' : 'Create label'}</button>
    ${l ? `<button class="btn block ghost danger" id="ld" style="margin-top:8px">${ICON.trash} Delete label</button>` : ''}`, (sh) => {
    $$('.colors button', sh).forEach((b) => { b.onclick = () => { color = b.dataset.c; $$('.colors button', sh).forEach((x) => x.classList.toggle('on', x === b)); }; });
    $('#ls', sh).onclick = () => {
      const name = $('#ln', sh).value.trim();
      if (!name) { toast('Give it a name'); return; }
      if (l) { St.renameLabel(id, name); l.color = color; St.save(); } else St.addLabel(name, color);
      closeSheet();
      route();
    };
    if (l) $('#ld', sh).onclick = () => {
      if (!confirm(`Delete the label “${l.name}”? The words stay saved.`)) return;
      St.deleteLabel(id);
      closeSheet();
      location.hash = '#/saved/labels';
    };
    setTimeout(() => $('#ln', sh).focus(), 60);
  });
}

function labelView(id) {
  const l = St.label(id);
  if (!l) { location.hash = '#/saved/labels'; return; }
  setTop(l.name, true, 'saved');
  ctx = { words: l.words, title: l.name };
  view.innerHTML = `
    <div class="row" style="margin:8px 0 12px">
      <span class="swatch" style="background:${l.color}"></span><span class="grow muted">${l.words.length} word${l.words.length === 1 ? '' : 's'}</span>
      <button class="btn sm" id="edit">${ICON.edit} Edit</button>
      ${l.words.length ? `<a class="btn sm primary" href="#/practice?src=label:${id}">${ICON.bolt} Practice</a>` : ''}
    </div>
    ${l.words.length ? `<div class="list">${l.words.map((w) => wordRow(D.row(w))).join('')}</div>`
      : empty('tag', 'This label is empty', 'Open any word and tap <b>Label</b> to add it here.', '<a class="btn primary" href="#/explore" style="margin-top:14px">Find words</a>')}`;
  $('#edit').onclick = () => editLabelSheet(id);
}

// ---------------------------------------------------------------- settings
function settingsView() {
  setTop('Settings', true, '');
  const st = S.settings;
  const opt = (v, cur, t) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${t}</option>`;
  view.innerHTML = `
    <div class="card settings">
      <div class="row"><div class="grow"><b>Background</b></div><select id="theme">${SCENES.map(([id, t]) => opt(id, st.scene || 'morning', t)).join('')}</select></div>
      <div class="row"><div class="grow"><b>New words per day</b><div class="small muted">Takes effect tomorrow, or now if you reset today.</div></div><select id="goal">${[3, 5, 8, 10, 15, 20].map((n) => opt(n, st.goal, n)).join('')}</select></div>
      <div class="row"><div class="grow"><b>Voice</b></div><select id="accent">${opt('en-US', st.accent, 'American')}${opt('en-GB', st.accent, 'British')}${opt('en-IN', st.accent, 'Indian')}</select></div>
      ${isNative() ? `<div class="row"><div class="grow"><b>Daily reminder</b><div class="small muted">${st.reminder ? 'Every day at ' + st.reminder : 'Off'}</div></div><input type="time" id="rem" value="${esc(st.reminder)}" class="field" style="width:auto;height:40px">${st.reminder ? '<button class="btn sm" id="remOff">Off</button>' : ''}</div>` : ''}
      <div class="row"><div class="grow"><b>Speaking speed</b></div><select id="rate">${[[0.75, 'Slow'], [0.95, 'Normal'], [1.1, 'Fast']].map(([v, t]) => opt(v, st.rate, t)).join('')}</select></div>
    </div>
    <div class="section-title"><h2>Daily words come from</h2></div>
    <div class="chips" id="tracks">${D.lists().map((l) => `<button class="chip ${st.tracks.includes(l.id) ? 'on' : ''}" data-id="${l.id}">${esc(l.name)}</button>`).join('')}</div>
    <button class="btn sm" id="redo" style="margin-top:12px">Rebuild today’s words now</button>
    <div class="section-title"><h2>Your data</h2></div>
    <div class="card stack">
      <p class="small muted" style="margin:0">Saved words, labels and progress live on this phone. Export a backup now and then so you never lose them.</p>
      <div class="row"><button class="btn grow" id="exp">${ICON.share} Export backup</button><label class="btn grow" for="imp">Import backup</label><input type="file" id="imp" accept=".json,application/json,text/plain" hidden></div>
      <button class="btn ghost danger block" id="reset">${ICON.trash} Reset all progress</button>
    </div>
    <div class="section-title"><h2>About</h2></div>
    <div class="card about">
      <p style="margin-top:0"><b style="color:var(--text)">Shabd ${window.SHABD_VERSION}</b> · ${D.allWords().length.toLocaleString()} words. All words, meanings, sentences and Hindi translations come from open datasets:</p>
      <ul style="padding-left:18px">${D.lists().map((l) => `<li><b>${esc(l.name)}</b>: ${esc(l.src)}</li>`).join('')}
        <li><b>Meanings and pronunciation</b>: Wiktionary via kaikki.org (CC BY-SA), ranked by how well each sense fits the real sentences; Princeton WordNet 3.0 where Wiktionary has nothing</li>
        <li><b>Similar words and opposites</b>: Princeton WordNet 3.0</li>
        <li><b>Example sentences</b>: Tatoeba (tatoeba.org, CC BY 2.0 FR) and the Leipzig Corpora Collection, English news 2023</li>
        <li><b>Hindi meanings</b>: English-Hindi Dictionary by bdrillard (GitHub)</li>
        <li><b>Word forms</b>: ECDICT by skywind3000 (MIT)</li>
        <li><b>Font</b>: Cormorant Garamond (SIL Open Font License)</li></ul>
      <p class="small">Sentences are picked automatically from real text, so now and then one may use a different sense of the word.</p>
    </div>`;
  const set = (k, v) => { st[k] = v; St.save(); };
  $('#theme').onchange = (ev) => { set('scene', ev.target.value); applyTheme(); };
  $('#goal').onchange = (ev) => set('goal', +ev.target.value);
  $('#accent').onchange = (ev) => { set('accent', ev.target.value); say('Hello, this is how words will sound.'); };
  $('#rate').onchange = (ev) => { set('rate', +ev.target.value); say('Hello, this is how words will sound.'); };
  $$('#tracks .chip').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.id;
      st.tracks = st.tracks.includes(id) ? st.tracks.filter((x) => x !== id) : [...st.tracks, id];
      if (!st.tracks.length) st.tracks = [id];
      St.save();
      $$('#tracks .chip').forEach((x) => x.classList.toggle('on', st.tracks.includes(x.dataset.id)));
    };
  });
  const remind = async (v) => {
    const r = await setReminder(v, `${S.settings.goal} new words and your reviews are waiting. Five minutes, then back to work.`);
    if (r === 'on' || r === 'off') { set('reminder', v); toast(r === 'on' ? `Reminder set for ${v}` : 'Reminder off'); }
    else toast(r === 'denied' ? 'Allow notifications for Shabd in Android settings' : 'Could not set the reminder');
    settingsView();
  };
  if ($('#rem')) $('#rem').onchange = (ev) => remind(ev.target.value);
  if ($('#remOff')) $('#remOff').onclick = () => remind('');
  $('#redo').onclick = () => { S.daily = { day: '', words: [], done: [] }; St.save(); toast('Today’s words rebuilt'); location.hash = '#/me'; };
  $('#exp').onclick = async () => {
    const text = St.exportJSON();
    const name = `shabd-backup-${St.today()}.json`;
    if (isNative()) { const r = await shareText('Shabd backup', text); toast(r === 'shared' ? 'Backup shared' : 'Backup not shared'); }
    else { downloadFile(name, text); toast('Backup downloaded'); }
  };
  $('#imp').onchange = async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    try { St.importJSON(await f.text()); applyTheme(); toast('Backup restored'); route(); } catch (e) { toast('Could not read that file: ' + e.message, 3000); }
  };
  $('#reset').onclick = () => {
    if (!confirm('Delete all saved words, labels and progress? This cannot be undone.')) return;
    St.resetAll(); applyTheme(); toast('Everything reset'); location.hash = '#/';
  };
}

// ---------------------------------------------------------------- boot
onBack(() => {
  if (sheetOpen()) { closeSheet(); return; }
  const h = location.hash || '#/';
  if (h === '#/' || h === '#') exitApp(); else history.back();
});
addEventListener('hashchange', route);
(async () => {
  await St.load();
  applyTheme();
    await D.loadIndex();
  await route();
  if ('serviceWorker' in navigator && !isNative() && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();


