// Sample data so screens aren't empty during the demo.
import { addDays, setHours, setMinutes, startOfDay } from 'date-fns';
import { db, resetAll } from './db.js';

const at = (dayOffset, h, m = 0) => setMinutes(setHours(addDays(startOfDay(new Date()), dayOffset), h), m).toISOString();

export async function seedDemo() {
  window.__ttdNoPush = true; // sample data must not schedule real notifications
  await resetAll();
  const t = Date.now();
  const runId = await db.runs.add({ transcript: 'Add bread, butter and coffee to groceries and remind me to call mom tonight', createdAt: t - 3600000 });
  const listIds = await db.lists.bulkAdd(
    ['bread', 'butter', 'coffee'].map((item, i) => ({ listName: 'groceries', item, done: 0, createdAt: t - 3600000 + i })),
    { allKeys: true },
  );
  const remId = await db.reminders.add({ text: 'Call mom', at: at(0, 21), fired: 0, createdAt: t - 3600000 });
  await db.timeline.bulkAdd([
    { runId, tool: 'add_to_list', args: { list_name: 'groceries', items: ['bread', 'butter', 'coffee'] }, status: 'done', result: { type: 'list_item', id: listIds }, createdAt: t - 3600000 },
    { runId, tool: 'create_reminder', args: { text: 'Call mom', datetime: at(0, 21) }, status: 'done', result: { type: 'reminder', id: remId }, createdAt: t - 3600000 },
  ]);
  await db.lists.bulkAdd(['sunscreen', 'charger'].map((item) => ({ listName: 'packing', item, done: 0, createdAt: t })));
  await db.tasks.bulkAdd([
    { title: 'Submit hackathon project', due: at(1, 9), priority: 'high', done: 0, createdAt: t },
    { title: 'Book train tickets', due: null, priority: 'medium', done: 0, createdAt: t },
    { title: 'Water the plants', due: null, priority: 'low', done: 1, createdAt: t },
  ]);
  await db.events.add({ title: 'Team standup', start: at(0, 18), end: at(0, 18, 30), location: 'Discord', notes: '', createdAt: t });
  setTimeout(() => (window.__ttdNoPush = false), 500);
}
