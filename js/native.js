// Thin bridge to the Android app (Capacitor). In a plain browser every call falls back to a web API.
export const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

function plugin(name) {
  const C = window.Capacitor;
  if (!C || !isNative()) return null;
  if (C.Plugins && C.Plugins[name]) return C.Plugins[name];
  try { return C.registerPlugin ? C.registerPlugin(name) : null; } catch { return null; }
}

// ---------- durable key/value (Android SharedPreferences)
export async function prefGet(key) {
  const P = plugin('Preferences');
  if (!P) return null;
  try { return (await P.get({ key })).value; } catch { return null; }
}
export async function prefSet(key, value) {
  const P = plugin('Preferences');
  if (!P) return;
  try { await P.set({ key, value }); } catch {}
}

// ---------- pronunciation
let webVoice = null;
function pickVoice(lang) {
  const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  return vs.find((v) => v.lang === lang && /google|natural|enhanced/i.test(v.name))
    || vs.find((v) => v.lang === lang) || vs.find((v) => v.lang && v.lang.startsWith('en')) || null;
}
export async function speak(text, { lang = 'en-US', rate = 0.95 } = {}) {
  const T = plugin('TextToSpeech');
  if (T) {
    try { await T.stop(); } catch {}
    try { await T.speak({ text, lang, rate, pitch: 1.0, volume: 1.0, category: 'playback' }); return true; } catch (e) { console.warn('tts', e); }
  }
  if (!window.speechSynthesis) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  webVoice = pickVoice(lang) || webVoice;
  if (webVoice) u.voice = webVoice;
  u.lang = lang;
  u.rate = rate;
  speechSynthesis.speak(u);
  return true;
}
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { webVoice = null; };

// ---------- share / backup
export async function shareText(title, text) {
  const Sh = plugin('Share');
  if (Sh) { try { await Sh.share({ title, text, dialogTitle: title }); return 'shared'; } catch { return 'cancelled'; } }
  if (navigator.share) { try { await navigator.share({ title, text }); return 'shared'; } catch { return 'cancelled'; } }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
export function downloadFile(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- Android back button: walk the hash history, exit at the root
export function onBack(handler) {
  const A = plugin('App');
  if (A) A.addListener('backButton', handler);
}
export function exitApp() { const A = plugin('App'); if (A) A.exitApp(); }

// ---------- daily reminder ("HH:MM", '' turns it off). Returns 'on' | 'off' | 'denied' | 'web' | 'error'.
export async function setReminder(hhmm, body) {
  const LN = plugin('LocalNotifications');
  if (!LN) return 'web';
  try {
    await LN.cancel({ notifications: [{ id: 7 }] });
    if (!hhmm) return 'off';
    const perm = await LN.requestPermissions();
    if (perm.display !== 'granted') return 'denied';
    const [hour, minute] = hhmm.split(':').map(Number);
    await LN.schedule({ notifications: [{
      id: 7, title: 'Shabd: your words are ready', body,
      schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true },
      smallIcon: 'ic_stat_shabd',
    }] });
    return 'on';
  } catch (e) {
    console.warn('reminder', e);
    return 'error';
  }
}
