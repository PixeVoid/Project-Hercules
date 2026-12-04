// Deep links for actions that finish in another app. Everything here only BUILDS a link; the browser
// launches it when the user taps an <a href> (browsers block launching apps without a tap).
//  - https links to WhatsApp, Maps, YouTube, Spotify open the installed app on Android via App Links.
//  - tel:, sms:, mailto: open the dialer, Messages and mail app.
//  - intent:// URLs launch an installed app by package name, with the Play Store page as a fallback.
const enc = encodeURIComponent;
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || '');
export const isAndroid = () => typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

export function mailtoUrl({ to, subject, body }) {
  // encodeURIComponent (not URLSearchParams) so spaces become %20, which every mail app reads.
  const q = `subject=${enc(subject || '')}&body=${enc(body || '')}`;
  return `mailto:${isEmail(to) ? enc(to) : ''}?${q}`;
}

/** phone: international digits (no +) or '' */
export const whatsappUrl = (phone, text) => `https://wa.me/${phone || ''}${text ? `?text=${enc(text)}` : ''}`;
export const telegramUrl = (phone, text) => (phone ? `https://t.me/+${phone}` : `https://t.me/share/url?url=%20&text=${enc(text || '')}`);
export const smsUrl = (phone, text) => `sms:${phone ? `+${phone}` : ''}${text ? `?&body=${enc(text)}` : ''}`;
export const telUrl = (phone) => `tel:${phone ? `+${phone}` : ''}`;

export const mapsUrl = ({ query, mode }) =>
  mode === 'navigate'
    ? `https://www.google.com/maps/dir/?api=1&destination=${enc(query || '')}&travelmode=driving&dir_action=navigate`
    : `https://www.google.com/maps/search/?api=1&query=${enc(query || '')}`;

const play = (pkg) => `https://play.google.com/store/apps/details?id=${pkg}`;
/** Launch an installed Android app by package, or by action; falls back to a web URL. */
export const androidIntent = ({ pkg, action, category, fallback }) =>
  `intent://#Intent;${pkg ? `package=${pkg};` : ''}${action ? `action=${action};` : ''}${category ? `category=${category};` : ''}S.browser_fallback_url=${enc(fallback || (pkg ? play(pkg) : 'https://www.google.com'))};end`;

const APP_INFO = {
  whatsapp: { label: 'WhatsApp', web: () => 'https://wa.me/', pkg: 'com.whatsapp' },
  telegram: { label: 'Telegram', web: () => 'https://web.telegram.org/', pkg: 'org.telegram.messenger' },
  youtube: { label: 'YouTube', web: (q) => (q ? `https://www.youtube.com/results?search_query=${enc(q)}` : 'https://www.youtube.com/'), app: true },
  spotify: { label: 'Spotify', web: (q) => (q ? `https://open.spotify.com/search/${enc(q)}` : 'https://open.spotify.com/'), app: true },
  instagram: { label: 'Instagram', web: (q) => (q ? `https://www.instagram.com/${enc(String(q).replace(/^@/, '').replace(/\s+/g, ''))}/` : 'https://www.instagram.com/'), app: true },
  maps: { label: 'Google Maps', web: (q) => (q ? `https://www.google.com/maps/search/?api=1&query=${enc(q)}` : 'https://www.google.com/maps'), app: true },
  gmail: { label: 'Gmail', web: () => 'https://mail.google.com/', pkg: 'com.google.android.gm' },
  chrome: { label: 'Chrome', web: (q) => (q ? `https://www.google.com/search?q=${enc(q)}` : 'https://www.google.com/'), pkg: 'com.android.chrome' },
  camera: { label: 'Camera', web: () => null, action: 'android.media.action.IMAGE_CAPTURE', bestEffort: true },
  settings: { label: 'Settings', web: () => null, action: 'android.settings.SETTINGS', bestEffort: true },
  gpay: { label: 'Google Pay', web: () => 'https://pay.google.com/', pkg: 'com.google.android.apps.nbu.paisa.user' },
  phonepe: { label: 'PhonePe', web: () => 'https://www.phonepe.com/', pkg: 'com.phonepe.app' },
  paytm: { label: 'Paytm', web: () => 'https://paytm.com/', pkg: 'net.one97.paytm' },
  photos: { label: 'Photos', web: () => 'https://photos.google.com/', pkg: 'com.google.android.apps.photos' },
  playstore: { label: 'Play Store', web: (q) => (q ? `https://play.google.com/store/search?q=${enc(q)}&c=apps` : 'https://play.google.com/store'), app: true },
  calculator: { label: 'Calculator', web: () => null, action: 'android.intent.action.MAIN', category: 'android.intent.category.APP_CALCULATOR', bestEffort: true },
  clock: { label: 'Clock', web: () => null, action: 'android.intent.action.SHOW_ALARMS', bestEffort: true },
  dialer: { label: 'Phone', web: () => 'tel:', app: true },
};
export const appLabel = (app) => APP_INFO[app]?.label || app;

/** { url, label, bestEffort? } for "open <app>". On non-Android devices only web fallbacks exist. */
export function appLink(app, query) {
  const a = APP_INFO[app];
  if (!a) return null;
  const web = a.web(query);
  if (a.app || !isAndroid()) {
    if (!web) return null;
    return { url: web, label: `Open ${a.label}` };
  }
  return { url: androidIntent({ pkg: a.pkg, action: a.action, category: a.category, fallback: web || (a.pkg ? play(a.pkg) : undefined) }), label: `Open ${a.label}`, bestEffort: !!a.bestEffort };
}

/** Best effort: ask Android's Clock app to create a real alarm / timer. Chrome only launches activities that
 *  allow it from the browser, so this works on some phones and not on others. */
export function clockAlarmLink({ hour, minute, label }) {
  if (!isAndroid()) return null;
  const extras = `i.android.intent.extra.alarm.HOUR=${hour};i.android.intent.extra.alarm.MINUTES=${minute};${label ? `S.android.intent.extra.alarm.MESSAGE=${enc(label)};` : ''}`;
  return { url: `intent://#Intent;action=android.intent.action.SET_ALARM;${extras}S.browser_fallback_url=${enc('https://www.google.com/search?q=set+alarm')};end`, label: 'Also set in Clock app', bestEffort: true };
}
export function clockTimerLink({ seconds, label }) {
  if (!isAndroid()) return null;
  return { url: `intent://#Intent;action=android.intent.action.SET_TIMER;i.android.intent.extra.alarm.LENGTH=${Math.round(seconds)};${label ? `S.android.intent.extra.alarm.MESSAGE=${enc(label)};` : ''}S.browser_fallback_url=${enc('https://www.google.com/search?q=set+timer')};end`, label: 'Also set in Clock app', bestEffort: true };
}
