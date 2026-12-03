import { motion } from 'framer-motion';

export const EXAMPLES = [
  { icon: '🏠', text: 'Remind me to pay rent Friday at 10am, email my landlord that it’s coming, and add milk and eggs to groceries' },
  { icon: '💧', text: 'Remind me in 1 minute to drink water' },
  { icon: '☕', text: 'Meeting with Riya tomorrow 4pm at Starbucks' },
  { icon: '🧳', text: 'Pack charger, passport and headphones for the trip' },
];

export default function EmptyState({ onPick, name }) {
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="pt-4">
      <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-[28px] leading-tight font-bold tracking-tight">
        {greet}{name && name !== 'Me' ? `, ${name}` : ''}.
        <br />
        <span className="bg-gradient-to-r from-brand-500 to-brand-700 bg-clip-text text-transparent">What needs doing?</span>
      </motion.h1>
      <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">Say it in one breath. I’ll split it into actions and show you the plan before anything runs.</p>
      <p className="mt-6 mb-2 text-[11px] font-bold tracking-widest text-ink-400 uppercase">Try</p>
      <ul className="grid gap-2">
        {EXAMPLES.map((ex, i) => (
          <motion.li key={ex.text} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }}>
            <button
              type="button"
              onClick={() => onPick(ex.text.replace('’', "'"))}
              className="card flex w-full items-start gap-3 p-3.5 text-left text-sm leading-snug transition active:scale-[.98]"
            >
              <span className="text-lg">{ex.icon}</span>
              <span className="text-ink-700 dark:text-ink-200">{ex.text}</span>
            </button>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
