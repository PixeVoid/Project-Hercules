// Deterministic intent router for commands that launch other apps: WhatsApp / Telegram / SMS messages,
// Google Maps, phone calls and opening installed apps. Pure regexes, no LLM, so these never depend on a model
// and work offline. Used by the server planner (before any LLM) and by the offline planner.

export const APPS = {
  whatsapp: ['whatsapp', 'whats app', 'wa'],
  telegram: ['telegram'],
  youtube: ['youtube', 'you tube', 'yt'],
  spotify: ['spotify'],
  instagram: ['instagram', 'insta'],
  maps: ['google maps', 'maps', 'gmaps'],
  gmail: ['gmail'],
  chrome: ['chrome'],
  camera: ['camera'],
  settings: ['settings'],
  gpay: ['gpay', 'google pay', 'g pay', 'googlepay'],
  phonepe: ['phonepe', 'phone pe'],
  paytm: ['paytm'],
  photos: ['google photos', 'photos', 'gallery'],
  playstore: ['play store', 'playstore', 'google play'],
  calculator: ['calculator', 'calc'],
  clock: ['clock', 'alarm app'],
  dialer: ['dialer', 'phone app'],
};
const ALIAS = Object.entries(APPS).flatMap(([app, names]) => names.map((n) => [n, app])).sort((a, b) => b[0].length - a[0].length);
const NAMES_RE = ALIAS.map(([n]) => n.replace(/ /g, '\\s*')).join('|');
const appOf = (name) => ALIAS.find(([n]) => n.replace(/\s+/g, '') === String(name).toLowerCase().replace(/\s+/g, ''))?.[1];

export const APP_LABEL = { whatsapp: 'WhatsApp', telegram: 'Telegram', youtube: 'YouTube', spotify: 'Spotify', instagram: 'Instagram', maps: 'Google Maps', gmail: 'Gmail', chrome: 'Chrome', camera: 'Camera', settings: 'Settings', gpay: 'Google Pay', phonepe: 'PhonePe', paytm: 'Paytm', photos: 'Photos', playstore: 'Play Store', calculator: 'Calculator', clock: 'Clock', dialer: 'Phone' };

const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s,.;:!?"'“”]+|[\s,.;:!?"'“”]+$/g, '').trim();
const cap = (s) => s.replace(/\b([a-z])/g, (c) => c.toUpperCase());
const CHANNEL = { whatsapp: 'whatsapp', 'whats app': 'whatsapp', wa: 'whatsapp', telegram: 'telegram', sms: 'sms', text: 'sms', message: 'sms', messages: 'sms' };
const channelOf = (w) => CHANNEL[String(w || '').toLowerCase().replace(/\s+/g, ' ')];
const TIMEY = /\b(today|tonight|tomorrow|kal|monday|tuesday|wednesday|thursday|friday|saturday|sunday|am|pm|morning|evening|afternoon|night|in \d+ (?:min|minute|hour)s?|at \d)\b/i;

const withReply = (actions, reply) => Object.assign(actions, { reply });

