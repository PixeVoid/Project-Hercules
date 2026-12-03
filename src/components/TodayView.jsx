import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, isToday, endOfDay } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { db } from '../db.js';
import { askBrief } from '../agent.js';
import { when } from '../toolMeta.js';
import { downloadIcs } from '../tools/calendar.js';
import { Check } from './ListsView.jsx';

const PRIO = {
  high: 'bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300',
  medium: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  low: 'bg-ink-100 text-ink-500 dark:bg-white/10 dark:text-ink-400',
};

export function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const lang = localStorage.getItem('ttd-lang') || 'en-IN';
  u.lang = lang.startsWith('hi') ? 'en-IN' : lang;
  u.rate = 1.02;
  speechSynthesis.speak(u);
}

function Countdown({ endsAt }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
  return <span className="font-mono text-lg font-bold tabular-nums">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}

function Section({ title, count, children }) {
  return (
    <section className="card p-4">
      <header className="mb-1 flex items-baseline justify-between">
        <h3 className="text-[11px] font-bold tracking-widest text-ink-400 uppercase">{title}</h3>
        {count != null && <span className="text-xs text-ink-400">{count}</span>}
      </header>
      {children}
    </section>
  );
}

export default function TodayView() {
  const [brief, setBrief] = useState(null);
  const [loading, setLoading] = useState(false);

  const data = useLiveQuery(async () => {
    const now = Date.now();
    const eod = endOfDay(new Date()).getTime();
    const reminders = (await db.reminders.toArray()).filter((r) => !r.fired || Date.parse(r.at) > now - 3600000).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const events = (await db.events.toArray()).filter((e) => Date.parse(e.end) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const tasks = (await db.tasks.toArray()).sort(
      (a, b) => a.done - b.done || ({ high: 0, medium: 1, low: 2 }[a.priority] ?? 1) - ({ high: 0, medium: 1, low: 2 }[b.priority] ?? 1) || (Date.parse(a.due || '9999') - Date.parse(b.due || '9999')),
    );
    const timers = await db.timers.filter((t) => !t.done).toArray();
    return { reminders, events, tasks, timers, eod };
  });

  const myDay = async () => {
    if (!data) return;
    setLoading(true);
    const t = (iso) => format(new Date(iso), 'h:mm a');
    const day = {
      date: format(new Date(), 'EEEE d MMMM'),
      reminders: data.reminders.filter((r) => !r.fired && Date.parse(r.at) <= data.eod).map((r) => ({ text: r.text, time: t(r.at) })),
      events: data.events.filter((e) => isToday(new Date(e.start))).map((e) => ({ title: e.title, time: t(e.start), location: e.location })),
      tasks: data.tasks.filter((x) => !x.done).map((x) => ({ title: x.title, priority: x.priority, due: x.due ? when(x.due) : null })),
      next: data.reminders.filter((r) => !r.fired && Date.parse(r.at) > data.eod).slice(0, 2).map((r) => ({ text: r.text, when: when(r.at) })),
    };
    const out = await askBrief(day);
    setBrief(out.summary);
    setLoading(false);
    speak(out.summary);
  };

  if (!data) return null;
  const { reminders, events, tasks, timers } = data;
  const openTasks = tasks.filter((t) => !t.done);

  return (
    <div className="grid gap-4 pt-2 pb-4">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm font-medium text-ink-400">{format(new Date(), 'EEEE, d MMMM')}</p>
          <h2 className="text-2xl font-bold tracking-tight">Today</h2>
        </div>
        <button type="button" className="btn-primary" onClick={myDay} disabled={loading}>
          {loading ? 'Thinking…' : '☀️ My day'}
        </button>
      </div>

      <AnimatePresence>
        {(brief || loading) && (
          <motion.section
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-400 to-brand-700 p-4 text-white shadow-lg shadow-brand-500/30"
          >
            {loading ? (
              <div className="grid gap-2">
                <div className="h-3 w-3/4 rounded bg-white/30" />
                <div className="h-3 w-full rounded bg-white/30" />
                <div className="h-3 w-2/3 rounded bg-white/30" />
                <div className="shimmer absolute inset-0" />
              </div>
            ) : (
              <>
                <p className="leading-relaxed font-medium">{brief}</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold" onClick={() => speak(brief)}>
                    🔊 Read again
                  </button>
                  <button type="button" className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold" onClick={() => (speechSynthesis.cancel(), setBrief(null))}>
                    Close
                  </button>
                </div>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {timers.length > 0 && (
        <Section title="Timers">
          {timers.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-1.5">
              <span className="text-lg">⏱️</span>
              <span className="flex-1 font-medium">{t.label || `${t.minutes} min timer`}</span>
              <Countdown endsAt={t.endsAt} />
              <button type="button" aria-label="Cancel timer" className="px-1 text-ink-300 hover:text-red-500" onClick={() => db.timers.delete(t.id)}>
                ✕
              </button>
            </div>
          ))}
        </Section>
      )}

      <Section title="Reminders" count={reminders.filter((r) => !r.fired).length || null}>
        {!reminders.length && <p className="py-1 text-sm text-ink-400">No reminders. Try “remind me in 1 minute to stretch”.</p>}
        {reminders.map((r) => (
          <div key={r.id} className={`flex items-center gap-3 py-1.5 ${r.fired ? 'opacity-50' : ''}`}>
            <span className="text-lg">{r.fired ? '🔔' : '⏰'}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.text}</p>
              <p className="text-xs text-ink-500 dark:text-ink-400">{r.fired ? 'Fired · ' : ''}{when(r.at)}</p>
            </div>
            <button type="button" aria-label="Delete reminder" className="px-1 text-ink-300 hover:text-red-500" onClick={() => db.reminders.delete(r.id)}>
              ✕
            </button>
          </div>
        ))}
      </Section>

      <Section title="Upcoming events" count={events.length || null}>
        {!events.length && <p className="py-1 text-sm text-ink-400">Nothing on the calendar.</p>}
        {events.map((e) => (
          <div key={e.id} className="flex items-center gap-3 py-1.5">
            <div className="grid w-11 shrink-0 place-items-center rounded-xl bg-violet-100 py-1 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
              <span className="text-[10px] font-bold uppercase">{format(new Date(e.start), 'EEE')}</span>
              <span className="text-base leading-none font-bold">{format(new Date(e.start), 'd')}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{e.title}</p>
              <p className="truncate text-xs text-ink-500 dark:text-ink-400">
                {format(new Date(e.start), 'h:mm a')}
                {e.location ? ` · ${e.location}` : ''}
              </p>
            </div>
            <button type="button" aria-label="Add to calendar" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => downloadIcs(e)}>
              📅
            </button>
          </div>
        ))}
      </Section>

      <Section title="Tasks" count={openTasks.length || null}>
        {!tasks.length && <p className="py-1 text-sm text-ink-400">No tasks. Try “I need to finish the report by Thursday, it’s urgent”.</p>}
        {tasks.map((t) => (
          <div key={t.id} className="flex items-center gap-3 py-1.5">
            <Check done={!!t.done} onClick={() => db.tasks.update(t.id, { done: t.done ? 0 : 1 })} />
            <div className="min-w-0 flex-1">
              <p className={`truncate font-medium ${t.done ? 'text-ink-400 line-through' : ''}`}>{t.title}</p>
              {t.due && <p className="text-xs text-ink-500 dark:text-ink-400">Due {when(t.due)}</p>}
            </div>
            {!t.done && <span className={`chip ${PRIO[t.priority] || PRIO.medium}`}>{t.priority}</span>}
            <button type="button" aria-label="Delete task" className="px-1 text-ink-300 hover:text-red-500" onClick={() => db.tasks.delete(t.id)}>
              ✕
            </button>
          </div>
        ))}
      </Section>
    </div>
  );
}
