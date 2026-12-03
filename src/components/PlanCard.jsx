import { AnimatePresence, motion } from 'framer-motion';
import { WifiOff, Cpu } from 'lucide-react';
import ActionRow from './ActionRow.jsx';

/** Human-in-the-loop: the agent's proposed actions, editable, run only on Approve. */
export default function PlanCard({ transcript, reply, actions, onChange, onApprove, onCancel, busy, fallback }) {
  const update = (i, a) => onChange(actions.map((x, j) => (j === i ? a : x)));
  const remove = (i) => onChange(actions.filter((_, j) => j !== i));
  return (
    <motion.section
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      className="card overflow-hidden"
    >
      <header className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <p className="text-lg font-bold tracking-tight">
            {actions.length} action{actions.length === 1 ? '' : 's'} to approve
          </p>
          {reply && <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{reply}</p>}
        </div>
        {fallback && (
          <span className="chip shrink-0 bg-ink-100 text-ink-500 dark:bg-white/10 dark:text-ink-300" title="Planned on-device without the LLM">
            {fallback === 'offline' ? <WifiOff className="size-3" /> : <Cpu className="size-3" />}
            {fallback === 'offline' ? 'offline' : 'on-device'}
          </span>
        )}
      </header>
      <ul className="mt-2 px-2">
        <AnimatePresence initial={true}>
          {actions.map((a, i) => (
            <ActionRow key={a._key} index={i} action={a} onChange={(x) => update(i, x)} onRemove={() => remove(i)} />
          ))}
        </AnimatePresence>
      </ul>
      <footer className="flex gap-2 p-4 pt-2">
        <button type="button" className="btn-ghost flex-1" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn-primary flex-[2]" onClick={onApprove} disabled={busy || !actions.length}>
          {busy ? 'Running…' : actions.length > 1 ? `Approve all ${actions.length}` : 'Approve'}
        </button>
      </footer>
    </motion.section>
  );
}
