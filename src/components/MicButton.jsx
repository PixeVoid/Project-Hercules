import { motion } from 'framer-motion';

const MicIcon = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);
const StopIcon = (p) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}>
    <rect x="7" y="7" width="10" height="10" rx="2.5" />
  </svg>
);

/** states: idle | listening | thinking */
export default function MicButton({ state, onClick, disabled }) {
  const listening = state === 'listening';
  const thinking = state === 'thinking';
  return (
    <div className="relative grid place-items-center">
      {listening && (
        <>
          <motion.span
            className="absolute size-20 rounded-full bg-brand-500/30"
            animate={{ scale: [1, 1.6], opacity: [0.6, 0] }}
            transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut' }}
          />
          <motion.span
            className="absolute size-20 rounded-full bg-brand-500/20"
            animate={{ scale: [1, 1.9], opacity: [0.5, 0] }}
            transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut', delay: 0.4 }}
          />
        </>
      )}
      <motion.button
        type="button"
        aria-label={listening ? 'Stop listening' : 'Speak a command'}
        onClick={onClick}
        disabled={disabled || thinking}
        whileTap={{ scale: 0.92 }}
        className={`relative grid size-16 place-items-center rounded-full text-white shadow-xl transition-colors disabled:opacity-60 ${
          listening ? 'bg-brand-600 shadow-brand-600/40' : 'bg-gradient-to-br from-brand-400 to-brand-600 shadow-brand-500/35'
        }`}
      >
        {thinking ? (
          <motion.span
            className="size-6 rounded-full border-[3px] border-white/40 border-t-white"
            animate={{ rotate: 360 }}
            transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
          />
        ) : listening ? (
          <StopIcon className="size-6" />
        ) : (
          <MicIcon className="size-7" />
        )}
      </motion.button>
    </div>
  );
}
