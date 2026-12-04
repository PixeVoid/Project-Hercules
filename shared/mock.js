// Mock planner: a small rule-based NLP fallback used when there is no API key,
// with ?mock=1, or when the LLM / network fails. It handles the hero command and
// the common test commands so the demo never dies. Works in Node and the browser.

const VERB =
  '(?:also\\s+)?(?:remind|email|mail|add|put|text|whatsapp|message|meeting|pack|set|start|directions|navigate|schedule|book|call|buy|timer)';
const SPLIT = new RegExp(`\\s*(?:,|;|\\band\\b|\\bthen\\b|\\balso\\b)\\s*(?=${VERB}\\b)`, 'i');

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const pad = (n) => String(n).padStart(2, '0');

/** Offset in minutes from an ISO string like 2026-12-03T14:05:00+05:30 (Z = 0). */
export function offsetOf(iso) {
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(iso || '');
  if (!m) return /Z$/.test(iso || '') ? 0 : -new Date().getTimezoneOffset();
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** Format a wall-clock Date (UTC fields = local time) back to ISO with offset. */
function fmt(wall, off) {
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  return (
    `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}` +
    `T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
  );
}

/** Parse a time phrase inside `s`. Returns { iso, matched } or null. */
export function parseWhen(s, nowIso) {
  const now = nowIso || new Date().toISOString();
  const off = offsetOf(now);
  const wallNow = new Date(Date.parse(now) + off * 60000);
  const t = s.toLowerCase();
  let found = false;

  let m = /\bin\s+(\d+|an?|one|two|five|ten)\s*(min(?:ute)?s?|hours?|hrs?)\b/.exec(t);
  if (m) {
    const words = { a: 1, an: 1, one: 1, two: 2, five: 5, ten: 10 };
    const n = words[m[1]] ?? Number(m[1]);
    const mins = /^h/.test(m[2]) ? n * 60 : n;
    const d = new Date(wallNow.getTime() + mins * 60000);
    d.setUTCSeconds(0);
    return { iso: fmt(d, off), matched: m[0] };
  }

  const d = new Date(wallNow);
  d.setUTCSeconds(0, 0);
  const matched = [];
  let hour = null;
  let minute = 0;

  if ((m = /\b(today|tonight|tomorrow|kal)\b/.exec(t))) {
    found = true;
    matched.push(m[0]);
    if (m[1] === 'tomorrow' || m[1] === 'kal') d.setUTCDate(d.getUTCDate() + 1);
    if (m[1] === 'tonight') hour = 21;
  } else if ((m = /\b(?:on\s+|next\s+|this\s+|by\s+)?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|urday|rsday)?\b/.exec(t))) {
    const idx = DAYS.findIndex((dn) => dn.startsWith(m[1]));
    if (idx >= 0) {
      found = true;
      matched.push(m[0]);
      let diff = (idx - d.getUTCDay() + 7) % 7;
      if (diff === 0) diff = 7;
      d.setUTCDate(d.getUTCDate() + diff);
    }
  }

  if ((m = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)\b/.exec(t)) || (m = /\bat\s+(\d{1,2})(?::(\d{2}))?\b/.exec(t))) {
    found = true;
    matched.push(m[0]);
    hour = Number(m[1]) % 24;
    minute = Number(m[2] || 0);
    const ap = m[3];
    if (ap === 'pm' && hour < 12) hour += 12;
    if (ap === 'am' && hour === 12) hour = 0;
    if (!ap || ap === 'baje') {
      if (/\b(evening|night|raat|shaam)\b/.test(t) && hour < 12) hour += 12;
      else if (!/\b(morning|subah)\b/.test(t) && hour >= 1 && hour <= 7) hour += 12;
    }
  } else if ((m = /\b(morning|subah|afternoon|evening|shaam|night|raat|noon)\b/.exec(t))) {
    found = true;
    matched.push(m[0]);
    hour = { morning: 9, subah: 9, afternoon: 14, evening: 18, shaam: 18, night: 21, raat: 21, noon: 12 }[m[1]];
  }
  if (/\b(subah|morning)\b/.test(t) && hour !== null && hour >= 12 && !/pm/.test(t)) hour -= 12;

  if (!found) return null;
  if (hour === null) hour = 9;
  d.setUTCHours(hour, minute);
  // Only a time given and already past today -> tomorrow.
  if (d <= wallNow && !/\b(today|tonight|tomorrow|kal|sun|mon|tue|wed|thu|fri|sat)/.test(t)) d.setUTCDate(d.getUTCDate() + 1);
  return { iso: fmt(d, off), matched: matched.join(' ') };
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const clean = (s) => s.replace(/\s+/g, ' ').replace(/^[\s,.;]+|[\s,.;!?]+$/g, '').trim();

function stripWhen(s, when) {
  let out = s;
  if (when?.matched) for (const part of when.matched.split(' ')) out = out.replace(new RegExp(`\\b${part}\\b`, 'i'), ' ');
  out = out.replace(/\b(subah|shaam|raat|baje|morning|evening|tonight)\b/gi, ' ');
  out = out.replace(/\b(at|on|by|this|next|in)\s*$/i, ' ').replace(/\b(at|on|by)\s+(?=\s|$)/gi, ' ');
  return clean(out);
}

function splitItems(s) {
  return s
    .split(/\s*(?:,|\band\b|&|\bplus\b)\s*/i)
    .map((x) => clean(x.replace(/^(some|a|an|the)\s+/i, '')))
    .filter(Boolean);
}

import { appClause } from './intents.js';

function planClause(raw, ctx) {
  const viaApp = appClause(raw);
  if (viaApp) return viaApp;
  // Questions and small talk are conversation, not commands ("what is the weather today" is not a reminder).
  if (/^(?:what|what's|whats|who|why|how|when|where|which|is|are|can|could|do|does|did|will|would|tell me|explain|define|give me|show me a)\b/i.test(clean(raw)) && !/^(?:what|when)\s+(?:time|day)\s+(?:is|do)\s+i\b/i.test(clean(raw))) return [];
  const c = clean(raw.replace(/^(please|also|can you|could you|i need you to)\s+/i, ''));
  const lc = c.toLowerCase();
  let m;

  // Follow-ups: "make it 9am", "move that to saturday"
  if (/^(actually\s+)?(make|move|change|push|shift)\s+(it|that|this|the)/.test(lc) && ctx.recent?.length) {
    const timed = ctx.recent.filter((r) => ['reminder', 'task', 'event'].includes(r.type));
    const named = timed.filter((r) =>
      String(r.text || r.title || '')
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length > 2 && lc.includes(w)),
    );
    const last = (named.length ? named : timed)[(named.length ? named : timed).length - 1];
    if (!last) return [];
    const when = parseWhen(c, ctx.now);
    if (when) {
      const field = { reminder: 'datetime', task: 'due', event: 'start' }[last.type];
      const prev = last.datetime || last.due || last.start;
      const hasDay = /\b(today|tonight|tomorrow|kal|sun|mon|tue|wed|thu|fri|sat)/i.test(c);
      const hasTime = /(\d\s*(am|pm|baje)|\bat\s+\d|\d:\d|morning|afternoon|evening|night|tonight|noon|subah|shaam|raat)/i.test(c);
      if (prev && !hasDay && !/\bin\s+\d/.test(c)) when.iso = prev.slice(0, 11) + when.iso.slice(11);
      else if (prev && hasDay && !hasTime) when.iso = when.iso.slice(0, 11) + prev.slice(11);
      if (field) return [{ tool: 'update_item', args: { item_type: last.type, item_id: last.id, changes: { [field]: when.iso } } }];
    }
  }

  if ((m = /^(?:start|set)\s+(?:a\s+)?(\d+)[\s-]*(min(?:ute)?s?|hours?)\s+timer(?:\s+for\s+(.*))?/.exec(lc)) || (m = /^(?:set\s+(?:a\s+)?)?timer\s+(?:for\s+)?(\d+)\s*(min(?:ute)?s?|hours?)(?:\s+for\s+(.*))?/.exec(lc))) {
    const mins = /^h/.test(m[2]) ? Number(m[1]) * 60 : Number(m[1]);
    return [{ tool: 'set_timer', args: { minutes: mins, ...(m[3] ? { label: clean(m[3]) } : {}) } }];
  }

  if ((m = /^(?:directions|navigate|take me)\s+(?:to\s+)?(.*)/.exec(lc))) {
    return [{ tool: 'open_maps', args: { query: clean(m[1]) } }];
  }

  if ((m = /^(?:send\s+(?:a\s+)?)?(whatsapp|text|sms|message)\s+(?:to\s+)?(?:my\s+)?(\w+)\s+(?:that\s+|saying\s+)?(.*)/.exec(lc))) {
    return [
      {
        tool: 'send_message',
        args: { channel: m[1] === 'whatsapp' ? 'whatsapp' : 'sms', to: cap(m[2]), text: cap(clean(m[3])) || 'Hi!' },
      },
    ];
  }

  if ((m = /^(?:e-?mail|mail|write (?:an )?email to)\s+(?:to\s+)?(?:my\s+)?([\w.@-]+)(?:\s+(?:that|saying|to say|about)\s+(.*))?/.exec(lc))) {
    const who = m[1];
    let about = clean(m[2] || '');
    about = about.replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, (d) => cap(d));
    about = about.replace(/\bi'?m\b/g, "I'm").replace(/\bi'll\b/g, "I'll").replace(/\bi\b/g, 'I');
    const rent = /rent/.test(ctx.full) && /(coming|it|pay)/.test(about || 'it');
    const subject = rent ? 'Rent payment' : about && about.length <= 45 ? cap(about) : 'Quick update';
    const line = rent
      ? `Just a heads-up that this month's rent is on its way and will be paid by Friday.`
      : about
        ? `I wanted to let you know that ${about.replace(/^that\s+/, '')}.`
        : 'I wanted to get in touch with you.';
    const body = `Hi ${cap(who)},\n\n${line}\n\nThanks,\n– ${ctx.userName}`;
    return [{ tool: 'draft_email', args: { to: who, subject, body } }];
  }

  if ((m = /^(?:add|put|buy)\s+(.*?)\s+(?:to|on|in)\s+(?:my\s+|the\s+)?([\w ]+?)(?:\s+list)?$/.exec(lc))) {
    let list = clean(m[2]);
    if (/grocer/.test(list)) list = 'groceries';
    return [{ tool: 'add_to_list', args: { list_name: list, items: splitItems(m[1]) } }];
  }
  if ((m = /^pack\s+(.*?)(?:\s+for\s+(?:the\s+)?(.*))?$/.exec(lc))) {
    return [{ tool: 'add_to_list', args: { list_name: 'packing', items: splitItems(m[1]) } }];
  }
  if ((m = /^buy\s+(.*)/.exec(lc))) {
    return [{ tool: 'add_to_list', args: { list_name: 'groceries', items: splitItems(m[1]) } }];
  }

  const when = parseWhen(c, ctx.now);

  if ((m = /^(?:remind me|reminder)\s+(?:to\s+|about\s+|that\s+)?(.*)/.exec(lc)) || /yaad dila/.test(lc)) {
    const what = m ? stripWhen(m[1], when).replace(/^(to|about)\s+/i, '') : stripWhen(lc.replace(/yaad dila\w*/, '').replace(/\bbaje\b/, ''), when);
    return [
      {
        tool: 'create_reminder',
        args: { text: cap(what) || 'Reminder', datetime: when?.iso || parseWhen('in 1 hour', ctx.now).iso },
      },
    ];
  }

  if (/^(meeting|meet|lunch|dinner|call with|appointment|schedule|book)\b/.test(lc) && when) {
    const loc = /\bat\s+([a-z][\w' ]+?)(?:\s+(?:on|at|tomorrow|today)\b|$)/.exec(stripWhen(lc, when));
    let title = stripWhen(c, when);
    if (loc) title = clean(title.replace(new RegExp(`\\bat\\s+${loc[1]}`, 'i'), ''));
    const start = when.iso;
    const end = fmt(new Date(Date.parse(start) + offsetOf(start) * 60000 + 3600000), offsetOf(start));
    return [{ tool: 'add_calendar_event', args: { title: cap(title), start, end, ...(loc ? { location: cap(loc[1]) } : {}) } }];
  }

  if (/^call\b/.test(lc) && when) {
    return [{ tool: 'create_reminder', args: { text: cap(stripWhen(c, when)), datetime: when.iso } }];
  }

  if (/\b(need to|have to|must|todo|to-do|task|finish|submit|complete)\b/.test(lc)) {
    const title = cap(
      stripWhen(c, when)
        .replace(/^(i\s+)?(need to|have to|must)\s+/i, '')
        .replace(/,?\s*(it'?s|its)\s+(urgent|important).*$/i, '')
        .replace(/^(add\s+)?(a\s+)?(task|todo|to-do)\s*(to\s+)?/i, '')
        .trim(),
    );
    const priority = /urgent|asap|important|critical/.test(lc) ? 'high' : 'medium';
    return [{ tool: 'add_task', args: { title, priority, ...(when ? { due: when.iso } : {}) } }];
  }

  if (when) return [{ tool: 'create_reminder', args: { text: cap(stripWhen(c, when)), datetime: when.iso } }];
  return [];
}

/** Plan actions for `text` without an LLM. Returns { reply, actions, mock: true }. */
export function mockPlan(text, { now, recent = [], userName = 'Me' } = {}) {
  const ctx = { now: now || new Date().toISOString(), recent, userName, full: (text || '').toLowerCase() };
  const clauses = String(text || '')
    .replace(/[.!]+\s*/g, ', ')
    .split(SPLIT)
    .filter((s) => s && s.trim());
  const actions = clauses.flatMap((c) => planClause(c, ctx));
  if (!actions.length) {
    const t = String(text || '');
    if (/\b(thanks|thank you|thx)\b/i.test(t)) return { reply: "You're welcome!", actions: [], mock: true };
    if (/^\s*(hi|hello|hey|yo|good (morning|afternoon|evening)|how are you|what'?s up)\b/i.test(t)) return { reply: "Hey! I'm here. Tell me what to do, like 'remind me to drink water in 2 minutes'.", actions: [], mock: true };
    return {
      reply: "I'm offline right now, so I can only handle commands: reminders, tasks, lists, emails, events, timers, messages, calls, maps and opening apps. Try “open Gilbert Hills on Maps”.",
      actions: [],
      mock: true,
    };
  }
  const n = actions.length;
  return { reply: n === 1 ? 'Got it, 1 thing.' : `Got it, ${n} things.`, actions, mock: true };
}

/** Rule-based daily brief for mock mode. */
export function mockBrief(day = {}) {
  const parts = [];
  const r = day.reminders || [];
  const t = day.tasks || [];
  const e = day.events || [];
  const next = (day.next || []).length ? ` Coming up: ${day.next.map((x) => `${x.text}, ${x.when}`).join('; ')}.` : '';
  if (!r.length && !t.length && !e.length) return `Your day is wide open. Nothing scheduled, no tasks due.${next || ' Enjoy it!'}`;
  if (e.length) parts.push(`You have ${e.length} event${e.length > 1 ? 's' : ''}: ${e.map((x) => `${x.title} at ${x.time}`).join(', ')}.`);
  if (r.length) parts.push(`${r.length} reminder${r.length > 1 ? 's' : ''}: ${r.map((x) => `${x.text} at ${x.time}`).join(', ')}.`);
  if (t.length) {
    const high = t.filter((x) => x.priority === 'high');
    parts.push(`${t.length} open task${t.length > 1 ? 's' : ''}${high.length ? `, and ${high[0].title} is urgent` : ''}.`);
  }
  return `Here's your day. ${parts.join(' ')}${next}`;
}