const SITES = { google: 'https://www.google.com', amazon: 'https://www.amazon.in', flipkart: 'https://www.flipkart.com', facebook: 'https://www.facebook.com', twitter: 'https://x.com', x: 'https://x.com', linkedin: 'https://www.linkedin.com', github: 'https://github.com', wikipedia: 'https://www.wikipedia.org', netflix: 'https://www.netflix.com', reddit: 'https://www.reddit.com', chatgpt: 'https://chatgpt.com', claude: 'https://claude.ai', stackoverflow: 'https://stackoverflow.com', whatsappweb: 'https://web.whatsapp.com' };
const URL_RE = /^(?:https?:\/\/\S+|(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:[/?#]\S*)?)$/i;

/** Safe https URL from "example.com", "www.x.org/a" or "https://…". Anything else (javascript:, data:, file:) is refused. */
export function toUrl(raw) {
  const s = clean(raw).replace(/^<|>$/g, '');
  if (/^(?:javascript|data|file|blob|vbscript):/i.test(s)) return null;
  if (!URL_RE.test(s)) return null;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}
const searchUrl = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

/** "6", "6 am", "6:30 pm", "18:30", "noon" -> { h, m } (24h) or null. A bare hour 1-6 is assumed to be morning. */
export function parseClock(raw, hint = '') {
  const x = clean(raw).toLowerCase();
  if (x === 'noon') return { h: 12, m: 0 };
  if (x === 'midnight') return { h: 0, m: 0 };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(x);
  if (!m) return null;
  let h = +m[1];
  const min = +(m[2] || 0);
  const ap = (m[3] || '').replace(/\./g, '');
  if (min > 59 || h > 24 || (ap && h > 12)) return null;
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (!ap && /\b(pm|evening|night|afternoon|raat|shaam)\b/i.test(hint) && h < 12) h += 12;
  return { h: h % 24, m: min };
}
const hhmm = ({ h, m }) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

/** Returns an actions array for one clause, or null when it is not an app command. */
export function appClause(raw) {
  let t = clean(raw).replace(/^(?:please|pls|hey|ok(?:ay)?|can you|could you|will you|i want to|i wanna|i need to|let'?s)\s+/i, '');
  if (!t) return null;
  let m;

  // ---- things a web app cannot do: say so, and offer the closest real action ----
  if ((m = /^(?:turn|switch|toggle)\s+(on|off)\s+(?:the\s+)?(wi-?fi|bluetooth|flash\s*light|torch|airplane\s+mode|mobile\s+data|data|hotspot|do\s+not\s+disturb|dnd|location|gps|brightness|volume)$/i.exec(t)))
    return withReply([{ tool: 'open_app', args: { app: 'settings' } }], `I can't flip ${m[2].toLowerCase()} from a web app. I can open Settings so you can switch it ${m[1].toLowerCase()} yourself. Tap Approve to open it.`);
  if ((m = /^(?:pay|send(?:\s+money)?|transfer|give)\s+(?:(?:rs\.?|₹|inr)\s*)?(\d[\d,.]*)?\s*(?:rupees|rs|inr)?\s*(?:to\s+(.+?))?(?:\s+(?:on|via|using|through|with)\s+(gpay|google\s*pay|phonepe|phone\s*pe|paytm))?$/i.exec(t)) && (m[1] || /money/i.test(t))) {
    const app = m[3] ? appOf(m[3]) || 'gpay' : 'gpay';
    return withReply([{ tool: 'open_app', args: { app } }], `I can't make payments for you. I can open ${APP_LABEL[app]} so you can pay${m[2] ? ` ${clean(m[2])}` : ''}${m[1] ? ` ${m[1]}` : ''} yourself. Tap Approve to open it.`);
  }
  if (/^(?:take|click|snap|capture|shoot)\s+(?:a\s+|an\s+|my\s+)?(?:photo|picture|pic|selfie|snap)s?$/i.test(t)) return [{ tool: 'open_app', args: { app: 'camera' } }];

  // ---- alarms: "set an alarm for 6 am", "wake me up at 7", "alarm 6:30 tomorrow for gym" ----
  if ((m = /^(?:set|create|make|add|start|put)\s+(?:an?\s+|my\s+)?(?:alarm|wake[- ]?up\s+(?:call|alarm))\s*(?:for|at|on)?\s*(.*)$/i.exec(t)) || (m = /^(?:wake\s+me(?:\s+up)?|alarm)\s*(?:at|by|for|on)?\s*(.*)$/i.exec(t))) {
    const rest = clean(m[1]);
    const tm = /(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?|noon|midnight)/i.exec(rest);
    const clock = tm && parseClock(tm[1], rest);
    if (clock) {
      const label = /(?:for|called|named|labell?ed)\s+(?!\d)([a-z][\w\s'-]{1,30})$/i.exec(rest)?.[1];
      const day = /\btomorrow\b|\bkal\b/i.test(rest) ? 'tomorrow' : undefined;
      return [{ tool: 'set_alarm', args: { time: hhmm(clock), ...(day ? { date: 'tomorrow' } : {}), ...(label ? { label: cap(clean(label)) } : {}) } }];
    }
  }

  // ---- websites: "open google.com", "go to github.com in chrome" (before maps, which also understands "go to") ----
  if ((m = /^(?:open|go\s+to|visit|browse(?:\s+to)?|load|take\s+me\s+to|launch)\s+(?:this\s+|the\s+|my\s+)?(?:website|web\s*site|site|page|link|url|web\s*page)?\s*(?:called\s+|named\s+)?(\S+?)(?:\s+(?:in|on|with|using)\s+(?:google\s+)?chrome(?:\s+browser)?)?$/i.exec(t))) {
    const url = toUrl(m[1]) || SITES[m[1].toLowerCase().replace(/[^a-z]/g, '')];
    if (url) return [{ tool: 'open_url', args: { url } }];
  }
  if ((m = /^(?:open\s+chrome\s+(?:and\s+)?(?:go\s+to|visit|open)|in\s+chrome\s+(?:open|go\s+to))\s+(\S+)$/i.exec(t))) {
    const url = toUrl(m[1]) || SITES[m[1].toLowerCase().replace(/[^a-z]/g, '')];
    if (url) return [{ tool: 'open_url', args: { url } }];
  }

  // ---- maps, natural phrasings ----
  if ((m = /^(?:how\s+(?:do|can|should)\s+i\s+(?:get|go|reach|drive)\s+to|how\s+to\s+(?:get|go|reach)\s+to|way\s+to|route\s+to)\s+(.+)$/i.exec(t))) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'navigate' } }];
  if ((m = /^take\s+me\s+(home|to\s+work|to\s+(?:the\s+)?office)$/i.exec(t))) return [{ tool: 'open_maps', args: { query: m[1].replace(/^to\s+(?:the\s+)?/i, ''), mode: 'navigate' } }];
  if ((m = /^(?:find|search(?:\s+for)?|show|look\s+for)\s+(?:me\s+)?(.+?)\s+(?:near\s+me|nearby|around\s+me|near\s+here)$/i.exec(t))) return [{ tool: 'open_maps', args: { query: `${clean(m[1])} near me`, mode: 'search' } }];

  // ---- messages: "send hi to Siddhant Sawan on WhatsApp", "text Riya that I am late", "message Riya on telegram" ----
  if (!/\be-?mail\b/i.test(t)) {
    if ((m = new RegExp(`^(?:send|text|message|msg|tell|ping|dm|whatsapp|telegram)\\s+(?:a\\s+|an\\s+)?(?:(?:message|msg|text)\\s+)?(.+?)\\s+(?:to|for)\\s+(.+?)(?:\\s+(?:on|via|in|using|through|over)\\s+(${NAMES_RE}|sms|text|messages?))?$`, 'i').exec(t))) {
      const app = m[3] ? channelOf(m[3]) || appOf(m[3]) : null;
      const verbChan = /^(whatsapp|telegram)/i.exec(t)?.[1];
      const channel = app || (verbChan && channelOf(verbChan)) || (/^(?:text)\b/i.test(t) ? 'sms' : 'whatsapp');
      const tail = /^(.+?)\s+(?:saying|that|says)\s+(.+)$/i.exec(clean(m[2]));
      if (tail) m[2] = tail[1], m[1] = tail[2];
      if (['whatsapp', 'telegram', 'sms'].includes(channel) && m[1] && m[2]) return [{ tool: 'send_message', args: { channel, to: cap(clean(m[2])), text: clean(m[1]).replace(/^./, (c) => c.toUpperCase()) } }];
    }
    if ((m = new RegExp(`^(whatsapp|telegram|text|sms|message|msg|tell|ping|dm)\\s+(?:to\\s+)?(?:my\\s+)?([a-z][\\w.'-]*(?:\\s+[a-z][\\w.'-]*){0,2}?)\\s+(?:saying|that|to say|:)\\s+(.+?)(?:\\s+(?:on|via|in)\\s+(${NAMES_RE}|sms|text))?$`, 'i').exec(t))) {
      const channel = (m[4] && (channelOf(m[4]) || appOf(m[4]))) || channelOf(m[1]) || 'whatsapp';
      return [{ tool: 'send_message', args: { channel, to: cap(clean(m[2])), text: clean(m[3]).replace(/^./, (c) => c.toUpperCase()) } }];
    }
    if ((m = /^(whatsapp|telegram|text|sms|dm)\s+(?!me\b|a\b|an\b|to\b)([a-z][\w'-]*)\s+(.+)$/i.exec(t)) && !/\b(?:on|via)\s+(?:whatsapp|telegram)$/i.test(t)) {
      return [{ tool: 'send_message', args: { channel: channelOf(m[1]) || 'whatsapp', to: cap(clean(m[2])), text: clean(m[3]).replace(/^./, (c) => c.toUpperCase()) } }];
    }
    // "tell Dad I will be late on whatsapp": the name is the first word (two if the second is capitalised)
    if ((m = new RegExp(`^(tell|message|msg|ping|dm|text)\\s+(?:to\\s+)?([A-Za-z][\\w'-]*(?:\\s+(?!(?:I|It|We|He|She|They)\\b)[A-Z][\\w'-]*)?)\\s+(?:that\\s+)?(.+?)\\s+(?:on|via|in)\\s+(${NAMES_RE})$`).exec(t)) && !/^that$/i.test(m[3])) {
      const channel = appOf(m[4]);
      if (['whatsapp', 'telegram'].includes(channel)) return [{ tool: 'send_message', args: { channel, to: cap(clean(m[2])), text: clean(m[3]).replace(/^./, (c) => c.toUpperCase()) } }];
    }
    if ((m = new RegExp(`^(?:open\\s+)?(?:chat|conversation)\\s+with\\s+(.+?)(?:\\s+on\\s+(${NAMES_RE}))?$`, 'i').exec(t)) || (m = new RegExp(`^(?:message|whatsapp|telegram)\\s+(.+?)\\s+on\\s+(${NAMES_RE})$`, 'i').exec(t))) {
      const channel = (m[2] && appOf(m[2])) || 'whatsapp';
      if (['whatsapp', 'telegram'].includes(channel)) return [{ tool: 'send_message', args: { channel, to: cap(clean(m[1])), text: '' } }];
    }
  }

  // ---- maps ----
  if ((m = /^(?:open|show(?:\s+me)?|find(?:\s+me)?|search(?:\s+for)?|locate|look\s+up|see)\s+(.+?)\s+(?:on|in|using|with)\s+(?:google\s*)?maps?$/i.exec(t))) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'search' } }];
  if ((m = /^(?:navigate|directions?|route|take\s+me|drive|go|guide\s+me|way)\s+(?:me\s+)?(?:to|for)\s+(.+?)(?:\s+(?:on|in|using|with)\s+(?:google\s*)?maps?)?$/i.exec(t))) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'navigate' } }];
  if ((m = /^(?:open\s+)?(?:google\s*)?maps?\s+(?:and\s+)?(?:search\s+|find\s+|show\s+)?(?:for\s+)?(.+)$/i.exec(t)) && !/^(?:app)$/i.test(m[1])) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'search' } }];
  if ((m = /^(?:where\s+is|find\s+(?:me\s+)?(?:the\s+)?nearest|nearest|nearby)\s+(.+)$/i.exec(t))) return [{ tool: 'open_maps', args: { query: /nearest|nearby/i.test(t) && !/^(?:the\s+)?(?:nearest|nearby)/i.test(clean(m[1])) ? `nearest ${clean(m[1]).replace(/^the\s+/i, '')}` : clean(m[1]).replace(/^the\s+/i, ''), mode: 'search' } }];

  // ---- play / search inside apps: "play lofi on youtube", "search cats on youtube", "open Gilbert Hills on youtube" ----
  if ((m = new RegExp(`^(?:play|search(?:\\s+for)?|find|watch|open|show)\\s+(.+?)\\s+(?:on|in|using|with)\\s+(youtube|you tube|yt|spotify|instagram|insta|telegram)$`, 'i').exec(t))) {
    const app = appOf(m[2]);
    if (app) return [{ tool: 'open_app', args: { app, query: clean(m[1]) } }];
  }

  if ((m = /^play\s+(?!on\b)(.+)$/i.exec(t)) && !/\b(?:on|in)\s+(?:youtube|spotify)$/i.test(t)) return [{ tool: 'open_app', args: { app: /\bspotify\b/i.test(t) ? 'spotify' : 'youtube', query: clean(m[1].replace(/\bsome\s+/i, '')) } }];

  // ---- calls (a time in the sentence means it is a reminder, not a call now) ----
  if ((m = /^(?:call|dial|phone|ring|make\s+a\s+call\s+to)\s+(.+)$/i.exec(t)) && !TIMEY.test(t)) return [{ tool: 'make_call', args: { to: cap(clean(m[1].replace(/^(?:my\s+)?/i, (x) => x))) } }];

  // ---- open an app ----
  if ((m = new RegExp(`^(?:open|launch|start|run|go\\s+to|switch\\s+to)\\s+(?:the\\s+)?(?:app\\s+)?(${NAMES_RE})(?:\\s+app)?(?:\\s+(?:and\\s+)?(?:search(?:\\s+for)?|play|find)\\s+(.+))?$`, 'i').exec(t))) {
    const app = appOf(m[1]);
    if (app === 'maps' && m[2]) return [{ tool: 'open_maps', args: { query: clean(m[2]), mode: 'search' } }];
    if (app) return [{ tool: 'open_app', args: { app, ...(m[2] ? { query: clean(m[2]) } : {}) } }];
  }
  // ---- websites and web search (after app names, so "open youtube" stays an app) ----
  if ((m = /^(?:google|search\s+google\s+for|search\s+the\s+web\s+for|web\s+search|look\s+up|search(?:\s+for)?)\s+(.+?)(?:\s+(?:on|in|using)\s+(?:google|chrome|the\s+web|the\s+internet))?$/i.exec(t)) && !/\b(?:maps?|youtube|spotify|instagram|telegram|whatsapp)\s*$/i.test(t))
    return [{ tool: 'open_url', args: { url: searchUrl(clean(m[1])) } }];
  if ((m = /^(?:open\s+)?(?:https?:\/\/\S+)$/i.exec(t))) {
    const url = toUrl(t.replace(/^open\s+/i, ''));
    if (url) return [{ tool: 'open_url', args: { url } }];
  }
  return null;
}

