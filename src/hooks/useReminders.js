import { useEffect, useState, useCallback } from 'react';
import { liveQuery } from 'dexie';
import { format } from 'date-fns';
import { db } from '../db.js';
import { deviceId } from '../push.js';

export async function ensureNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  }
  return Notification.permission;
}

// Ringing alert: repeats the chime and vibration until the user stops it (or 45s pass).
const rings = new Map();
export function startRing(key, ms = 45000) {
  stopRing(key);
  const tick = () => {
    chime();
    navigator.vibrate?.([350, 150, 350]);
  };
  tick();
  const id = setInterval(tick, 1700);
  const to = setTimeout(() => stopRing(key), ms);
  rings.set(key, () => {
    clearInterval(id);
    clearTimeout(to);
    navigator.vibrate?.(0);
  });
}
export function stopRing(key) {
  rings.get(key)?.();
  rings.delete(key);
}

let audioCtx;
function chime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    [880, 1318.5].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.5);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 0.55);
    });
  } catch {
    /* no audio */
  }
}

async function notify(title, body, tag, extra = {}) {
  if (!extra.ring) {
    navigator.vibrate?.([200, 100, 200]);
    chime();
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const kind = extra.kind || 'reminder';
  const opts = {
    body,
    tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    renotify: true,
    requireInteraction: true,
    vibrate: [160, 80, 160],
    timestamp: Date.now(),
    actions: kind === 'reminder' || kind === 'alarm' ? [{ action: 'done', title: kind === 'alarm' ? 'Stop' : 'Done' }, { action: 'snooze', title: 'Snooze 10 min' }] : [{ action: 'done', title: 'Dismiss' }],
    data: { kind, key: extra.key, title, body, url: '/?tab=home', deviceId: deviceId() },
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return reg.showNotification(title, opts);
  } catch {
    /* fall through */
  }
  try {
    const { actions, ...plain } = opts;
    new Notification(title, plain);
  } catch {
    /* Android Chrome requires the SW path */
  }
}

/**
 * Fires due reminders and timers while the app is open: precise setTimeout for
 * anything due soon, plus a 30s sweep (and on focus) as a safety net.
 * Returns the list of in-app alerts to show and a dismiss function.
 */
export function useReminders() {
  const [alerts, setAlerts] = useState([]);

  const fire = useCallback(async () => {
    const t = Date.now();
    const due = await db.reminders.filter((r) => !r.fired && Date.parse(r.at) <= t + 500).toArray();
    for (const r of due) {
      await db.reminders.update(r.id, { fired: 1 });
      setAlerts((a) => [...a, { key: `r${r.id}`, icon: '⏰', title: r.text, sub: r.alarm ? 'Alarm' : 'Reminder', ring: !!r.alarm }]);
      if (r.alarm) startRing(`r${r.id}`);
      notify(r.text, `${r.alarm ? 'Alarm' : 'Reminder'} · ${format(new Date(r.at), 'EEE, h:mm a')}`, `${r.alarm ? 'alarm' : 'reminder'}-r${r.id}`, { kind: r.alarm ? 'alarm' : 'reminder', key: `r${r.id}`, ring: !!r.alarm });
    }
    const timers = await db.timers.filter((x) => !x.done && x.endsAt <= t + 500).toArray();
    for (const x of timers) {
      await db.timers.update(x.id, { done: 1 });
      const title = x.label ? `${x.label}: time's up!` : "Time's up!";
      setAlerts((a) => [...a, { key: `t${x.id}`, icon: '⏱️', title, sub: `${x.minutes} min timer`, ring: true }]);
      startRing(`t${x.id}`, 30000);
      notify(title, `${x.minutes} minute timer finished`, `timer-t${x.id}`, { kind: 'timer', key: `t${x.id}`, ring: true });
    }
  }, []);

  useEffect(() => {
    let timeouts = [];
    const schedule = async () => {
      timeouts.forEach(clearTimeout);
      timeouts = [];
      const t = Date.now();
      const soon = t + 35 * 60000;
      const rs = await db.reminders.filter((r) => !r.fired && Date.parse(r.at) < soon).toArray();
      const ts = await db.timers.filter((x) => !x.done && x.endsAt < soon).toArray();
      for (const when of [...rs.map((r) => Date.parse(r.at)), ...ts.map((x) => x.endsAt)]) {
        timeouts.push(setTimeout(fire, Math.max(0, when - t) + 50));
      }
    };
    fire();
    schedule();
    const sweep = setInterval(() => {
      fire();
      schedule();
    }, 30000);
    // Re-schedule whenever reminders/timers change.
    const sub = liveQuery(() => Promise.all([db.reminders.count(), db.timers.count(), db.reminders.toArray()])).subscribe({
      next: () => schedule(),
    });
    const onVis = () => document.visibilityState === 'visible' && fire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      timeouts.forEach(clearTimeout);
      clearInterval(sweep);
      sub.unsubscribe();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fire]);

  const dismiss = (key) => {
    stopRing(key);
    setAlerts((a) => a.filter((x) => x.key !== key));
  };
  return { alerts, dismiss };
}
