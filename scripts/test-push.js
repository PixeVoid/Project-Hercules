// Tests the push scheduling core with in-memory store/queue and a fake sender. No network.
import { createHash, createHmac } from 'node:crypto';
import { createPush, verifyQstash } from '../shared/pushCore.js';
import { memoryStore, memoryQueue } from '../shared/pushInfra.js';

let fail = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', name, extra);
};

let clock = Date.parse('2026-12-04T10:00:00Z');
const sent = [];
const sender = {
  failWith: null,
  async send(sub, payload) {
    if (this.failWith) throw Object.assign(new Error('x'), { statusCode: this.failWith });
    sent.push({ sub, payload });
  },
};
const store = memoryStore();
const queue = memoryQueue();
const push = createPush({ env: { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }, store, queue, sender, now: () => clock });
const fireMsg = async (i) => push.fire(JSON.stringify(queue.log[i].payload), { 'x-local-queue': 'ok' });
const dev = 'device-1234567890abcdef';
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };

check('config', (await push.config()).json.push === true);
check('rejects schedule without subscription', (await push.schedule({ deviceId: dev, key: 'r1', at: '2026-12-04T10:05:00Z', title: 'Pay rent' })).status === 404);
check('rejects bad device id', (await push.subscribe({ deviceId: 'x', subscription: sub })).status === 400);
check('rejects http endpoint', (await push.subscribe({ deviceId: dev, subscription: { ...sub, endpoint: 'http://x' } })).status === 400);
check('subscribe', (await push.subscribe({ deviceId: dev, subscription: sub })).status === 200);

// schedule a reminder 5 minutes out
let r = await push.schedule({ deviceId: dev, key: 'r1', at: '2026-12-04T10:05:00Z', title: 'Pay rent', body: 'Reminder · Fri, 10:05 AM', kind: 'reminder' });
check('schedule queued', r.status === 200 && queue.log.length === 1 && queue.log[0].notBeforeSec === Date.parse('2026-12-04T10:05:00Z') / 1000);

// firing too early is not allowed to send; at the due time it sends the banner payload
clock = Date.parse('2026-12-04T10:05:00Z');
r = await fireMsg(0);
const p = sent[0]?.payload;
check('fire sends rich payload', r.json.sent && p.title === 'Pay rent' && p.body.includes('10:05') && p.tag === 'reminder-r1' && p.actions.map((a) => a.action).join() === 'done,snooze' && p.vibrate.length >= 2 && p.requireInteraction);

// edit supersedes the first queued message
clock = Date.parse('2026-12-04T10:00:00Z');
queue.log.length = 0;
sent.length = 0;
await push.schedule({ deviceId: dev, key: 'r2', at: '2026-12-04T10:10:00Z', title: 'Call mom', body: 'b', kind: 'reminder' });
await push.schedule({ deviceId: dev, key: 'r2', at: '2026-12-04T10:20:00Z', title: 'Call mom', body: 'b', kind: 'reminder' });
clock = Date.parse('2026-12-04T10:10:00Z');
check('old version ignored after edit', (await fireMsg(0)).json.ignored === true && sent.length === 0);
clock = Date.parse('2026-12-04T10:20:00Z');
check('new version fires', (await fireMsg(1)).json.sent === true && sent.length === 1);

// alarms get a long vibration and Stop / Snooze buttons
await push.schedule({ deviceId: dev, key: 'r9', at: '2026-12-04T10:20:00Z', title: '⏰ Gym', body: 'Alarm', kind: 'alarm' });
sent.length = 0;
clock = Date.parse('2026-12-04T10:20:00Z');
await fireMsg(queue.log.length - 1);
check('alarm payload: Stop + Snooze, long vibration, stays until dismissed', sent[0]?.payload.actions.map((a) => a.title).join() === 'Stop,Snooze 10 min' && sent[0].payload.vibrate.length >= 7 && sent[0].payload.requireInteraction);

