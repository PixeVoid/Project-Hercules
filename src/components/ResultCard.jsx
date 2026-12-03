import { motion } from 'framer-motion';
import { Check, AlertCircle, ArrowUpRight } from 'lucide-react';
import { describe, TINT } from '../toolMeta.js';
import { openLink } from '../executor.js';

export default function ResultCard({ actions, outcomes, onDone }) {
  const ok = outcomes.filter((o) => o.ok).length;
  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
      <header className="flex items-center gap-3 px-5 pt-5">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
          className="grid size-11 place-items-center rounded-full bg-brand-400 text-white shadow-[0_8px_18px_-6px_rgba(236,122,60,.7)]"
        >
          <Check className="size-6" strokeWidth={3} />
        </motion.div>
        <div>
          <p className="text-lg font-bold tracking-tight">{ok === outcomes.length ? 'All done' : `${ok} of ${outcomes.length} done`}</p>
          <p className="text-sm text-ink-500 dark:text-ink-400">Saved on this phone</p>
        </div>
      </header>
      <ul className="mt-2 grid gap-0.5 px-2 pb-2">
        {outcomes.map((o, i) => {
          const d = describe(actions[i]);
          return (
            <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.12 }} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl p-2.5">
              <div className={`grid size-11 shrink-0 place-items-center rounded-2xl ${TINT[d.tint] || TINT.sand}`}>
                {o.ok ? <d.icon className="size-5" /> : <AlertCircle className="size-5 text-red-600" />}
              </div>
              <div className="min-w-0 flex-1 basis-32">
                <p className="truncate text-[15px] font-semibold">{d.title}</p>
                <p className={`truncate text-sm ${o.ok ? 'text-ink-500 dark:text-ink-400' : 'text-red-600'}`}>{o.ok ? o.note || d.detail : o.error}</p>
              </div>
              {o.link ? (
                <button type="button" className="btn-ghost shrink-0 gap-1 px-3.5 py-2 text-xs" onClick={() => openLink(o.link)}>
                  {o.link.label}
                  <ArrowUpRight className="size-3.5" />
                </button>
              ) : (
                o.ok && <Check className="size-5 text-brand-600" strokeWidth={2.6} />
              )}
            </motion.li>
          );
        })}
      </ul>
      {outcomes.some((o) => o.link?.alt) && (
        <p className="px-5 pb-2 text-xs text-ink-400">
          Calendar didn't open?{' '}
          <a className="font-semibold text-brand-700 underline" href={outcomes.find((o) => o.link?.alt).link.alt} target="_blank" rel="noreferrer">
            Add to Google Calendar
          </a>
        </p>
      )}
      <footer className="p-4 pt-2">
        <button type="button" className="btn-primary w-full" onClick={onDone}>
          Done
        </button>
      </footer>
    </motion.section>
  );
}
