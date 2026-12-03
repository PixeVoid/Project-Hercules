import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { askAgent } from './agent.js';
import { runPlan, openLink } from './executor.js';
import { useSpeech } from './hooks/useSpeech.js';
import { useReminders, ensureNotificationPermission } from './hooks/useReminders.js';
import { Home, ListChecks, Mic, Square, History, Settings, Moon, Sun, ArrowUp, WifiOff, HelpCircle, Bell } from 'lucide-react';
import PlanCard from './components/PlanCard.jsx';
import ResultCard from './components/ResultCard.jsx';
import EmptyState from './components/EmptyState.jsx';
import Timeline from './components/Timeline.jsx';
import ListsView from './components/ListsView.jsx';
import Dashboard, { speak } from './components/TodayView.jsx';
import SettingsSheet from './components/SettingsSheet.jsx';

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
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', settings.theme === 'dark' ? '#1b1a18' : '#f4efe8');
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

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
        e.preventDefault();
        setTab('home');
        inputRef.current?.focus();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const listening = speech.status === 'listening';
  const thinking = phase === 'thinking';
  const hasTurn = !!turn;
  const titles = { home: 'Dashboard', lists: 'Lists', timeline: 'Timeline' };
  const greet = (() => {
    const h = new Date().getHours();
    return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  })();

  const onMic = () => {
    setPendingSend(null);
    setTab('home');
    if (!speech.supported) return inputRef.current?.focus();
    listening ? speech.stop() : speech.start();
  };

  const NavBtn = ({ id, icon: I, label, onClick }) => {
    const active = id === tab;
    return (
      <button type="button" aria-label={label} onClick={onClick || (() => setTab(id))} className={`grid size-12 place-items-center rounded-2xl transition ${active ? 'text-brand-400' : 'text-white/55 hover:text-white'}`}>
        <I className="size-[22px]" strokeWidth={active ? 2.4 : 2} />
      </button>
    );
  };

  return (
    <div className="mx-auto flex h-full max-w-md flex-col md:max-w-2xl lg:max-w-none lg:flex-row">
     <div className="flex min-h-0 flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-6xl">
      {/* Header */}
      <header className="safe-top flex items-center justify-between px-5 pb-3 lg:px-10 lg:pt-6">
        <button type="button" aria-label="Toggle theme" className="icon-btn" onClick={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}>
          {settings.theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
        <div className="text-center">
          <p className="text-[15px] font-bold tracking-tight">{titles[tab]}</p>
          {settings.mock && <p className="text-[10px] font-semibold tracking-wide text-ink-400 uppercase">mock mode</p>}
        </div>
        <button type="button" aria-label="Settings" className="icon-btn relative" onClick={() => setShowSettings(true)}>
          <Bell className="size-5" />
          {alerts.length > 0 && <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-brand-500 ring-2 ring-white" />}
        </button>
      </header>

      <AnimatePresence>
        {!online && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <p className="mx-5 mb-2 flex items-center lg:mx-10 gap-2 rounded-2xl bg-brand-100 px-3.5 py-2.5 text-xs font-medium text-brand-700">
              <WifiOff className="size-4 shrink-0" /> Offline. Can’t reach the AI agent, so I’ll plan on-device. Lists, tasks and reminders still work.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main */}
      <main className="no-scrollbar flex-1 overflow-y-auto px-5 pb-6 lg:px-10">
        {tab === 'home' && (
          <div className="grid grid-cols-1 gap-4">
            {!hasTurn && (
              <div className="px-1">
                <p className="text-sm font-medium text-ink-500">{greet}{settings.name ? `, ${settings.name}` : ''}</p>
                <h1 className="text-[26px] leading-tight font-bold tracking-tight">What needs doing?</h1>
              </div>
            )}
            {hasTurn && (
              <div className="mx-auto grid w-full grid-cols-1 gap-3 lg:max-w-2xl">
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="ml-10 justify-self-end rounded-[22px] rounded-br-md bg-ink-800 px-4 py-3 text-[15px] text-white shadow-[0_8px_20px_-10px_rgba(0,0,0,.5)]">
                  {turn.transcript}
                </motion.div>
                {thinking && (
                  <div className="card relative overflow-hidden p-5">
                    <p className="text-sm font-semibold text-ink-500">Thinking…</p>
                    <div className="mt-3 grid gap-3">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="flex items-center gap-3">
                          <div className="size-11 rounded-2xl bg-ink-100 dark:bg-white/5" />
                          <div className="grid flex-1 gap-1.5">
                            <div className="h-3 w-2/3 rounded-full bg-ink-100 dark:bg-white/5" />
                            <div className="h-2.5 w-1/3 rounded-full bg-ink-100 dark:bg-white/5" />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="shimmer absolute inset-0" />
                  </div>
                )}
                {!thinking && turn.reply && !(phase === 'plan' || phase === 'running') && !result && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`mr-10 flex items-start gap-2 justify-self-start rounded-[22px] rounded-bl-md px-4 py-3 text-[15px] ${clarify ? 'bg-brand-100 text-brand-700' : 'card'}`}>
                    {clarify && <HelpCircle className="mt-0.5 size-4 shrink-0" />}
                    {turn.reply}
                  </motion.div>
                )}
                <AnimatePresence mode="wait">
                  {(phase === 'plan' || phase === 'running') && (
                    <PlanCard key="plan" transcript={turn.transcript} reply={turn.reply} actions={turn.actions} fallback={turn.fallback} busy={phase === 'running'} onChange={(actions) => setTurn((t) => ({ ...t, actions }))} onApprove={approve} onCancel={cancel} />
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
            {!hasTurn && (
              <Dashboard>
                <EmptyHint onPick={submit} />
              </Dashboard>
            )}
          </div>
        )}
        {tab === 'lists' && <ListsView />}
        {tab === 'timeline' && <Timeline />}
      </main>

      {/* Composer pill */}
      <div className="px-5 pb-3 lg:px-10 lg:pb-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="mx-auto flex w-full items-center gap-2 rounded-full bg-white/90 py-1.5 lg:max-w-2xl pr-1.5 pl-5 shadow-[0_10px_26px_-12px_rgba(90,60,30,.35)] ring-1 ring-white dark:bg-ink-900 dark:ring-white/5"
        >
          {pendingSend ? (
            <button type="button" className="min-w-0 flex-1 py-2 text-left" onClick={() => setPendingSend(null)}>
              <span className="block truncate text-[15px]">{input}</span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-100 dark:bg-white/10">
                <motion.span className="block h-full bg-brand-500" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 1.4, ease: 'linear' }} />
              </span>
            </button>
          ) : (
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? 'Listening…' : clarify ? 'Type your answer…' : 'Type or tap the mic…  (press / to type)'}
              className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-ink-400"
            />
          )}
          <button type="submit" aria-label="Send" disabled={!input.trim() || thinking} className="grid size-10 place-items-center rounded-full bg-ink-800 text-white transition active:scale-95 disabled:bg-ink-200 disabled:text-ink-400 dark:bg-brand-500 dark:disabled:bg-white/10">
            <ArrowUp className="size-5" strokeWidth={2.6} />
          </button>
        </form>
      </div>

     </div>
      {/* Bottom nav with raised mic / desktop sidebar */}
      <nav className="safe-bottom relative rounded-t-[32px] bg-ink-800 px-5 pt-3 pb-2 shadow-[0_-10px_30px_-12px_rgba(0,0,0,.45)] lg:order-first lg:flex lg:w-24 lg:flex-col lg:justify-center lg:rounded-t-none lg:rounded-r-[36px] lg:px-0 lg:py-8 lg:shadow-[10px_0_30px_-14px_rgba(0,0,0,.45)] dark:bg-ink-900">
        <img src="/favicon.svg" alt="" className="mx-auto mb-8 hidden size-11 rounded-2xl lg:block" />
        <div className="grid grid-cols-5 items-center justify-items-center lg:flex lg:flex-col lg:gap-5">
          <NavBtn id="home" icon={Home} label="Home" />
          <NavBtn id="lists" icon={ListChecks} label="Lists" />
          <div className="relative -mt-9 grid place-items-center lg:mt-0">
            {listening && (
              <>
                <motion.span className="absolute size-16 rounded-3xl bg-brand-400/40" animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut' }} />
                <motion.span className="absolute size-16 rounded-3xl bg-brand-400/30" animate={{ scale: [1, 1.8], opacity: [0.5, 0] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut', delay: 0.4 }} />
              </>
            )}
            <motion.button type="button" aria-label={listening ? 'Stop listening' : 'Speak a command'} onClick={onMic} whileTap={{ scale: 0.92 }} className="relative grid size-16 place-items-center rounded-3xl bg-brand-400 text-ink-900 shadow-[0_12px_26px_-6px_rgba(246,146,90,.75)] ring-[6px] ring-ink-50 lg:ring-0 dark:ring-ink-950">
              {thinking ? (
                <motion.span className="size-6 rounded-full border-[3px] border-ink-900/25 border-t-ink-900" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} />
              ) : listening ? (
                <Square className="size-6 fill-current" />
              ) : (
                <Mic className="size-7" strokeWidth={2.2} />
              )}
            </motion.button>
          </div>
          <NavBtn id="timeline" icon={History} label="Timeline" />
          <NavBtn id="settings" icon={Settings} label="Settings" onClick={() => setShowSettings(true)} />
        </div>
      </nav>

      {/* Alerts (fired reminders / timers) and toasts */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto grid max-w-md gap-2 px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <AnimatePresence>
          {alerts.map((a) => (
            <motion.div key={a.key} initial={{ y: -40, opacity: 0, scale: 0.95 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -30, opacity: 0 }} className="pointer-events-auto flex items-center gap-3 rounded-[26px] bg-ink-800 p-3 pr-3 text-white shadow-2xl">
              <motion.span animate={{ rotate: [0, -15, 15, -10, 10, 0] }} transition={{ duration: 0.8, repeat: 2 }} className="grid size-11 place-items-center rounded-2xl bg-brand-400 text-ink-900">
                <Bell className="size-5" />
              </motion.span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-white/60">{a.sub}</p>
                <p className="truncate font-semibold">{a.title}</p>
              </div>
              <button type="button" className="rounded-full bg-white/15 px-4 py-2 text-xs font-semibold" onClick={() => dismiss(a.key)}>
                Done
              </button>
            </motion.div>
          ))}
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="justify-self-center rounded-full bg-ink-800/95 px-4 py-2 text-sm text-white shadow-lg">
              {t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>{showSettings && <SettingsSheet settings={settings} setSettings={setSettings} onClose={() => setShowSettings(false)} notify={notify} />}</AnimatePresence>
    </div>
  );
}

function EmptyHint({ onPick }) {
  return <EmptyState onPick={onPick} />;
}
