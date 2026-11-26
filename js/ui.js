// Small DOM helpers shared by every screen.
import { status, isSaved } from './store.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ICON = {
  briefcase: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg>',
  building: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5h.01"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-9.2-9.3C1.7 7.4 3.9 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.1 0 5.3 2.9 4.2 6.2C19.5 15.4 12 20 12 20z"/></svg>',
  palette: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.7-1.3-.7-2.2 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="14.5" cy="7" r="1.2"/></svg>',
  speaker: '<svg viewBox="0 0 24 24"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  tag: '<svg viewBox="0 0 24 24"><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  cards: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/></svg>',
  quiz: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/></svg>',
  blank: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h5M15 12h5M4 17h10"/><path d="M10 12h4" stroke-dasharray="1 2"/></svg>',
  hindi: '<svg viewBox="0 0 24 24"><path d="M3 5h12M9 3v2M5 9c1.5 3 4 5 7 6M13 5c-1 4-4 8-9 10M14 21l4-9 4 9M15.5 18h5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  fire: '<svg viewBox="0 0 24 24"><path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
};

// one word row: dot (new / learning / known), word, short definition, Hindi
export function wordRow(r, { note = '' } = {}) {
  if (!r) return '';
  const st = status(r.w);
  return `<a class="wrow" href="#/word/${encodeURIComponent(r.w)}">
    <span class="dot ${st}" title="${st}"></span>
    <div class="grow"><div class="wt">${esc(r.w)}${isSaved(r.w) ? ' <span class="mark small">★</span>' : ''}</div>
    <div class="wd">${note ? esc(note) + ' · ' : ''}<span class="pos">${esc(r.p === 'phrasal verb' ? 'phr. v' : r.p.slice(0, 3))}.</span> ${esc(r.d)}</div></div>
    ${r.h ? `<div class="wh">${esc(r.h)}</div>` : ''}
  </a>`;
}

// match any form of a word or phrase ("leverage", "leveraged", "touched base") as whole words
function formRegex(forms) {
  const alts = [...new Set(forms)].sort((a, b) => b.length - a.length)
    .map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  return new RegExp(`(?<![A-Za-z'])(?:${alts.join('|')})(?![A-Za-z])`, 'gi');
}
// highlight every form of the word inside a sentence (matches on raw text, escapes the pieces)
export function highlight(sentence, forms) {
  let out = '', last = 0;
  for (const m of sentence.matchAll(formRegex(forms))) {
    out += esc(sentence.slice(last, m.index)) + `<mark>${esc(m[0])}</mark>`;
    last = m.index + m[0].length;
  }
  return out + esc(sentence.slice(last));
}
export function blankOut(sentence, forms) {
  const m = formRegex(forms).exec(sentence);
  if (!m) return esc(sentence);
  return esc(sentence.slice(0, m.index)) + '<span class="blank">&nbsp;</span>' + esc(sentence.slice(m.index + m[0].length));
}

let toastTimer = 0;
export function toast(msg, ms = 1800) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

let sheetClose = null;
export function openSheet(html, mount) {
  const sh = $('#sheet'), bd = $('#sheetBackdrop');
  sh.innerHTML = html;
  sh.hidden = false;
  bd.hidden = false;
  bd.onclick = closeSheet;
  sheetClose = mount ? mount(sh) : null;
}
export function closeSheet() {
  const sh = $('#sheet');
  if (sh.hidden) return false;
  sh.hidden = true;
  $('#sheetBackdrop').hidden = true;
  if (typeof sheetClose === 'function') sheetClose();
  sheetClose = null;
  return true;
}
export const sheetOpen = () => !$('#sheet').hidden;

export function empty(icon, title, text, action = '') {
  return `<div class="empty">${ICON[icon] || ''}<div style="font-weight:650;color:var(--text)">${esc(title)}</div><div class="small" style="margin-top:4px">${text}</div>${action}</div>`;
}
