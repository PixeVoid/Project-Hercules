import { useLiveQuery } from 'dexie-react-hooks';
import { formatDistanceToNow } from 'date-fns';
import { motion } from 'framer-motion';
import { db } from '../db.js';
import { describe } from '../toolMeta.js';
import { canUndo, openLink, undoEntry } from '../executor.js';

const STATUS = {
  done: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  failed: 'bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300',
  planned: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  undone: 'bg-ink-100 text-ink-500 dark:bg-white/10 dark:text-ink-400',
};

export default function Timeline() {
  const data = useLiveQuery(async () => {
    const runs = await db.runs.orderBy('id').reverse().limit(40).toArray();
    const rows = await db.timeline.where('runId').anyOf(runs.map((r) => r.id)).toArray();
    return runs.map((r) => ({ ...r, rows: rows.filter((x) => x.runId === r.id).sort((a, b) => a.id - b.id) }));
  });
  if (!data) return null;
  if (!data.length)
    return (
      <div className="pt-16 text-center text-ink-400">
        <p className="text-4xl">🕒</p>
        <p className="mt-2 font-medium">No actions yet</p>
        <p className="text-sm">Everything the agent runs shows up here.</p>
      </div>
    );
  return (
    <div className="grid gap-4 pt-2 pb-4">
      <h2 className="text-2xl font-bold tracking-tight">Timeline</h2>
      {data.map((run) => (
        <motion.section key={run.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-3">
          <header className="flex items-baseline justify-between gap-3 px-1">
            <p className="line-clamp-2 text-sm font-semibold">“{run.transcript}”</p>
            <span className="shrink-0 text-xs text-ink-400">{formatDistanceToNow(run.createdAt, { addSuffix: true })}</span>
          </header>
          <ol className="relative mt-2 ml-3 border-l-2 border-ink-100 dark:border-white/10">
            {run.rows.map((row) => {
              const d = describe(row);
              return (
                <li key={row.id} className="relative flex items-center gap-2 py-1.5 pl-4">
                  <span className="absolute -left-[7px] size-3 rounded-full border-2 border-white bg-brand-400 dark:border-ink-900" />
                  <span className="text-base">{d.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-medium ${row.status === 'undone' ? 'text-ink-400 line-through' : ''}`}>{d.title}</p>
                    <p className="truncate text-xs text-ink-500 dark:text-ink-400">{row.error || row.note || d.detail}</p>
                  </div>
                  <span className={`chip ${STATUS[row.status]}`}>{row.status}</span>
                  {row.link && row.status === 'done' && (
                    <button type="button" aria-label="Open again" className="grid size-7 place-items-center rounded-full text-xs text-ink-500 hover:bg-ink-100 dark:hover:bg-white/10" onClick={() => openLink(row.link)}>
                      ↗
                    </button>
                  )}
                  {canUndo(row) && (
                    <button type="button" className="rounded-full px-2 py-1 text-xs font-semibold text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-white/5" onClick={() => undoEntry(row)}>
                      Undo
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </motion.section>
      ))}
    </div>
  );
}
