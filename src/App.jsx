import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { askAgent } from './agent.js';
import { runPlan, openLink } from './executor.js';
import { useSpeech } from './hooks/useSpeech.js';
import { useReminders, ensureNotificationPermission } from './hooks/useReminders.js';
import MicButton from './components/MicButton.jsx';
import PlanCard from './components/PlanCard.jsx';
import ResultCard from './components/ResultCard.jsx';
import EmptyState from './components/EmptyState.jsx';
import Timeline from './components/Timeline.jsx';
import ListsView from './components/ListsView.jsx';
import TodayView, { speak } from './components/TodayView.jsx';
import SettingsSheet from './components/SettingsSheet.jsx';

const TABS = [
  { id: 'home', label: 'Home', icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { id: 'lists', label: 'Lists', icon: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01' },
  { id: 'today', label: 'Today', icon: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M9 2v4M15 2v4' },
  { id: 'timeline', label: 'Timeline', icon: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z' },
];

const LINK_TOOLS = new Set(['draft_email', 'send_message', 'open_maps', 'add_calendar_event']);
let keySeq = 0;
const withKeys = (actions) => actions.map((a) => ({ ...a, _key: ++keySeq }));
const stripKeys = (actions) => actions.map(({ _key, ...a }) => a);

function loadSettings() {
  return {
    name: localStorage.getItem('ttd-name') || '',
    lang: localStorage.getItem('ttd-lang') || 'en-IN',
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    mock: localStorage.getItem('ttd-mock') === '1',
    autoSend: localStorage.getItem('ttd-autosend') !== '0',
  };
}

export default function App() {
  const params = new URLSearchParams(location.search);
  const [tab, setTab] = useState(params.get('tab') || 'home');
  const [settings, setSettings] = useState(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [toasts, setToasts] = useState([]);

  // Home conversation state
  const [input, setInput] = useState('');
  const [phase, setPhase] = useState('idle'); // idle | thinking | plan | running | result
  const [turn, setTurn] = useState(null); // { transcript, reply, actions, fallback }
  const [result, setResult] = useState(null); // { transcript, actions, outcomes }
  const [clarify, setClarify] = useState(null); // { original, question }
  const [pendingSend, setPendingSend] = useState(null); // auto-send countdown
  const inputRef = useRef(null);

  const { alerts, dismiss } = useReminders();

  const notify = useCallback((msg) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  // Persist settings
  useEffect(() => {
    localStorage.setItem('ttd-name', settings.name);
    localStorage.setItem('ttd-lang', settings.lang);
    localStorage.setItem('ttd-theme', settings.theme);
    localStorage.setItem('ttd-mock', settings.mock ? '1' : '0');
    localStorage.setItem('ttd-autosend', settings.autoSend ? '1' : '0');
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', settings.theme === 'dark' ? '#0f0d0c' : '#ff6a4d');
  }, [settings]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    addEventListener('online', on);
    addEventListener('offline', off);
    const onMsg = (e) => e.data?.type === 'notification-click' && setTab('today');
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => {
      removeEventListener('online', on);
      removeEventListener('offline', off);
      navigator.serviceWorker?.removeEventListener('message', onMsg);
    };
  }, []);

  const submit = useCallback(
    async (raw) => {
      const text = (raw ?? input).trim();
      if (!text || phase === 'thinking') return;
      setPendingSend(null);
      setTab('home');
      setInput('');
      setResult(null);
      const shown = text;
      const sent = clarify ? `${clarify.original}\n(You asked: "${clarify.question}" My answer: ${text})` : text;
      setClarify(null);
      setPhase('thinking');
      setTurn({ transcript: shown, reply: '', actions: [] });
      const out = await askAgent(sent);
      const ask = out.actions.find((a) => a.tool === 'ask_user');
      if (ask) {
        setClarify({ original: sent, question: ask.args.question });
        setTurn({ transcript: shown, reply: ask.args.question, actions: [], fallback: out.fallbackReason });
        setPhase('idle');
        speak(ask.args.question);
        setTimeout(() => inputRef.current?.focus(), 50);
        return;
      }
      const brief = out.actions.find((a) => a.tool === 'summarize_day');
      const actions = out.actions.filter((a) => a.tool !== 'summarize_day');
      setTurn({ transcript: shown, reply: brief?.args.summary || out.reply, actions: withKeys(actions), fallback: out.fallbackReason || (out.mock ? 'mock' : null) });
      setPhase(actions.length ? 'plan' : 'idle');
      if (brief) speak(brief.args.summary);
    },
    [input, phase, clarify],
  );

  const speech = useSpeech({
    lang: settings.lang,
    onFinal: (text) => {
      setInput(text);
      if (settings.autoSend) setPendingSend({ text, at: Date.now() });
    },
  });

  // Auto-send with a short "edit?" window
  useEffect(() => {
    if (!pendingSend) return;
    const t = setTimeout(() => submit(pendingSend.text), 1400);
    return () => clearTimeout(t);
  }, [pendingSend, submit]);

  useEffect(() => {
    if (speech.status === 'listening') setInput(speech.transcript);
  }, [speech.transcript, speech.status]);

  useEffect(() => {
    if (speech.error) notify(speech.error);
  }, [speech.error, notify]);

  // Home-screen shortcut: /?listen=1
  useEffect(() => {
    if (params.get('listen') && speech.supported) setTimeout(() => speech.start(), 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const approve = async () => {
    const actions = stripKeys(turn.actions);
    const needsNotif = actions.some((a) => a.tool === 'create_reminder' || a.tool === 'set_timer');
    const askingPerm = needsNotif && 'Notification' in window && Notification.permission === 'default';
    if (needsNotif) ensureNotificationPermission();
    setPhase('running');
    const { outcomes } = await runPlan(turn.transcript, actions);
    navigator.vibrate?.(30);
    setResult({ transcript: turn.transcript, actions, outcomes });
    setPhase('result');
    // Open the first draft (mail / message / maps / calendar) right away, like the demo promises.
    // Skipped while the notification prompt is up so it isn't dismissed.
    const first = outcomes.find((o, i) => o.ok && o.link && LINK_TOOLS.has(actions[i].tool));
    if (first && !askingPerm) setTimeout(() => openLink(first.link), 350);
  };

  const cancel = () => {
    setPhase('idle');
    setTurn(null);
  };

  const micState = phase === 'thinking' ? 'thinking' : speech.status === 'listening' ? 'listening' : 'idle';
  const showEmpty = tab === 'home' && !turn && !result;

  return (
    <div className="mx-auto flex h-full max-w-md flex-col">
      {/* Header */}
      <header className="safe-top sticky top-0 z-20 flex items-center gap-2 bg-ink-50/85 px-5 pb-2 backdrop-blur-lg dark:bg-ink-950/85">
        <img src="/favicon.svg" alt="" className="size-8 rounded-[10px]" />
        <span className="text-lg font-bold tracking-tight">Talk-to-Do</span>
        {settings.mock && <span className="chip bg-ink-200 text-ink-600 dark:bg-white/10 dark:text-ink-300">mock</span>}
        <span className="flex-1" />
        <button type="button" aria-label="Settings" onClick={() => setShowSettings(true)} className="grid size-9 place-items-center rounded-full text-ink-500 hover:bg-ink-100 dark:hover:bg-white/10">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
      </header>

      <AnimatePresence>
        {!online && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <p className="mx-5 mb-2 rounded-2xl bg-amber-100 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">
              You’re offline. Can’t reach the AI agent, so I’ll plan on-device. Lists, tasks and reminders still work.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main */}
      <main className="no-scrollbar flex-1 overflow-y-auto px-5 pb-4">
        {tab === 'home' && (
          <div className="grid gap-4">
            {showEmpty && <EmptyState name={settings.name} onPick={(t) => submit(t)} />}
            {turn && (
              <div className="grid gap-3 pt-3">
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="ml-10 justify-self-end rounded-3xl rounded-br-lg bg-ink-900 px-4 py-2.5 text-[15px] text-white dark:bg-white dark:text-ink-900">
                  {turn.transcript}
                </motion.div>
                {phase === 'thinking' && (
                  <div className="card relative overflow-hidden p-4">
                    <p className="text-sm font-medium text-ink-500">Thinking…</p>
                    <div className="mt-3 grid gap-2">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="flex items-center gap-3">
                          <div className="size-10 rounded-2xl bg-ink-100 dark:bg-white/5" />
                          <div className="grid flex-1 gap-1.5">
                            <div className="h-3 w-2/3 rounded bg-ink-100 dark:bg-white/5" />
                            <div className="h-2.5 w-1/3 rounded bg-ink-100 dark:bg-white/5" />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="shimmer absolute inset-0" />
                  </div>
                )}
                {phase !== 'thinking' && turn.reply && !(phase === 'plan' || phase === 'running') && !result && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`mr-10 justify-self-start rounded-3xl rounded-bl-lg px-4 py-2.5 text-[15px] ${clarify ? 'bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200' : 'card'}`}
                  >
                    {clarify && <span className="mr-1">❓</span>}
                    {turn.reply}
                  </motion.div>
                )}
                <AnimatePresence mode="wait">
                  {(phase === 'plan' || phase === 'running') && (
                    <PlanCard
                      key="plan"
                      transcript={turn.transcript}
                      reply={turn.reply}
                      actions={turn.actions}
                      fallback={turn.fallback}
                      busy={phase === 'running'}
                      onChange={(actions) => setTurn((t) => ({ ...t, actions }))}
                      onApprove={approve}
                      onCancel={cancel}
                    />
                  )}
                  {phase === 'result' && result && (
                    <ResultCard
                      key="result"
                      {...result}
                      onDone={() => {
                        setResult(null);
                        setTurn(null);
                        setPhase('idle');
                      }}
                    />
                  )}
                </AnimatePresence>
                {phase === 'idle' && !clarify && (
                  <button type="button" className="justify-self-center text-xs font-semibold text-ink-400" onClick={cancel}>
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {tab === 'lists' && <ListsView />}
        {tab === 'today' && <TodayView />}
        {tab === 'timeline' && <Timeline />}
      </main>

      {/* Composer */}
      <div className="px-4 pb-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="card flex items-end gap-2 p-2 pl-4"
        >
          <div className="flex-1 py-2">
            {pendingSend ? (
              <button type="button" className="w-full text-left" onClick={() => setPendingSend(null)}>
                <span className="text-[15px]">{input}</span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-100 dark:bg-white/10">
                  <motion.span className="block h-full bg-brand-500" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 1.4, ease: 'linear' }} />
                </span>
                <span className="text-[11px] text-ink-400">Sending… tap to edit</span>
              </button>
            ) : (
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                placeholder={speech.status === 'listening' ? 'Listening…' : clarify ? 'Type your answer…' : 'Type or tap the mic…'}
                className="max-h-28 w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-ink-400"
                style={{ fieldSizing: 'content' }}
              />
            )}
          </div>
          {input.trim() && speech.status !== 'listening' && !pendingSend && (
            <button type="submit" aria-label="Send" className="mb-1 grid size-11 place-items-center rounded-full bg-ink-900 text-white dark:bg-white dark:text-ink-900" disabled={phase === 'thinking'}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          )}
          {speech.supported && (
            <MicButton
              state={micState}
              onClick={() => {
                setPendingSend(null);
                speech.status === 'listening' ? speech.stop() : speech.start();
              }}
            />
          )}
        </form>
      </div>

      {/* Bottom nav */}
      <nav className="safe-bottom grid grid-cols-4 border-t border-ink-200/60 bg-ink-50/90 backdrop-blur-lg dark:border-white/5 dark:bg-ink-950/90">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`relative flex flex-col items-center gap-0.5 pt-2 pb-1 text-[11px] font-semibold transition ${tab === t.id ? 'text-brand-600 dark:text-brand-400' : 'text-ink-400'}`}
          >
            {tab === t.id && <motion.span layoutId="navdot" className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-500" />}
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={t.icon} />
            </svg>
            {t.label}
          </button>
        ))}
      </nav>

      {/* Alerts (fired reminders / timers) and toasts */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto grid max-w-md gap-2 px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <AnimatePresence>
          {alerts.map((a) => (
            <motion.div
              key={a.key}
              initial={{ y: -40, opacity: 0, scale: 0.95 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -30, opacity: 0 }}
              className="pointer-events-auto flex items-center gap-3 rounded-3xl bg-ink-900 p-3 pr-2 text-white shadow-2xl dark:bg-white dark:text-ink-900"
            >
              <motion.span animate={{ rotate: [0, -15, 15, -10, 10, 0] }} transition={{ duration: 0.8, repeat: 2 }} className="text-2xl">
                {a.icon}
              </motion.span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-wide uppercase opacity-60">{a.sub}</p>
                <p className="truncate font-semibold">{a.title}</p>
              </div>
              <button type="button" className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold dark:bg-ink-900/10" onClick={() => dismiss(a.key)}>
                Done
              </button>
            </motion.div>
          ))}
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="justify-self-center rounded-full bg-ink-900/90 px-4 py-2 text-sm text-white shadow-lg dark:bg-white/90 dark:text-ink-900">
              {t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>{showSettings && <SettingsSheet settings={settings} setSettings={setSettings} onClose={() => setShowSettings(false)} notify={notify} />}</AnimatePresence>
    </div>
  );
}
