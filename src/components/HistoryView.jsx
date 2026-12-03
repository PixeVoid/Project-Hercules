import { memo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatDistanceToNow } from 'date-fns';
import { Trash2, ChevronRight } from 'lucide-react';
import { ChatIcon as MessagesSquare, ComposeIcon as SquarePen } from './Icons.jsx';
import { db } from '../db.js';

function HistoryView({ currentId, onOpen, onNew }) {
  const chats = useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().toArray());
  const [confirm, setConfirm] = useState(null);
  if (!chats) return null;

  const remove = async (id) => {
    await db.chats.delete(id);
    setConfirm(null);
    if (id === currentId) onNew();
  };

  if (!chats.length)
    return (
      <div className="grid justify-items-center gap-2 pt-20 text-center text-ink-400">
        <span className="glass grid size-16 place-items-center rounded-3xl text-brand-600">
          <MessagesSquare className="size-7" />
        </span>
        <p className="font-semibold text-ink-700 dark:text-ink-200">No chats yet</p>
        <p className="text-sm">Every conversation is saved here so you can reopen it.</p>
        <button type="button" className="btn-primary mt-2" onClick={onNew}>
          <SquarePen className="size-4" /> Start a chat
        </button>
      </div>
    );

  return (
    <div className="mx-auto grid w-full grid-cols-1 gap-2.5 pb-4 lg:max-w-2xl">
      {chats.map((c) => {
        const n = c.messages.filter((m) => m.role === 'user').length;
        const acts = c.messages.reduce((t, m) => t + (m.role === 'result' ? m.outcomes.filter((o) => o.ok).length : 0), 0);
        const last = [...c.messages].reverse().find((m) => m.role === 'assistant' && m.text)?.text;
        return (
          <section key={c.id} className={`card flex items-center gap-2 p-2 pl-4 ${c.id === currentId ? 'ring-2 ring-brand-400' : ''}`}>
            <button type="button" className="min-w-0 flex-1 py-2 text-left" onClick={() => onOpen(c.id)}>
              <p className="truncate text-[15px] font-semibold">{c.title}</p>
              <p className="truncate text-sm text-ink-500 dark:text-ink-400">{last || 'No reply yet'}</p>
              <p className="mt-1 text-xs text-ink-400">
                {formatDistanceToNow(c.updatedAt, { addSuffix: true })} · {n} message{n === 1 ? '' : 's'}
                {acts ? ` · ${acts} action${acts === 1 ? '' : 's'} run` : ''}
              </p>
            </button>
            {confirm === c.id ? (
              <button type="button" className="rounded-full bg-red-600 px-3.5 py-2 text-xs font-bold text-white" onClick={() => remove(c.id)}>
                Delete
              </button>
            ) : (
              <>
                <button type="button" aria-label="Delete chat" className="grid size-9 place-items-center rounded-full text-ink-400 hover:bg-black/5 hover:text-red-500" onClick={() => setConfirm(c.id)}>
                  <Trash2 className="size-4" />
                </button>
                <button type="button" aria-label="Open chat" className="grid size-9 place-items-center rounded-full text-ink-400" onClick={() => onOpen(c.id)}>
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default memo(HistoryView);
