import { useState } from 'react';
import { format } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { describe } from '../toolMeta.js';
import { localIso } from '../agent.js';

const TINTS = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  teal: 'bg-teal-100 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300',
  blue: 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  slate: 'bg-ink-100 text-ink-600 dark:bg-white/10 dark:text-ink-300',
};

const toLocalInput = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : format(d, "yyyy-MM-dd'T'HH:mm");
};
const fromLocalInput = (v) => (v ? localIso(new Date(v)) : undefined);

// Which fields each tool lets the user edit on the plan card.
const FIELDS = {
  create_reminder: [
    ['text', 'What', 'text'],
    ['datetime', 'When', 'datetime'],
  ],
  add_task: [
    ['title', 'Task', 'text'],
    ['due', 'Due', 'datetime'],
    ['priority', 'Priority', 'priority'],
  ],
  add_to_list: [
    ['list_name', 'List', 'text'],
    ['items', 'Items (comma separated)', 'items'],
  ],
  draft_email: [
    ['to', 'To', 'text'],
    ['subject', 'Subject', 'text'],
    ['body', 'Message', 'textarea'],
  ],
  add_calendar_event: [
    ['title', 'Title', 'text'],
    ['start', 'Starts', 'datetime'],
    ['end', 'Ends', 'datetime'],
    ['location', 'Where', 'text'],
  ],
  send_message: [
    ['to', 'To', 'text'],
    ['text', 'Message', 'textarea'],
  ],
  set_timer: [
    ['minutes', 'Minutes', 'number'],
    ['label', 'Label', 'text'],
  ],
  open_maps: [['query', 'Search', 'text']],
};

const inputCls =
  'w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400 dark:bg-white/5 dark:text-ink-50 dark:ring-white/10';

export default function ActionRow({ action, index, onRemove, onChange, status, editable = true }) {
  const [editing, setEditing] = useState(false);
  const d = describe(action);
  const fields = FIELDS[action.tool];

  const set = (key, kind, raw) => {
    let v = raw;
    if (kind === 'datetime') v = fromLocalInput(raw);
    if (kind === 'items') v = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (kind === 'number') v = Number(raw);
    const args = { ...action.args, [key]: v };
    if (v === undefined || v === '') delete args[key];
    onChange?.({ ...action, args });
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, height: 0, marginTop: 0 }}
      transition={{ delay: index * 0.09, type: 'spring', stiffness: 380, damping: 30 }}
      className="list-none"
    >
      <div className="flex items-start gap-3 rounded-2xl p-2.5">
        <div className={`grid size-10 shrink-0 place-items-center rounded-2xl text-lg ${TINTS[d.tint] || TINTS.slate}`}>{d.icon}</div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">{d.label}</span>
            {status === 'done' && <span className="chip bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">✓ done</span>}
            {status === 'failed' && <span className="chip bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300">failed</span>}
          </div>
          <p className="truncate leading-snug font-semibold text-ink-900 dark:text-ink-50">{d.title}</p>
          {d.detail && <p className="text-sm text-ink-500 dark:text-ink-400">{d.detail}</p>}
          {d.body && !editing && <p className="mt-1 line-clamp-2 text-sm text-ink-500 dark:text-ink-400">{d.body.replace(/\s*\n+\s*/g, ' ')}</p>}
        </div>
        {editable && (
          <div className="flex shrink-0 gap-1">
            {fields && (
              <button
                type="button"
                aria-label="Edit action"
                onClick={() => setEditing((e) => !e)}
                className={`grid size-8 place-items-center rounded-full text-sm transition ${editing ? 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200' : 'text-ink-400 hover:bg-ink-100 dark:hover:bg-white/10'}`}
              >
                ✎
              </button>
            )}
            <button
              type="button"
              aria-label="Remove action"
              onClick={onRemove}
              className="grid size-8 place-items-center rounded-full text-ink-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
            >
              ✕
            </button>
          </div>
        )}
      </div>
      <AnimatePresence initial={false}>
        {editing && fields && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="grid gap-2 px-2.5 pb-3 pl-15">
              {fields.map(([key, label, kind]) => (
                <label key={key} className="grid gap-1 text-xs font-medium text-ink-500">
                  {label}
                  {kind === 'textarea' ? (
                    <textarea rows={4} className={inputCls} value={action.args[key] || ''} onChange={(e) => set(key, kind, e.target.value)} />
                  ) : kind === 'items' ? (
                    <ItemsInput value={action.args[key] || []} onCommit={(raw) => set(key, kind, raw)} />
                  ) : kind === 'priority' ? (
                    <select className={inputCls} value={action.args[key] || 'medium'} onChange={(e) => set(key, kind, e.target.value)}>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  ) : (
                    <input
                      className={inputCls}
                      type={kind === 'datetime' ? 'datetime-local' : kind === 'number' ? 'number' : 'text'}
                      value={
                        kind === 'datetime'
                          ? action.args[key]
                            ? toLocalInput(action.args[key])
                            : ''
                          : (action.args[key] ?? '')
                      }
                      onChange={(e) => set(key, kind, e.target.value)}
                    />
                  )}
                </label>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function ItemsInput({ value, onCommit }) {
  const [raw, setRaw] = useState(value.join(', '));
  return <input className={inputCls} value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => onCommit(raw)} />;
}