/** Whole-text routing: only when the sentence is a single app command (no "and then ..." chains). */
export function routeApps(text) {
  const t = clean(text);
  if (!t || /\b(?:remind|reminder|e-?mail|add\b.+\bto\b.+\blist|schedule)\b/i.test(t)) return null;
  return appClause(t);
}

/** Words that show a sentence is a command, so it must not be answered as small talk. */
export const COMMAND_WORDS = /\b(open|google|visit|browse|website|chrome|launch|start|navigate|directions?|route|take me|go to|call|dial|ring|play|search|find|show|watch|send|tell|ping|dm|whatsapp|telegram|instagram|youtube|spotify|maps|gpay|paytm|phonepe|camera|settings|gmail|chrome|remind|reminder|e-?mail|mail|add|put|schedule|meeting|meet|timer|set|buy|pack|text|sms|message|note|task|todo|list|calendar|alarm|book|cancel|move|change|make it|yaad|dilana|kal|baje)\b/i;

export const hostOf = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.hostname.includes('google.') && x.pathname === '/search' ? ` (search for “${x.searchParams.get('q')}”)` : ''); } catch { return u; } };

/** Honest one-liner before Approve: nothing has happened yet. Approve itself opens the other app. */
export function appReply(actions) {
  if (actions?.reply) return actions.reply;
  const a = actions[0];
  if (!a) return 'Got it.';
  const t = a.args;
  const chan = t.channel === 'sms' ? 'Messages' : t.channel === 'telegram' ? 'Telegram' : 'WhatsApp';
  if (a.tool === 'send_message') return `Message to ${t.to} on ${chan}${t.text ? `: “${t.text}”` : ''}. Tap Approve to open the chat, then press send.`;
  if (a.tool === 'open_maps') return `Google Maps: ${t.mode === 'navigate' ? 'directions to' : 'search for'} ${t.query}. Tap Approve to open it.`;
  if (a.tool === 'make_call') return `Call ${t.to}. Tap Approve to open the dialer, then press call.`;
  if (a.tool === 'open_app') return `Open ${APP_LABEL[t.app] || t.app}${t.query ? ` for “${t.query}”` : ''}. Tap Approve to open it.`;
  if (a.tool === 'open_url') return `Open ${hostOf(t.url)}. Tap Approve to open it.`;
  if (a.tool === 'set_alarm') return `Alarm for ${t.time}${t.date === 'tomorrow' ? ' tomorrow' : ''}${t.label ? ` (${t.label})` : ''}. Tap Approve to set it. It rings while the app is open and sends a banner when closed.`;
  return 'Got it.';
}

/** Tools that only prepare something another app finishes: their replies must never claim it happened. */
export const LAUNCH_TOOLS = new Set(['send_message', 'open_maps', 'make_call', 'open_app', 'open_url']);
export const FALSE_CLAIM = /\b(opened|opening|i'?ll open|i will open|i'?ve (?:opened|sent|called)|sent|sending|calling|i'?ll (?:send|call)|done|launched|launching)\b/i;
