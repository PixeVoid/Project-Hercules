import { useRef, useState } from 'react';
import { useLiquidGlass } from '../liquidGlass.js';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { resetAll } from '../db.js';
import { seedDemo } from '../demo.js';
import { ensureNotificationPermission } from '../hooks/useReminders.js';

const row = 'flex items-center justify-between gap-3 py-3';
const input =
  'rounded-xl bg-white/70 px-3 py-2 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400 dark:bg-white/5 dark:ring-white/10';

function Toggle({ on, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-brand-500' : 'bg-ink-200 dark:bg-white/15'}`}
    >
      <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

export default function SettingsSheet({ settings, setSettings, onClose, notify }) {
  const sheetRef = useRef(null);
  useLiquidGlass(sheetRef, { radius: 32, bezel: 46, scale: 110 });
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const [confirmReset, setConfirmReset] = useState(false);
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  return (
    <motion.div className="fixed inset-0 z-40 flex items-end justify-center md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
        ref={sheetRef}
        className="safe-bottom glass relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[2rem] px-5 pt-3 md:rounded-[2rem]"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-ink-200 dark:bg-white/15" />
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Settings</h2>
          <button type="button" aria-label="Close settings" onClick={onClose} className="icon-btn !size-10">
            <X className="size-5" />
          </button>
        </div>
        <div className="divide-y divide-ink-200/60 dark:divide-white/5">
          <label className={row}>
            <span className="text-sm font-medium">Your name (signs emails)</span>
            <input className={`${input} w-36`} value={settings.name} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label className={row}>
            <span className="text-sm font-medium">Voice language</span>
            <select className={input} value={settings.lang} onChange={(e) => set('lang', e.target.value)}>
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="hi-IN">Hindi / Hinglish</option>
            </select>
          </label>
          <div className={row}>
            <span className="text-sm font-medium">Dark mode</span>
            <Toggle label="Dark mode" on={settings.theme === 'dark'} onChange={(v) => set('theme', v ? 'dark' : 'light')} />
          </div>
          <div className={row}>
            <div>
              <p className="text-sm font-medium">Auto-send after speaking</p>
              <p className="text-xs text-ink-400">Gives you a moment to edit, then sends.</p>
            </div>
            <Toggle label="Auto-send" on={settings.autoSend} onChange={(v) => set('autoSend', v)} />
          </div>
          <div className={row}>
            <div>
              <p className="text-sm font-medium">Offline planner (mock mode)</p>
              <p className="text-xs text-ink-400">Plan on-device without the LLM. Used automatically if the network fails.</p>
            </div>
            <Toggle label="Mock mode" on={settings.mock} onChange={(v) => set('mock', v)} />
          </div>
          <div className={row}>
            <div>
              <p className="text-sm font-medium">Notifications</p>
              <p className="text-xs text-ink-400">{perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked in browser settings' : perm === 'unsupported' ? 'Not supported here' : 'Not asked yet'}</p>
            </div>
            {perm !== 'granted' && perm !== 'unsupported' && (
              <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={async () => setPerm(await ensureNotificationPermission())}>
                Allow
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 py-4">
            <button
              type="button"
              className="btn-ghost"
              onClick={async () => {
                await seedDemo();
                notify('Sample data loaded');
                onClose();
              }}
            >
              Load sample data
            </button>
            <button
              type="button"
              className={`btn ${confirmReset ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 dark:bg-red-500/10'}`}
              onClick={async () => {
                if (!confirmReset) return setConfirmReset(true);
                await resetAll();
                notify('All data cleared');
                onClose();
              }}
            >
              {confirmReset ? 'Tap again to clear' : 'Reset all data'}
            </button>
          </div>
        </div>
        <p className="pb-3 text-center text-xs text-ink-400">Talk-to-Do · your data stays on this phone</p>
      </motion.div>
    </motion.div>
  );
}
