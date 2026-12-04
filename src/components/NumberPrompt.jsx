import { useState } from 'react';
import { UserPlus, Contact } from 'lucide-react';
import { canPickContact, pickContact, saveContact } from '../contacts.js';

/** Shown when a message or call has no saved number. A web app cannot browse your contacts silently. */
export default function NumberPrompt({ name, onSaved }) {
  const [num, setNum] = useState('');
  const [err, setErr] = useState('');
  const save = async (phone, who = name) => {
    try {
      await saveContact(who, phone);
      await saveContact(name, phone);
      onSaved();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <div className="mt-2 grid gap-2 rounded-2xl bg-brand-50/80 p-3 dark:bg-white/5">
      <p className="text-xs font-semibold text-ink-600 dark:text-ink-200">Save {name}'s number once, so this opens their chat directly</p>
      <div className="flex flex-wrap gap-2">
        {canPickContact() && (
          <button
            type="button"
            className="btn-ghost gap-1 px-3 py-2 text-xs"
            onClick={async () => {
              try {
                const c = await pickContact();
                if (c) await save(c.phone, c.name || name);
              } catch {
                setErr('Could not open the contact picker.');
              }
            }}
          >
            <Contact className="size-4" /> Pick from contacts
          </button>
        )}
        <form
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save(num);
          }}
        >
          <input value={num} onChange={(e) => setNum(e.target.value)} inputMode="tel" placeholder="Phone number" aria-label={`Phone number for ${name}`} className="min-w-0 flex-1 rounded-full bg-white/80 px-3 py-2 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400 dark:bg-white/5 dark:ring-white/10" />
          <button className="btn-primary gap-1 px-3 py-2 text-xs" disabled={!num.trim()}>
            <UserPlus className="size-4" /> Save
          </button>
        </form>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}
