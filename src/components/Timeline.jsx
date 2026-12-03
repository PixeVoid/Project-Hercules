import { memo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatDistanceToNow } from 'date-fns';
import { motion } from 'framer-motion';
import { ArrowUpRight, Undo2 } from 'lucide-react';
import { PulseIcon as History } from './Icons.jsx';
import { db } from '../db.js';
import { describe, TINT } from '../toolMeta.js';
import { canUndo, openLink, undoEntry } from '../executor.js';

const STATUS = {
  done: 'bg-[#e3ebdc] text-[#4f6b45] dark:bg-[#4f6b45]/30 dark:text-[#b9d3ad]',
  failed: 'bg-[#f3dcd8] text-[#a23b2e]',
  planned: 'bg-brand-100 text-brand-700',
  undone: 'bg-ink-100 text-ink-500 dark:bg-white/10 dark:text-ink-400',
};

function Timeline() {
  const data = useLiveQuery(async () => {
    const runs = await db.runs.orderBy('id').reverse().limit(40).toArray();
    const rows = await db.timeline.where('runId').anyOf(runs.map((r) => r.id)).toArray();
    return runs.map((r) => ({ ...r, rows: rows.filter((x) => x.runId === r.id).sort((a, b) => a.id - b.id) }));
  });
  if (!data) return null;
  if (!data.length)
    return (
      <div className="grid justify-items-center gap-2 pt-20 text-center text-ink-400">
        <span className="grid size-16 place-items-center rounded-3xl bg-white/80 text-brand-600 shadow-sm">
          <History className="size-7" />
        </span>
        <p className="font-semibold text-ink-700">No actions yet</p>
        <p className="text-sm">Everything the agent runs shows up here.</p>
      </div>
    );
  return (
    <div className="grid grid-cols-1 items-start gap-3 pb-4 lg:grid-cols-2">
      {data.map((run) => (
        <motion.section key={run.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-4">
          <header className="flex items-baseline justify-between gap-3">
            <p className="line-clamp-2 text-[15px] font-semibold">“{run.transcript}”</p>
            <span className="shrink-0 text-xs text-ink-400">{formatDistanceToNow(run.createdAt, { addSuffix: true })}</span>
          </header>
          <ol className="mt-3 grid gap-2">
            {run.rows.map((row) => {
              const d = describe(row);
              return (
                <li key={row.id} className="flex items-center gap-3">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${TINT[d.tint] || TINT.sand}`}>
                    <d.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-semibold ${row.status === 'undone' ? 'text-ink-400 line-through' : ''}`}>{d.title}</p>
                    <p className="truncate text-xs text-ink-500 dark:text-ink-400">{row.error || row.note || d.detail}</p>
                  </div>
                  <span className={`chip ${STATUS[row.status]}`}>{row.status}</span>
                  {row.link && row.status === 'done' && (
                    <button type="button" aria-label="Open again" className="grid size-8 place-items-center rounded-full text-ink-500 hover:bg-ink-100 dark:hover:bg-white/10" onClick={() => openLink(row.link)}>
                      <ArrowUpRight className="size-4" />
                    </button>
                  )}
                  {canUndo(row) && (
                    <button type="button" aria-label="Undo" className="grid size-8 place-items-center rounded-full text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-white/5" onClick={() => undoEntry(row)}>
                      <Undo2 className="size-4" />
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

export default memo(Timeline);