// cancel
queue.log.length = 0;
sent.length = 0;
await push.schedule({ deviceId: dev, key: 'r3', at: '2026-12-04T10:30:00Z', title: 'Gym', body: '', kind: 'reminder' });
await push.cancel({ deviceId: dev, key: 'r3' });
clock = Date.parse('2026-12-04T10:30:00Z');
check('cancelled does not fire', (await fireMsg(0)).json.ignored === true && sent.length === 0);

// snooze after a delivered reminder
sent.length = 0;
queue.log.length = 0;
await push.schedule({ deviceId: dev, key: 'r4', at: '2026-12-04T10:30:00Z', title: 'Stretch', body: 'b', kind: 'reminder' });
await fireMsg(0);
const sn = await push.snooze({ deviceId: dev, key: 'r4', minutes: 10 });
check('snooze re-arms +10 min', sn.status === 200 && sn.json.at === '2026-12-04T10:40:00.000Z' && queue.log.at(-1).notBeforeSec === Date.parse('2026-12-04T10:40:00Z') / 1000);
clock = Date.parse('2026-12-04T10:40:00Z');
check('snoozed reminder fires again', (await fireMsg(queue.log.length - 1)).json.sent === true && sent.length === 2);

// snooze from the banner when the server record is gone: uses the notification data as fallback
const sn2 = await push.snooze({ deviceId: dev, key: 'gone', minutes: 5, fallback: { title: 'Old', body: 'x', kind: 'reminder' } });
check('snooze fallback rebuilds the item', sn2.status === 200);

// far-future reminders hop in <=6 day steps
queue.log.length = 0;
clock = Date.parse('2026-12-04T10:00:00Z');
await push.schedule({ deviceId: dev, key: 'far', at: '2027-02-01T10:00:00Z', title: 'Far', body: '', kind: 'reminder' });
check('far reminder first hop capped', queue.log[0].notBeforeSec === Math.floor((clock + 6 * 86400 * 1000) / 1000));
clock += 6 * 86400 * 1000;
const hop = await fireMsg(0);
check('far reminder requeues instead of sending', hop.json.requeued === true && queue.log.length === 2);

// gone subscription (410) is cleaned up, 500 retries
clock = Date.parse('2026-12-04T11:00:00Z');
queue.log.length = 0;
await push.schedule({ deviceId: dev, key: 'x1', at: '2026-12-04T11:00:00Z', title: 'X', body: '', kind: 'event' });
sender.failWith = 503;
check('transient push failure returns 500 so the queue retries', (await fireMsg(0)).status === 500);
sender.failWith = 410;
check('410 drops the subscription', (await fireMsg(0)).json.dropped === 'subscription gone' && (await push.schedule({ deviceId: dev, key: 'x2', at: '2026-12-04T12:00:00Z', title: 'Y' })).status === 404);
sender.failWith = null;

// unauthenticated fire is rejected
check('fire without signature rejected', (await push.fire('{}', {})).status === 401);

// QStash signature verification (HS256 JWT)
const body = JSON.stringify({ deviceId: dev, key: 'k', v: 1 });
const signWith = (key, over = {}) => {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const pl = Buffer.from(JSON.stringify({ iss: 'Upstash', sub: 'https://x/api/push/fire', exp: Math.floor(Date.now() / 1000) + 300, nbf: Math.floor(Date.now() / 1000) - 5, body: createHash('sha256').update(body).digest('base64url'), ...over })).toString('base64url');
  return `${h}.${pl}.${createHmac('sha256', key).update(`${h}.${pl}`).digest('base64url')}`;
};
check('qstash: valid signature', verifyQstash(body, signWith('current'), ['current', 'next']));
check('qstash: next key accepted', verifyQstash(body, signWith('next'), ['current', 'next']));
check('qstash: wrong key rejected', !verifyQstash(body, signWith('evil'), ['current', 'next']));
check('qstash: tampered body rejected', !verifyQstash(body + ' ', signWith('current'), ['current']));
check('qstash: expired rejected', !verifyQstash(body, signWith('current', { exp: 1 }), ['current']));
process.exit(fail);
