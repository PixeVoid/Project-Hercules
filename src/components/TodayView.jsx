import { memo, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, isToday, endOfDay, startOfDay } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { Flag, Volume2, X, CalendarPlus, Trash2 } from 'lucide-react';
import { BellIcon as Bell, CalendarIcon as CalendarDays, SunIcon as Sun, TimerIcon as Timer } from './Icons.jsx';
import { db } from '../db.js';
import { askBrief } from '../agent.js';
import { when, TINT } from '../toolMeta.js';
import { downloadIcs } from '../tools/calendar.js';
import { Check } from './ListsView.jsx';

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
  return <span className="font-semibold tabular-nums">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}

/** Semicircle of rounded segments, filled orange up to `value` of `total`. */
function ProgressArc({ done, total, children }) {
  const N = 10;
  const filled = total ? Math.round((done / total) * N) : 0;
  const R = 104;
  return (
    <div className="relative mx-auto w-full max-w-[300px] lg:max-w-[380px]">
      <svg viewBox="0 0 300 175" className="w-full overflow-visible" role="img" aria-label={`${done} of ${total} done`}>
        {Array.from({ length: N }, (_, i) => {
          const a = 180 + (i + 0.5) * (180 / N);
          const on = i < filled;
          return (
            <g key={i} transform={`translate(150 150) rotate(${a}) translate(${R} 0)`}>
              <motion.rect
                x={-19}
                y={-15}
                width={38}
                height={30}
                rx={11}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.04, type: 'spring', stiffness: 300, damping: 20 }}
                className={on ? 'fill-brand-400' : 'fill-ink-200/70 dark:fill-white/10'}
              />
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-x-0 top-[52%] grid justify-items-center text-center">{children}</div>
    </div>
  );
}

function Row({ icon: I, tint = 'orange', title, sub, right, faded }) {
  return (
    <div className={`flex items-center gap-3 py-2 ${faded ? 'opacity-50' : ''}`}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${TINT[tint]}`}>
        <I className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{title}</p>
        {sub && <p className="truncate text-sm text-ink-500 dark:text-ink-400">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

const del = 'grid size-8 place-items-center rounded-full text-ink-300 hover:bg-ink-100 hover:text-red-500 dark:hover:bg-white/10';

function Dashboard({ children }) {
  const [brief, setBrief] = useState(null);
  const [loading, setLoading] = useState(false);

  const data = useLiveQuery(async () => {
    const now = Date.now();
    const sod = startOfDay(new Date()).getTime();
    const eod = endOfDay(new Date()).getTime();
    const allR = (await db.reminders.toArray()).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const reminders = allR.filter((r) => Date.parse(r.at) >= sod || !r.fired);
    const events = (await db.events.toArray()).filter((e) => Date.parse(e.end) > sod).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const tasks = (await db.tasks.toArray()).sort(
      (a, b) => a.done - b.done || ({ high: 0, medium: 1, low: 2 }[a.priority] ?? 1) - ({ high: 0, medium: 1, low: 2 }[b.priority] ?? 1) || Date.parse(a.due || '9999') - Date.parse(b.due || '9999'),
    );
    const timers = await db.timers.filter((t) => !t.done).toArray();
    return { reminders, events, tasks, timers, now, eod, sod };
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
  const { reminders, events, tasks, timers, now, eod } = data;
  const todayR = reminders.filter((r) => Date.parse(r.at) <= eod);
  const todayE = events.filter((e) => Date.parse(e.start) <= eod);
  const total = todayR.length + todayE.length + tasks.length;
  const done = todayR.filter((r) => r.fired).length + todayE.filter((e) => Date.parse(e.end) < now).length + tasks.filter((t) => t.done).length;
  const laterR = reminders.filter((r) => Date.parse(r.at) > eod);
  const laterE = events.filter((e) => Date.parse(e.start) > eod);

  return (
    <div className="grid grid-cols-1 gap-4 pb-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-x-10"><div className="grid grid-cols-1 gap-4 lg:sticky lg:top-0">
      <ProgressArc done={done} total={total}>
        <Sun className="size-4 text-brand-600" />
        <p className="mt-1 text-xs font-medium text-ink-500">{format(new Date(), 'd MMM')}</p>
        <p className="text-4xl leading-none font-bold tracking-tight">
          {done}
          <span className="text-2xl text-ink-400">/{total}</span>
        </p>
        <p className="mt-1 text-xs font-semibold text-brand-600">{total ? (done === total ? 'All clear' : `${total - done} left today`) : 'Nothing planned'}</p>
      </ProgressArc>

      {total === 0 && children}

      <button type="button" onClick={myDay} disabled={loading} className="btn-ghost -mt-1 justify-self-center gap-2 py-2.5">
        <Sun className="size-4 text-brand-600" />
        {loading ? 'Thinking…' : 'Read me my day'}
      </button>

      <AnimatePresence>
        {(brief || loading) && (
          <motion.section initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="relative overflow-hidden rounded-[28px] bg-ink-800 p-5 text-white shadow-[0_14px_30px_-14px_rgba(0,0,0,.6)]">
            {loading ? (
              <div className="grid gap-2">
                <div className="h-3 w-3/4 rounded bg-white/15" />
                <div className="h-3 w-full rounded bg-white/15" />
                <div className="h-3 w-2/3 rounded bg-white/15" />
                <div className="shimmer absolute inset-0 opacity-30" />
              </div>
            ) : (
              <>
                <p className="leading-relaxed">{brief}</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-brand-400 px-3.5 py-1.5 text-xs font-bold text-ink-900" onClick={() => speak(brief)}>
                    <Volume2 className="size-3.5" /> Read again
                  </button>
                  <button type="button" className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold" onClick={() => (speechSynthesis.cancel(), setBrief(null))}>
                    Close
                  </button>
                </div>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {timers.length > 0 && (
        <section className="card px-4 py-2">
          {timers.map((t) => (
            <Row
              key={t.id}
              icon={Timer}
              title={t.label || `${t.minutes} min timer`}
              sub="Running"
              right={
                <>
                  <Countdown endsAt={t.endsAt} />
                  <button type="button" aria-label="Cancel timer" className={del} onClick={() => db.timers.delete(t.id)}>
                    <X className="size-4" />
                  </button>
                </>
              }
            />
          ))}
        </section>
      )}

      </div>
      <div className="grid grid-cols-1 gap-4">
      <SectionTitle title="Today" count={todayR.length + todayE.length} />
      <div className="grid grid-cols-1 gap-2.5">
        {!todayR.length && !todayE.length && <p className="card px-4 py-4 text-sm text-ink-500">Nothing scheduled. Tap the mic and say something.</p>}
        {todayE.map((e) => (
          <section key={`e${e.id}`} className="card px-4 py-1.5">
            <Row
              icon={CalendarDays}
              tint="rose"
              title={e.title}
              sub={`${format(new Date(e.start), 'h:mm a')}${e.location ? ` · ${e.location}` : ''}`}
              right={
                <>
                  <button type="button" aria-label="Add to calendar" className={del} onClick={() => downloadIcs(e)}>
                    <CalendarPlus className="size-4" />
                  </button>
                  <button type="button" aria-label="Delete event" className={del} onClick={() => db.events.delete(e.id)}>
                    <Trash2 className="size-4" />
                  </button>
                </>
              }
            />
          </section>
        ))}
        {todayR.map((r) => (
          <section key={`r${r.id}`} className="card px-4 py-1.5">
            <Row
              icon={Bell}
              title={r.text}
              sub={`${r.fired ? 'Done · ' : ''}${when(r.at)}`}
              faded={!!r.fired}
              right={
                <button type="button" aria-label="Delete reminder" className={del} onClick={() => db.reminders.delete(r.id)}>
                  <Trash2 className="size-4" />
                </button>
              }
            />
          </section>
        ))}
      </div>

      <SectionTitle title="Tasks" count={tasks.filter((t) => !t.done).length} />
      <div className="grid grid-cols-1 gap-2.5">
        {!tasks.length && <p className="card px-4 py-4 text-sm text-ink-500">No tasks yet. Try “I need to finish the report by Thursday, it’s urgent”.</p>}
        {tasks.map((t) => (
          <section key={t.id} className="card flex items-center gap-3 px-4 py-3.5">
            <Check done={!!t.done} onClick={() => db.tasks.update(t.id, { done: t.done ? 0 : 1 })} />
            <div className="min-w-0 flex-1">
              <p className={`truncate text-[15px] font-semibold ${t.done ? 'text-ink-400 line-through' : ''}`}>{t.title}</p>
              {t.due && <p className="text-sm text-ink-500 dark:text-ink-400">Due {when(t.due)}</p>}
            </div>
            {!t.done && t.priority === 'high' && (
              <span className="chip bg-brand-100 text-brand-700">
                <Flag className="size-3" /> urgent
              </span>
            )}
            <button type="button" aria-label="Delete task" className={del} onClick={() => db.tasks.delete(t.id)}>
              <Trash2 className="size-4" />
            </button>
          </section>
        ))}
      </div>

      {(laterR.length > 0 || laterE.length > 0) && (
        <>
          <SectionTitle title="Coming up" count={laterR.length + laterE.length} />
          <section className="card px-4 py-1.5">
            {laterE.map((e) => (
              <Row key={`e${e.id}`} icon={CalendarDays} tint="rose" title={e.title} sub={`${when(e.start)}${e.location ? ` · ${e.location}` : ''}`} right={<button type="button" aria-label="Delete event" className={del} onClick={() => db.events.delete(e.id)}><Trash2 className="size-4" /></button>} />
            ))}
            {laterR.map((r) => (
              <Row key={`r${r.id}`} icon={Bell} title={r.text} sub={when(r.at)} right={<button type="button" aria-label="Delete reminder" className={del} onClick={() => db.reminders.delete(r.id)}><Trash2 className="size-4" /></button>} />
            ))}
          </section>
        </>
      )}
      </div>
    </div>
  );
}

function SectionTitle({ title, count }) {
  return (
    <div className="mt-1 flex items-center justify-between px-1">
      <h3 className="text-lg font-bold tracking-tight">{title}</h3>
      {count > 0 && <span className="grid min-w-6 place-items-center rounded-full bg-brand-400 px-1.5 text-xs font-bold text-white">{count}</span>}
    </div>
  );
}

export default memo(Dashboard);
