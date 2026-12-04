// Runs approved tool calls on the phone and records each one in the timeline.
import { db } from './db.js';
import { downloadIcs, googleCalendarUrl, endOf } from './tools/calendar.js';
import { mailtoUrl, whatsappUrl, telegramUrl, smsUrl, telUrl, mapsUrl, appLink, appLabel, clockAlarmLink, clockTimerLink } from './tools/links.js';
import { findContact } from './contacts.js';
import { emailNudgePush, nudgesOn, schedulePush } from './push.js';

const now = () => Date.now();

// Each handler returns { result?: {type, id}, link?: {url, label}, note?, undo?: data }
const handlers = {
  async create_reminder({ text, datetime }) {
    const id = await db.reminders.add({ text, at: new Date(datetime).toISOString(), fired: 0, createdAt: now() });
    return { result: { type: 'reminder', id } };
  },

  async add_task({ title, due, priority = 'medium' }) {
    const id = await db.tasks.add({ title, due: due ? new Date(due).toISOString() : null, priority, done: 0, createdAt: now() });
    return { result: { type: 'task', id } };
  },

  async add_to_list({ list_name, items }) {
    const listName = list_name.toLowerCase();
    const existing = new Set((await db.lists.where('listName').equals(listName).filter((r) => !r.done).toArray()).map((r) => r.item.toLowerCase()));
    const fresh = items.filter((i) => !existing.has(i.toLowerCase()));
    const ids = await db.lists.bulkAdd(
      fresh.map((item) => ({ listName, item, done: 0, createdAt: now() })),
      { allKeys: true },
    );
    const dupes = items.length - fresh.length;
    return { result: { type: 'list_item', id: ids }, note: dupes ? `${dupes} already on the list` : undefined };
  },

  async draft_email(args) {
    return { ready: true, link: { url: mailtoUrl(args), label: 'Open email draft', kind: 'mail' }, note: 'Opens your mail app with the draft. You press send.' };
  },

  async add_calendar_event(args) {
    const ev = { ...args, end: endOf(args) };
    const id = await db.events.add({
      title: ev.title,
      start: new Date(ev.start).toISOString(),
      end: new Date(ev.end).toISOString(),
      location: ev.location || '',
      notes: ev.notes || '',
      createdAt: now(),
    });
    return {
      result: { type: 'event', id },
      link: { kind: 'ics', label: 'Add to calendar', event: ev, alt: googleCalendarUrl(ev) },
    };
  },

  // The handlers below only PREPARE something another app finishes. They return `ready` (not "done"): the
  // user taps the Open link, and nothing is claimed as sent until they do.
  async send_message({ channel, to, text }) {
    const c = await findContact(to);
    const phone = c?.phone || '';
    const link =
      channel === 'telegram'
        ? { url: telegramUrl(phone, text), label: 'Open Telegram', kind: 'msg' }
        : channel === 'sms'
          ? { url: smsUrl(phone, text), label: 'Open Messages', kind: 'msg' }
          : { url: whatsappUrl(phone, text), label: 'Open WhatsApp', kind: 'msg' };
    const app = channel === 'sms' ? 'Messages' : channel === 'telegram' ? 'Telegram' : 'WhatsApp';
    return {
      ready: true,
      link,
      needNumber: phone ? null : { name: to, channel },
      note: phone ? `Chat with ${to} opens with your message filled in. You press send in ${app}.` : `No number saved for ${to}. Open ${app} and pick them there, or save the number below.`,
    };
  },

  async make_call({ to }) {
    const c = await findContact(to);
    return {
      ready: true,
      link: { url: telUrl(c?.phone || ''), label: c?.phone ? 'Call' : 'Open dialer', kind: 'tel' },
      needNumber: c?.phone ? null : { name: to, channel: 'call' },
      note: c?.phone ? `Opens the dialer for ${to}. You press call.` : `No number saved for ${to}. The dialer opens empty, or save the number below.`,
    };
  },

  async open_maps({ query, mode }) {
    return { ready: true, link: { url: mapsUrl({ query, mode }), label: mode === 'navigate' ? 'Start navigation' : 'Open Google Maps', kind: 'maps' }, note: mode === 'navigate' ? 'Opens Google Maps with directions ready. You press Start.' : 'Opens Google Maps at this place.' };
  },

  async open_url({ url }) {
    if (!/^https?:\/\//i.test(url)) throw new Error('Only http and https addresses can be opened.');
    let host = url;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      throw new Error('That is not a valid address.');
    }
    return { ready: true, link: { url, label: /google\.[a-z.]+\/search/.test(url) ? 'Search Google' : `Open ${host}`, kind: 'web', newTab: true }, note: 'Opens in a new browser tab.' };
  },

  async open_app({ app, query }) {
    const link = appLink(app, query);
    if (!link) throw new Error(`${appLabel(app)} can only be opened from an Android phone.`);
    return { ready: true, link: { ...link, kind: 'app' }, note: link.bestEffort ? `${appLabel(app)} may be blocked by your browser; if nothing happens, open it from your home screen.` : `Opens ${appLabel(app)}${query ? ` for “${query}”` : ''}.` };
  },

  async set_alarm({ time, date, label }) {
    const [h, m] = time.split(':').map(Number);
    const d = new Date();
    d.setSeconds(0, 0);
    if (date && date !== 'tomorrow') {
      const [y, mo, da] = date.split('-').map(Number);
      d.setFullYear(y, mo - 1, da);
    } else if (date === 'tomorrow') d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0);
    if (!date && d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); // next occurrence
    if (d.getTime() <= Date.now()) throw new Error('That time has already passed.');
    const id = await db.reminders.add({ text: label || 'Alarm', at: d.toISOString(), fired: 0, alarm: 1, createdAt: now() });
    const clock = clockAlarmLink({ hour: h, minute: m, label });
    return {
      result: { type: 'reminder', id },
      link: clock ? { ...clock, kind: 'app' } : null,
      note: `Rings ${d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} with sound and vibration while the app is open, and sends a banner if push is on. For a loud alarm that rings on a locked phone, also set it in the Clock app.`,
    };
  },

  async set_timer({ minutes, label }) {
    const id = await db.timers.add({ label: label || '', minutes, endsAt: now() + minutes * 60000, done: 0, createdAt: now() });
    const clock = clockTimerLink({ seconds: minutes * 60, label });
    return { result: { type: 'timer', id }, link: clock ? { ...clock, kind: 'app' } : null, note: 'Rings when time is up while the app is open, and sends a banner if push is on.' };
  },

  async update_item({ item_type, item_id, changes }) {
    const table = { reminder: db.reminders, task: db.tasks, list_item: db.lists, event: db.events }[item_type];
    const row = table && (await table.get(item_id));
    if (!row) throw new Error(`Couldn't find that ${item_type.replace('_', ' ')}`);
    const patch = {};
    const iso = (v) => new Date(v).toISOString();
    if (item_type === 'reminder') {
      if (changes.text) patch.text = changes.text;
      if (changes.datetime) Object.assign(patch, { at: iso(changes.datetime), fired: 0 });
    } else if (item_type === 'task') {
      if (changes.title) patch.title = changes.title;
      if (changes.due) patch.due = iso(changes.due);
      if (changes.priority) patch.priority = changes.priority;
    } else if (item_type === 'list_item') {
      if (changes.item) patch.item = changes.item;
    } else if (item_type === 'event') {
      if (changes.title) patch.title = changes.title;
      if (changes.location) patch.location = changes.location;
      if (changes.start) {
        const dur = Date.parse(row.end) - Date.parse(row.start) || 3600000;
        patch.start = iso(changes.start);
        patch.end = changes.end ? iso(changes.end) : new Date(Date.parse(patch.start) + dur).toISOString();
      } else if (changes.end) patch.end = iso(changes.end);
    }
    if (!Object.keys(patch).length) throw new Error('Nothing to change');
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, row[k]]));
    await table.update(item_id, patch);
    const out = { result: { type: item_type, id: item_id, updated: true }, undo: before };
    if (item_type === 'event') {
      const ev = { ...row, ...patch };
      out.link = { kind: 'ics', label: 'Re-add to calendar', event: ev, alt: googleCalendarUrl(ev) };
    }
    return out;
  },

  async summarize_day({ summary }) {
    return { note: summary, speak: summary };
  },
};

