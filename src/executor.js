// Runs approved tool calls on the phone and records each one in the timeline.
import { db } from './db.js';
import { downloadIcs, googleCalendarUrl, endOf } from './tools/calendar.js';
import { mailtoUrl, messageUrl, mapsUrl } from './tools/links.js';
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
    if (nudgesOn()) schedulePush(emailNudgePush(args)); // "Did you send it?" banner in 30 min
    return { link: { url: mailtoUrl(args), label: 'Open email draft', kind: 'mail' } };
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

  async send_message(args) {
    return { link: { url: messageUrl(args), label: args.channel === 'whatsapp' ? 'Open WhatsApp' : 'Open Messages', kind: 'msg' } };
  },

  async open_maps(args) {
    return { link: { url: mapsUrl(args), label: 'Open Maps', kind: 'maps' } };
  },

  async set_timer({ minutes, label }) {
    const id = await db.timers.add({ label: label || '', minutes, endsAt: now() + minutes * 60000, done: 0, createdAt: now() });
    return { result: { type: 'timer', id } };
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
      await db.timeline.update(rowId, { status: 'done', result: out.result || null, link: out.link || null, note: out.note || null, undo: out.undo || null });
      outcomes.push({ ...out, ok: true, tool: action.tool, timelineId: rowId });
    } catch (e) {
      await db.timeline.update(rowId, { status: 'failed', error: e.message });
      outcomes.push({ ok: false, tool: action.tool, error: e.message, timelineId: rowId });
    }
  }
  return { runId, outcomes };
}

/** Open the link attached to an outcome (mailto / .ics / wa.me / maps). */
export function openLink(link) {
  if (!link) return;
  if (link.kind === 'ics') return downloadIcs(link.event);
  if (/^https?:/.test(link.url)) window.open(link.url, '_blank', 'noopener');
  else window.location.href = link.url;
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
