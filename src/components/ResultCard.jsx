import { motion } from 'framer-motion';
import { describe } from '../toolMeta.js';
import { openLink } from '../executor.js';

export default function ResultCard({ transcript, actions, outcomes, onDone }) {
  const ok = outcomes.filter((o) => o.ok).length;
  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
      <header className="flex items-center gap-3 px-4 pt-4">
        <motion.div
          initial={{ scale: 0, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
          className="grid size-10 place-items-center rounded-full bg-emerald-500 text-lg text-white shadow-lg shadow-emerald-500/30"
        >
          ✓
        </motion.div>
        <div>
          <p className="font-semibold">
            {ok === outcomes.length ? 'All done' : `${ok} of ${outcomes.length} done`}
          </p>
          <p className="line-clamp-1 text-sm text-ink-500 dark:text-ink-400">“{transcript}”</p>
        </div>
      </header>
      <ul className="mt-2 grid gap-1 px-3 pb-2">
        {outcomes.map((o, i) => {
          const d = describe(actions[i]);
          return (
            <motion.li
              key={i}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 + i * 0.12 }}
              className="flex items-center gap-3 rounded-2xl px-1 py-1.5"
            >
              <span className="text-lg">{d.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{d.title}</p>
                <p className={`text-xs ${o.ok ? 'text-ink-500 dark:text-ink-400' : 'text-red-600'}`}>{o.ok ? o.note || d.detail : o.error}</p>
              </div>
              {o.link ? (
                <button type="button" className="btn-ghost shrink-0 px-3 py-1.5 text-xs" onClick={() => openLink(o.link)}>
                  {o.link.label}
                </button>
              ) : (
                <span className={o.ok ? 'text-emerald-600' : 'text-red-600'}>{o.ok ? '✓' : '!'}</span>
              )}
            </motion.li>
          );
        })}
      </ul>
      {outcomes.some((o) => o.link?.alt) && (
        <p className="px-4 pb-2 text-xs text-ink-400">
          Calendar didn't open?{' '}
          <a className="font-medium text-brand-600 underline" href={outcomes.find((o) => o.link?.alt).link.alt} target="_blank" rel="noreferrer">
            Add to Google Calendar
          </a>
        </p>
      )}
      <footer className="border-t border-ink-100 p-3 dark:border-white/5">
        <button type="button" className="btn-ghost w-full" onClick={onDone}>
          Done
        </button>
      </footer>
    </motion.section>
  );
}
