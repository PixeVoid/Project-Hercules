import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, AlertCircle } from 'lucide-react';
import { describe, TINT } from '../toolMeta.js';
import { relink } from '../executor.js';
import { db } from '../db.js';
import OpenLink from './OpenLink.jsx';
import NumberPrompt from './NumberPrompt.jsx';

/** Honest results: "ready" means prepared, not sent. Only an Open tap launches the other app. */
export default function ResultCard({ actions, outcomes, onDone }) {
  const [items, setItems] = useState(outcomes);
  const patch = (i, p) => setItems((cur) => cur.map((o, j) => (j === i ? { ...o, ...p } : o)));
  const ready = items.filter((o) => o.ok && o.ready && !(o.launched && o.opened)).length; // still needs a tap
  const done = items.filter((o) => o.ok && !o.ready).length;
  const failed = items.filter((o) => !o.ok).length;
  const launched = items.find((o) => o.launched);
  const nameOf = (o) => String(o.link?.label || '').replace(/^(?:Open|Start|Call)\s+/i, '') || 'the app';
  let title;
  let sub;
  if (failed === items.length) {
    title = "Couldn't do that";
    sub = items[0]?.error || 'Something went wrong.';
  } else if (launched?.opened) {
    title = `Opened ${nameOf(launched)}`;
    sub = ready ? 'Opened the first one. Tap the buttons below for the rest.' : 'Come back to Talk-to-Do any time.';
  } else if (launched) {
    title = "Tap Open if it didn't launch";
    sub = 'Your browser may have blocked the automatic launch.';
  } else if (ready) {
    title = ready === 1 ? 'Tap Open to continue' : `${ready} to open`;
    sub = 'Nothing is sent or started until you tap Open.';
  } else {
    title = done > 1 ? `${done} done` : 'Done';
    sub = 'Saved on this phone';
  }
  const opened = launched?.opened;

  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
      <header className="flex items-center gap-3 px-5 pt-5">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
          className={`grid size-11 place-items-center rounded-full text-white ${failed === items.length ? 'bg-red-500' : launched && !opened ? 'bg-ink-800' : 'bg-brand-400 shadow-[0_8px_18px_-6px_rgba(236,122,60,.7)]'}`}
        >
          {failed === items.length ? <AlertCircle className="size-6" /> : <Check className="size-6" strokeWidth={3} />}
        </motion.div>
        <div>
          <p className="text-lg font-bold tracking-tight">{title}</p>
          <p className="text-sm text-ink-500 dark:text-ink-400">{sub}</p>
        </div>
      </header>
      <ul className="mt-2 grid gap-0.5 px-2 pb-2">
        {items.map((o, i) => {
          const d = describe(actions[i]);
          return (
            <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }} className="rounded-2xl p-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className={`grid size-11 shrink-0 place-items-center rounded-2xl ${TINT[d.tint] || TINT.sand}`}>{o.ok ? <d.icon className="size-5" /> : <AlertCircle className="size-5 text-red-600" />}</div>
                <div className="min-w-0 flex-1 basis-32">
                  <p className="truncate text-[15px] font-semibold">{d.title}</p>
                  <p className={`text-sm ${o.ok ? 'text-ink-500 dark:text-ink-400' : 'text-red-600'}`}>{o.ok ? o.note || d.detail : o.error}</p>
                </div>
                {o.link && o.ok && <OpenLink link={o.link} timelineId={o.timelineId} primary={!!o.ready && !(o.launched && o.opened)} small={!o.ready || !!(o.launched && o.opened)} />}
                {o.ok && !o.ready && !o.link && <Check className="size-5 text-brand-600" strokeWidth={2.6} />}
              </div>
              {o.ok && o.needNumber && (
                <NumberPrompt
                  name={o.needNumber.name}
                  onSaved={async () => {
                    const r = await relink(actions[i]);
                    if (r) {
                      patch(i, r);
                      if (o.timelineId) db.timeline.update(o.timelineId, { link: r.link, needNumber: null, note: r.note });
                    }
                  }}
                />
              )}
            </motion.li>
          );
        })}
      </ul>
      {items.some((o) => o.link?.alt) && (
        <p className="px-5 pb-2 text-xs text-ink-400">
          Calendar didn't open?{' '}
          <a className="font-semibold text-brand-700 underline" href={items.find((o) => o.link?.alt).link.alt} target="_blank" rel="noreferrer">
            Add to Google Calendar
          </a>
        </p>
      )}
      <footer className="p-4 pt-2">
        <button type="button" className="btn-ghost w-full" onClick={onDone}>
          Close
        </button>
      </footer>
    </motion.section>
  );
}
