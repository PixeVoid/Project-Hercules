// Keeps server-side push schedules in step with the local database. Hooks run for every code path
// (assistant actions, snooze from the banner, undo, manual delete), so nothing else has to remember.
import { db } from './db.js';
import { cancelPush, schedulePush, reminderPush, eventPush, timerPush, pushEnabled } from './push.js';

const off = () => window.__ttdNoPush || !pushEnabled();

db.reminders.hook('creating', function (pk, obj) {
  this.onsuccess = (id) => !off() && !obj.fired && schedulePush(reminderPush({ ...obj, id }));
});
db.reminders.hook('updating', function (mods, pk, obj) {
  const next = { ...obj, ...mods };
  this.onsuccess = () => {
    if (off()) return;
    if (next.fired) cancelPush(`r${pk}`);
    else schedulePush(reminderPush({ ...next, id: pk }));
  };
});
db.reminders.hook('deleting', (pk) => {
  if (!off()) cancelPush(`r${pk}`);
});

db.events.hook('creating', function (pk, obj) {
  this.onsuccess = (id) => !off() && schedulePush(eventPush({ ...obj, id }));
});
db.events.hook('updating', function (mods, pk, obj) {
  this.onsuccess = () => !off() && schedulePush(eventPush({ ...obj, ...mods, id: pk }));
});
db.events.hook('deleting', (pk) => {
  if (!off()) cancelPush(`e${pk}`);
});

db.timers.hook('creating', function (pk, obj) {
  this.onsuccess = (id) => !off() && schedulePush(timerPush({ ...obj, id }));
});
db.timers.hook('updating', function (mods, pk, obj) {
  const next = { ...obj, ...mods };
  this.onsuccess = () => !off() && (next.done ? cancelPush(`t${pk}`) : schedulePush(timerPush({ ...next, id: pk })));
});
db.timers.hook('deleting', (pk) => {
  if (!off()) cancelPush(`t${pk}`);
});

/** Register everything still pending (used right after push is switched on). */
export async function syncAll() {
  const now = Date.now();
  for (const r of await db.reminders.filter((r) => !r.fired && Date.parse(r.at) > now).toArray()) schedulePush(reminderPush(r));
  for (const e of await db.events.filter((e) => Date.parse(e.start) > now).toArray()) schedulePush(eventPush(e));
  for (const t of await db.timers.filter((t) => !t.done && t.endsAt > now).toArray()) schedulePush(timerPush(t));
}
