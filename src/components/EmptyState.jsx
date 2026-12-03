import { motion } from 'framer-motion';
import { HomeIcon as Home, WaterIcon as Droplets, CupIcon as Coffee, SuitcaseIcon as Luggage } from './Icons.jsx';

export const EXAMPLES = [
  { icon: Home, text: "Remind me to pay rent Friday at 10am, email my landlord that it's coming, and add milk and eggs to groceries" },
  { icon: Droplets, text: 'Remind me in 1 minute to drink water' },
  { icon: Coffee, text: 'Meeting with Riya tomorrow 4pm at Starbucks' },
  { icon: Luggage, text: 'Pack charger, passport and headphones for the trip' },
];

export default function EmptyState({ onPick }) {
  return (
    <div>
      <p className="mt-5 mb-2.5 px-1 text-sm font-semibold text-ink-500">Try saying</p>
      <ul className="grid grid-cols-1 gap-2.5">
        {EXAMPLES.map((ex, i) => (
          <motion.li key={ex.text} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.05 }}>
            <button type="button" onClick={() => onPick(ex.text)} className="card flex w-full items-start gap-3 p-3.5 text-left text-sm leading-snug transition active:scale-[.98]">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700">
                <ex.icon className="size-[18px]" />
              </span>
              <span className="pt-1 text-ink-700 dark:text-ink-200">{ex.text}</span>
            </button>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
