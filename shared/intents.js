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

const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s,.;:!?"'“”]+|[\s,.;:!?"'“”]+$/g, '').trim();
const cap = (s) => s.replace(/\b([a-z])/g, (c) => c.toUpperCase());
const CHANNEL = { whatsapp: 'whatsapp', 'whats app': 'whatsapp', wa: 'whatsapp', telegram: 'telegram', sms: 'sms', text: 'sms', message: 'sms', messages: 'sms' };
const channelOf = (w) => CHANNEL[String(w || '').toLowerCase().replace(/\s+/g, ' ')];
const TIMEY = /\b(today|tonight|tomorrow|kal|monday|tuesday|wednesday|thursday|friday|saturday|sunday|am|pm|morning|evening|afternoon|night|in \d+ (?:min|minute|hour)s?|at \d)\b/i;

/** Returns an actions array for one clause, or null when it is not an app command. */
export function appClause(raw) {
  let t = clean(raw).replace(/^(?:please|pls|hey|ok(?:ay)?|can you|could you|will you|i want to|i wanna|i need to|let'?s)\s+/i, '');
  if (!t) return null;
  let m;

  // ---- messages: "send hi to Siddhant Sawan on WhatsApp", "text Riya that I am late", "message Riya on telegram" ----
  if (!/\be-?mail\b/i.test(t)) {
    if ((m = new RegExp(`^(?:send|text|message|msg|tell|ping|dm|whatsapp|telegram)\\s+(?:a\\s+|an\\s+)?(?:(?:message|msg|text)\\s+)?(.+?)\\s+(?:to|for)\\s+(.+?)(?:\\s+(?:on|via|in|using|through|over)\\s+(${NAMES_RE}|sms|text|messages?))?$`, 'i').exec(t))) {
      const app = m[3] ? channelOf(m[3]) || appOf(m[3]) : null;
      const verbChan = /^(whatsapp|telegram)/i.exec(t)?.[1];
      const channel = app || (verbChan && channelOf(verbChan)) || (/^(?:text)\b/i.test(t) ? 'sms' : 'whatsapp');
      if (['whatsapp', 'telegram', 'sms'].includes(channel) && m[1] && m[2]) return [{ tool: 'send_message', args: { channel, to: cap(clean(m[2])), text: clean(m[1]).replace(/^./, (c) => c.toUpperCase()) } }];
    }
    if ((m = new RegExp(`^(whatsapp|telegram|text|sms|message|msg|tell|ping|dm)\\s+(?:to\\s+)?(?:my\\s+)?([a-z][\\w.'-]*(?:\\s+[a-z][\\w.'-]*){0,2}?)\\s+(?:saying|that|to say|:)\\s+(.+?)(?:\\s+(?:on|via|in)\\s+(${NAMES_RE}|sms|text))?$`, 'i').exec(t))) {
      const channel = (m[4] && (channelOf(m[4]) || appOf(m[4]))) || channelOf(m[1]) || 'whatsapp';
      return [{ tool: 'send_message', args: { channel, to: cap(clean(m[2])), text: clean(m[3]).replace(/^./, (c) => c.toUpperCase()) } }];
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
  if ((m = /^(?:open|show|find|search(?:\s+for)?|locate|look\s+up|see)\s+(.+?)\s+(?:on|in|using|with)\s+(?:google\s*)?maps?$/i.exec(t))) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'search' } }];
  if ((m = /^(?:navigate|directions?|route|take\s+me|drive|go|guide\s+me|way)\s+(?:me\s+)?(?:to|for)\s+(.+?)(?:\s+(?:on|in|using|with)\s+(?:google\s*)?maps?)?$/i.exec(t))) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'navigate' } }];
  if ((m = /^(?:open\s+)?(?:google\s*)?maps?\s+(?:and\s+)?(?:search\s+|find\s+|show\s+)?(?:for\s+)?(.+)$/i.exec(t)) && !/^(?:app)$/i.test(m[1])) return [{ tool: 'open_maps', args: { query: clean(m[1]), mode: 'search' } }];
  if ((m = /^(?:where\s+is|find\s+(?:me\s+)?(?:the\s+)?nearest|nearest|nearby)\s+(.+)$/i.exec(t))) return [{ tool: 'open_maps', args: { query: /nearest|nearby/i.test(t) ? `nearest ${clean(m[1])}` : clean(m[1]), mode: 'search' } }];

  // ---- play / search inside apps: "play lofi on youtube", "search cats on youtube", "open Gilbert Hills on youtube" ----
  if ((m = new RegExp(`^(?:play|search(?:\\s+for)?|find|watch|open|show)\\s+(.+?)\\s+(?:on|in|using|with)\\s+(youtube|you tube|yt|spotify|instagram|insta|telegram)$`, 'i').exec(t))) {
    const app = appOf(m[2]);
    if (app) return [{ tool: 'open_app', args: { app, query: clean(m[1]) } }];
  }

  // ---- calls (a time in the sentence means it is a reminder, not a call now) ----
  if ((m = /^(?:call|dial|phone|ring|make\s+a\s+call\s+to)\s+(.+)$/i.exec(t)) && !TIMEY.test(t)) return [{ tool: 'make_call', args: { to: cap(clean(m[1].replace(/^(?:my\s+)?/i, (x) => x))) } }];

  // ---- open an app ----
  if ((m = new RegExp(`^(?:open|launch|start|run|go\\s+to|switch\\s+to)\\s+(?:the\\s+)?(?:app\\s+)?(${NAMES_RE})(?:\\s+app)?(?:\\s+(?:and\\s+)?(?:search(?:\\s+for)?|play|find)\\s+(.+))?$`, 'i').exec(t))) {
    const app = appOf(m[1]);
    if (app === 'maps' && m[2]) return [{ tool: 'open_maps', args: { query: clean(m[2]), mode: 'search' } }];
    if (app) return [{ tool: 'open_app', args: { app, ...(m[2] ? { query: clean(m[2]) } : {}) } }];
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
export const COMMAND_WORDS = /\b(open|launch|start|navigate|directions?|route|take me|go to|call|dial|ring|play|search|find|show|watch|send|tell|ping|dm|whatsapp|telegram|instagram|youtube|spotify|maps|gpay|paytm|phonepe|camera|settings|gmail|chrome|remind|reminder|e-?mail|mail|add|put|schedule|meeting|meet|timer|set|buy|pack|text|sms|message|note|task|todo|list|calendar|alarm|book|cancel|move|change|make it|yaad|dilana|kal|baje)\b/i;

/** Honest one-liner: nothing has happened yet, the user still taps Open. */
export function appReply(actions) {
  const a = actions[0];
  if (!a) return 'Got it.';
  const t = a.args;
  if (a.tool === 'send_message') return `Ready to message ${t.to}. Tap Approve, then Open to continue in ${t.channel === 'sms' ? 'Messages' : t.channel === 'telegram' ? 'Telegram' : 'WhatsApp'}. You press send.`;
  if (a.tool === 'open_maps') return `Ready to ${t.mode === 'navigate' ? 'navigate to' : 'search'} ${t.query} in Google Maps. Tap Approve, then Open.`;
  if (a.tool === 'make_call') return `Ready to call ${t.to}. Tap Approve, then Open to reach the dialer.`;
  if (a.tool === 'open_app') return `Ready to open ${t.app}${t.query ? ` for “${t.query}”` : ''}. Tap Approve, then Open.`;
  return 'Got it.';
}