/** Execute approved actions. Returns per-action outcomes in order. */
export async function runPlan(transcript, actions) {
  const runId = await db.runs.add({ transcript, createdAt: now() });
  const outcomes = [];
  for (const action of actions) {
    const rowId = await db.timeline.add({ runId, tool: action.tool, args: action.args, status: 'planned', createdAt: now() });
    try {
      const h = handlers[action.tool];
      if (!h) throw new Error(`Unknown tool ${action.tool}`);
      const out = (await h(action.args)) || {};
      await db.timeline.update(rowId, { status: out.ready ? 'ready' : 'done', result: out.result || null, link: out.link || null, note: out.note || null, undo: out.undo || null, needNumber: out.needNumber || null });
      if (action.tool === 'draft_email' && nudgesOn()) schedulePush(emailNudgePush(action.args)); // "Did you send it?" banner in 30 min
      outcomes.push({ ...out, ok: true, tool: action.tool, timelineId: rowId });
    } catch (e) {
      await db.timeline.update(rowId, { status: 'failed', error: e.message });
      outcomes.push({ ok: false, tool: action.tool, error: e.message, timelineId: rowId });
    }
  }
  return { runId, outcomes };
}

/** Called when the user taps an Open link (the browser itself launches the app). Records that it was opened. */
export async function markOpened(timelineId) {
  if (timelineId) await db.timeline.update(timelineId, { status: 'opened' });
}

