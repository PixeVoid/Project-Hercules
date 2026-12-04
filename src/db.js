import Dexie from 'dexie';
import { localIso } from './time.js';

const li = (v) => (v ? localIso(v) : v);

export const db = new Dexie('talktodo');
db.version(1).stores({
  tasks: '++id, title, due, priority, done, createdAt',
  lists: '++id, listName, item, done, createdAt',
  reminders: '++id, text, at, fired, createdAt',
  events: '++id, title, start, end, location, createdAt',
  timeline: '++id, runId, tool, status, createdAt', // status: planned|done|failed|undone
  runs: '++id, transcript, createdAt',
  timers: '++id, endsAt, done, createdAt',
});
// v2: saved conversations. messages = [{ role: 'user'|'assistant'|'result', text, actions, outcomes, ts }]
db.version(2).stores({ chats: '++id, updatedAt, createdAt' });
// v3: phone numbers the user has saved or picked, so "message Riya" can open the right chat
db.version(3).stores({ contacts: '++id, key' });

/** Last few created items, sent to the agent so "that"/"it" follow-ups work. */
export async function recentItems(limit = 6) {
  const rows = await db.timeline.orderBy('id').reverse().filter((r) => r.status === 'done' && r.result?.type).limit(limit).toArray();
  const out = [];
  for (const r of rows.reverse()) {
    const { type, id } = r.result;
    const table = { reminder: db.reminders, task: db.tasks, list_item: db.lists, event: db.events }[type];
    const ids = Array.isArray(id) ? id : [id];
    for (const one of ids) {
      const row = table && (await table.get(one));
      if (!row) continue;
      if (type === 'reminder') out.push({ id: one, type, text: row.text, datetime: li(row.at) });
      if (type === 'task') out.push({ id: one, type, title: row.title, due: li(row.due), priority: row.priority });
      if (type === 'list_item') out.push({ id: one, type, item: row.item, list: row.listName });
      if (type === 'event') out.push({ id: one, type, title: row.title, start: li(row.start), end: li(row.end), location: row.location });
    }
  }
  const seen = new Set();
  const uniq = out.reverse().filter((x) => !seen.has(x.type + x.id) && seen.add(x.type + x.id)).reverse();
  return uniq.slice(-8);
}

export async function resetAll() {
  await Promise.all(db.tables.map((t) => t.clear()));
}
