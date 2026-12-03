import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { Check as CheckIcon, X, Plus } from 'lucide-react';
import { BasketIcon as ShoppingBasket } from './Icons.jsx';
import { db } from '../db.js';
import { listIcon } from '../toolMeta.js';


function Check({ done, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={done ? 'Mark not done' : 'Mark done'}
      className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs text-white transition ${
        done ? 'border-brand-500 bg-brand-500' : 'border-ink-300 dark:border-ink-600'
      }`}
    >
      {done && <CheckIcon className="size-3.5" strokeWidth={3.5} />}
    </button>
  );
}
export { Check };

function ListCard({ name, items }) {
  const [draft, setDraft] = useState('');
  const open = items.filter((i) => !i.done);
  const add = async (e) => {
    e.preventDefault();
    const v = draft.trim();
    if (!v) return;
    await db.lists.add({ listName: name, item: v, done: 0, createdAt: Date.now() });
    setDraft('');
  };
  return (
    <motion.section layout className="card p-4">
      <header className="mb-2 flex items-center gap-2">
        {(() => {
          const I = listIcon(name);
          return (
            <span className="grid size-10 place-items-center rounded-2xl bg-brand-100 text-brand-700">
              <I className="size-5" />
            </span>
          );
        })()}
        <h3 className="flex-1 text-lg font-bold capitalize">{name}</h3>
        <span className="text-xs font-medium text-ink-400">{open.length} left</span>
        {items.some((i) => i.done) && (
          <button type="button" className="text-xs font-semibold text-brand-600 dark:text-brand-400" onClick={() => db.lists.bulkDelete(items.filter((i) => i.done).map((i) => i.id))}>
            Clear done
          </button>
        )}
      </header>
      <ul>
        <AnimatePresence initial={false}>
          {items.map((it) => (
            <motion.li
              key={it.id}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="group flex items-center gap-3 py-1.5"
            >
              <Check done={!!it.done} onClick={() => db.lists.update(it.id, { done: it.done ? 0 : 1 })} />
              <span className={`flex-1 capitalize ${it.done ? 'text-ink-400 line-through' : ''}`}>{it.item}</span>
              <button type="button" aria-label="Delete item" className="px-1 text-ink-300 hover:text-red-500" onClick={() => db.lists.delete(it.id)}>
                <X className="size-4" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <form onSubmit={add} className="mt-2 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add item"
          className="flex-1 rounded-full bg-white/70 px-4 py-2 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400 dark:bg-white/5 dark:ring-white/10"
        />
        <button className="icon-btn !size-10 !rounded-full" aria-label="Add item" disabled={!draft.trim()}>
          <Plus className="size-5" />
        </button>
      </form>
    </motion.section>
  );
}

function NewList() {
  const [name, setName] = useState('');
  const [first, setFirst] = useState('');
  const add = async (e) => {
    e.preventDefault();
    const n = name.trim().toLowerCase();
    if (!n || !first.trim()) return;
    await db.lists.add({ listName: n, item: first.trim(), done: 0, createdAt: Date.now() });
    setName('');
    setFirst('');
  };
  const cls = 'min-w-[9rem] flex-1 rounded-full bg-white/70 px-4 py-2 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400 dark:bg-white/5 dark:ring-white/10';
  return (
    <form onSubmit={add} className="card flex flex-wrap items-center gap-2 p-3 lg:col-span-2">
      <input className={cls} value={name} onChange={(e) => setName(e.target.value)} placeholder="New list name" aria-label="New list name" />
      <input className={cls} value={first} onChange={(e) => setFirst(e.target.value)} placeholder="First item" aria-label="First item" />
      <button className="btn-primary px-4 py-2" disabled={!name.trim() || !first.trim()}>
        <Plus className="size-4" /> Create
      </button>
    </form>
  );
}

export default function ListsView() {
  const rows = useLiveQuery(() => db.lists.orderBy('createdAt').toArray());
  if (!rows) return null;
  const lists = {};
  for (const r of rows) (lists[r.listName] ||= []).push(r);
  const names = Object.keys(lists).sort((a, b) => (a === 'groceries' ? -1 : b === 'groceries' ? 1 : a.localeCompare(b)));
  return (
    <div className="grid grid-cols-1 items-start gap-3 pb-4 lg:grid-cols-2">
      {!names.length && (
        <div className="grid justify-items-center gap-2 pt-20 text-center text-ink-400">
          <span className="grid size-16 place-items-center rounded-3xl bg-white/80 text-brand-600 shadow-sm">
            <ShoppingBasket className="size-7" />
          </span>
          <p className="font-semibold text-ink-700">No lists yet</p>
          <p className="text-sm">Try “add milk and eggs to groceries”.</p>
        </div>
      )}
      <NewList />
      {names.map((n) => (
        <ListCard key={n} name={n} items={lists[n]} />
      ))}
    </div>
  );
}