/** Calendar files are not links: this downloads the .ics. Other links are real <a href> elements. */
export function openLink(link) {
  if (link?.kind === 'ics') downloadIcs(link.event);
}

export const LAUNCH_TOOLS = new Set(['send_message', 'open_maps', 'make_call', 'open_app', 'open_url', 'draft_email']);

/**
 * Launch another app from inside a tap. Call this synchronously from the click handler (before any await):
 * Chrome only allows app launches during that tap's transient activation. https links use window.open so
 * this page stays alive; tel:/sms:/mailto:/intent: use location.href.
 * Returns a promise: true if the page lost focus/visibility within ~2.5s (the other app came forward),
 * false if it stayed in front (the launch probably did not happen).
 */
export function launchLink(link) {
  if (!link || link.kind === 'ics' || !link.url) return Promise.resolve(false);
  let settle;
  const done = new Promise((r) => (settle = r));
  const left = () => settle(true);
  const onVis = () => document.visibilityState === 'hidden' && left();
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', left);
  window.addEventListener('blur', left);
  const timer = setTimeout(() => settle(false), 2500);
  const cleanup = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', left);
    window.removeEventListener('blur', left);
  };
  try {
    if (/^https?:/i.test(link.url)) window.open(link.url, '_blank', 'noopener,noreferrer');
    else window.location.href = link.url;
  } catch {
    settle(false);
  }
  return done.then((v) => (cleanup(), v));
}

/** Build the link for a launch action ahead of time (contact lookup is async), so Approve can launch instantly. */
export async function prepareLaunch(action) {
  const h = handlers[action.tool];
  if (!h || !LAUNCH_TOOLS.has(action.tool)) return null;
  try {
    const out = await h(action.args);
    return { link: out.link || null, needNumber: out.needNumber || null, note: out.note };
  } catch {
    return null;
  }
}

/** Rebuild the link of a prepared action after the user saved a number. */
export async function relink(action) {
  const h = handlers[action.tool];
  if (!h) return null;
  const out = await h(action.args);
  return { link: out.link, needNumber: out.needNumber || null, note: out.note };
}

/** Undo one timeline entry. */
export async function undoEntry(entry) {
  const r = entry.result;
  if (r) {
    const table = { reminder: db.reminders, task: db.tasks, list_item: db.lists, event: db.events, timer: db.timers }[r.type];
    if (r.updated && entry.undo) await table.update(r.id, entry.undo);
    else if (table) await table.bulkDelete(Array.isArray(r.id) ? r.id : [r.id]);
  }
  await db.timeline.update(entry.id, { status: 'undone' });
}

export const canUndo = (entry) => entry.status === 'done' && !!entry.result;
export const isReady = (o) => !!(o && o.ok && o.ready);
