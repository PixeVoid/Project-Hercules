import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { askAgent } from './agent.js';
import { runPlan, openLink } from './executor.js';
import { useSpeech } from './hooks/useSpeech.js';
import { useReminders, ensureNotificationPermission } from './hooks/useReminders.js';
import { useLiveQuery } from 'dexie-react-hooks';
import { WifiOff, X, ChevronLeft } from 'lucide-react';
import { HomeIcon as Home, ListIcon as ListChecks, MicIcon as Mic, StopIcon as Square, PulseIcon as Activity, ChatIcon as MessagesSquare, GearIcon as Settings, MoonIcon as Moon, SunIcon as Sun, SendIcon as ArrowUp, HelpIcon as HelpCircle, ComposeIcon as SquarePen, BellIcon as Bell } from './components/Icons.jsx';
import { useLiquidGlass } from './liquidGlass.js';
import { LiquidGlass } from '@ybouane/liquidglass';
import { db } from './db.js';
import { describe, TINT } from './toolMeta.js';
import HistoryView from './components/HistoryView.jsx';
import PlanCard from './components/PlanCard.jsx';
import ResultCard from './components/ResultCard.jsx';
import EmptyState from './components/EmptyState.jsx';
import Timeline from './components/Timeline.jsx';
import ListsView from './components/ListsView.jsx';
import Dashboard, { speak } from './components/TodayView.jsx';
import SettingsSheet from './components/SettingsSheet.jsx';

// Calendar files are not auto-opened: a download per approve is noisy, so it has its own button.
const LINK_TOOLS = new Set(['draft_email', 'send_message', 'open_maps']);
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
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const pendingAlerts = useLiveQuery(async () => (await db.reminders.filter((r) => !r.fired).count()) + (await db.timers.filter((t) => !t.done).count()), [], 0);
  const rootRef = useRef(null);
  const leftBtnRef = useRef(null);
  const rightBtnRef = useRef(null);
  const contentRef = useRef(null);
  const [gl, setGl] = useState(null); // null = starting, true = WebGL glass running, false = CSS/SVG fallback
  const navRef = useRef(null);
  const barRef = useRef(null);

  // Saved conversations (IndexedDB). chatId null = a new chat that is created on the first message.
  const [chatId, setChatId] = useState(null);
  const chatIdRef = useRef(null);
  const chat = useLiveQuery(() => (chatId ? db.chats.get(chatId) : null), [chatId]);
  const messages = chat?.messages || [];

  const saveMsgs = useCallback(async (msgs) => {
    const now = Date.now();
    const stamped = msgs.map((m) => ({ ...m, ts: now }));
    if (!chatIdRef.current) {
      const first = stamped.find((m) => m.role === 'user')?.text || 'New chat';
      const id = await db.chats.add({ title: first.slice(0, 80), messages: stamped, createdAt: now, updatedAt: now });
      chatIdRef.current = id;
      setChatId(id);
    } else {
      const cur = await db.chats.get(chatIdRef.current);
      await db.chats.update(chatIdRef.current, { messages: [...(cur?.messages || []), ...stamped], updatedAt: now });
    }
  }, []);

  const newChat = useCallback(() => {
    chatIdRef.current = null;
    setChatId(null);
    setTurn(null);
    setResult(null);
    setClarify(null);
    setPhase('idle');
    setTab('home');
  }, []);

  const openChat = useCallback((id) => {
    chatIdRef.current = id;
    setChatId(id);
    setTurn(null);
    setResult(null);
    setClarify(null);
    setPhase('idle');
    setTab('home');
  }, []);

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
    const onMsg = (e) => e.data?.type === 'notification-click' && setTab('home');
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
      await saveMsgs([{ role: 'user', text }]);
      const sent = clarify ? `${clarify.original}\n(You asked: "${clarify.question}" My answer: ${text})` : text;
      setClarify(null);
      setPhase('thinking');
      setTurn({ transcript: shown, reply: '', actions: [] });
      const out = await askAgent(sent);
      const ask = out.actions.find((a) => a.tool === 'ask_user');
      if (ask) {
        setClarify({ original: sent, question: ask.args.question });
        setTurn({ transcript: shown, reply: ask.args.question, actions: [], fallback: out.fallbackReason });
        await saveMsgs([{ role: 'assistant', text: ask.args.question, question: true }]);
        setPhase('idle');
        speak(ask.args.question);
        setTimeout(() => inputRef.current?.focus(), 50);
        return;
      }
      const brief = out.actions.find((a) => a.tool === 'summarize_day');
      const actions = out.actions.filter((a) => a.tool !== 'summarize_day');
      setTurn({ transcript: shown, reply: brief?.args.summary || out.reply, actions: withKeys(actions), fallback: out.fallbackReason || (out.mock ? 'mock' : null) });
      await saveMsgs([{ role: 'assistant', text: brief?.args.summary || out.reply, actions }]);
      setPhase(actions.length ? 'plan' : 'idle');
      if (brief) speak(brief.args.summary);
    },
    [input, phase, clarify, saveMsgs],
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
    let askingPerm = false;
    if (needsNotif) {
      // Ask (or re-explain) every time a reminder/timer needs notifications and they aren't on yet.
      askingPerm = 'Notification' in window && Notification.permission === 'default';
      const p = await ensureNotificationPermission();
      setPerm(p);
      if (p === 'denied') notify('Notifications are blocked, so reminders will only show inside the app.');
      if (p === 'granted' && askingPerm) notify('Notifications on. Reminders will alert you.');
      askingPerm = false;
    }
    setPhase('running');
    const { outcomes } = await runPlan(turn.transcript, actions);
    navigator.vibrate?.(30);
    setResult({ transcript: turn.transcript, actions, outcomes });
    await saveMsgs([{ role: 'result', actions, outcomes: outcomes.map((o) => ({ ok: o.ok, error: o.error, note: o.note })) }]);
    setPhase('result');
    // Open the first draft (mail / message / maps / calendar) right away, like the demo promises.
    // Skipped while the notification prompt is up so it isn't dismissed.
    const first = outcomes.find((o, i) => o.ok && o.link && LINK_TOOLS.has(actions[i].tool));
    if (first && !askingPerm) setTimeout(() => openLink(first.link), 350);
  };

  const cancel = () => {
    setPhase('idle');
    setTurn(null);
    saveMsgs([{ role: 'assistant', text: 'Cancelled, nothing was run.' }]);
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

  const [wide, setWide] = useState(() => matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = matchMedia('(min-width: 1024px)');
    const f = () => setWide(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  useLiquidGlass(navRef, { bezel: wide ? 48 : 34, scale: 240, blur: 0, disabled: gl !== false }, [wide, gl]);
  useLiquidGlass(barRef, { bezel: 28, scale: 150, disabled: gl !== false }, [gl]);

  // WebGL liquid glass (ybouane/liquidglass): nav and command bar are direct children of #lg-root.
  useEffect(() => {
    let inst;
    let off = false;
    let mo;
    (async () => {
      try {
        const c = document.createElement('canvas');
        if (!c.getContext('webgl2')) throw new Error('no webgl2');
        inst = await LiquidGlass.init({ root: rootRef.current, glassElements: [navRef.current, barRef.current, leftBtnRef.current, rightBtnRef.current] });
        if (off) return inst.destroy();
        document.documentElement.classList.add('lg-gl');
        setGl(true);
        let t = 0;
        const bump = () => {
          clearTimeout(t);
          t = setTimeout(() => inst.markChanged(), 200);
        };
        mo = new MutationObserver(bump);
        mo.observe(contentRef.current, { childList: true, subtree: true, characterData: true, attributes: true });
        addEventListener('resize', bump);
        inst._bump = bump;
      } catch (e) {
        console.warn('WebGL glass unavailable, using CSS glass:', e.message);
        setGl(false);
      }
    })();
    return () => {
      off = true;
      mo?.disconnect();
      if (inst?._bump) removeEventListener('resize', inst._bump);
      inst?.destroy();
      document.documentElement.classList.remove('lg-gl');
    };
  }, []);

  useEffect(() => {
    if (gl !== true) return;
    const base = { refraction: 1, chromAberration: 0.22, edgeHighlight: 0.5, fresnel: 1.5, specular: 0.9, blurAmount: 0.1, tintStrength: 0.12, shadowOpacity: 0.2, brightness: 0.08 };
    navRef.current.dataset.config = JSON.stringify({ ...base, cornerRadius: wide ? 36 : 30, zRadius: 30 });
    barRef.current.dataset.config = JSON.stringify({ ...base, cornerRadius: 30, zRadius: 26 });
    for (const r of [leftBtnRef, rightBtnRef]) if (r.current) r.current.dataset.config = JSON.stringify({ ...base, cornerRadius: 16, zRadius: 16, button: true });
  }, [gl, wide]);

  const listening = speech.status === 'listening';
  const thinking = phase === 'thinking';
  const hasChat = messages.length > 0 || !!turn;
  const titles = { home: hasChat ? 'Chat' : 'Dashboard', lists: 'Lists', chats: 'Chats', activity: 'Activity' };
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

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
        e.preventDefault();
        setTab('home');
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') setShowSettings(false);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const NAV = [
    { id: 'home', icon: Home, label: 'Home' },
    { id: 'lists', icon: ListChecks, label: 'Lists' },
    { id: 'chats', icon: MessagesSquare, label: 'Chats' },
    { id: 'activity', icon: Activity, label: 'Activity' },
    { id: 'settings', icon: Settings, label: 'Settings' },
  ];

  const lastIdx = messages.length - 1;

  return (
    <div id="lg-root" ref={rootRef} className="relative h-full w-full overflow-hidden">
      <div aria-hidden="true" className="lg-bg absolute inset-0" />
      <div ref={contentRef} className="absolute inset-y-0 right-0 left-0 mx-auto flex w-full max-w-md flex-col pb-[150px] md:max-w-2xl lg:max-w-[1160px] lg:pr-8 lg:pb-[100px] lg:pl-[136px]">
        {/* Header */}
        <header className="safe-top flex items-center justify-between px-5 pb-3 lg:px-10 lg:pt-6">
          <span className="size-11" />
          <div className="text-center">
            <p className="text-[15px] font-bold tracking-tight">{titles[tab]}</p>
            {settings.mock && <p className="text-[10px] font-semibold tracking-wide text-ink-400 uppercase">mock mode</p>}
          </div>
          <span className="size-11" />
        </header>

        <AnimatePresence>
          {!online && (
            <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
              <p className="mx-5 mb-2 flex items-center gap-2 rounded-2xl bg-brand-100 px-3.5 py-2.5 text-xs font-medium text-brand-700 lg:mx-10">
                <WifiOff className="size-4 shrink-0" /> Offline. Can’t reach the AI agent, so I’ll plan on-device. Lists, tasks and reminders still work.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {pendingAlerts > 0 && perm !== 'granted' && perm !== 'unsupported' && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="glass mx-5 mb-2 flex items-center gap-3 rounded-2xl p-3 lg:mx-10">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700">
                  <Bell className="size-5" />
                </span>
                <p className="min-w-0 flex-1 text-xs leading-snug font-medium text-ink-600">
                  {perm === 'denied' ? 'Notifications are blocked. Allow them in your browser or site settings so reminders can alert you.' : 'Turn on notifications so reminders can alert you, even when this tab is in the background.'}
                </p>
                {perm !== 'denied' && (
                  <button type="button" className="btn-primary shrink-0 px-3.5 py-2 text-xs" onClick={async () => setPerm(await ensureNotificationPermission())}>
                    Allow
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main */}
        <main className="no-scrollbar flex-1 overflow-y-auto px-5 pb-6 lg:px-10">
          {tab === 'home' && (
            <div className="grid grid-cols-1 gap-4">
              {!hasChat && (
                <div className="px-1">
                  <p className="text-sm font-medium text-ink-500">
                    {greet}
                    {settings.name ? `, ${settings.name}` : ''}
                  </p>
                  <h1 className="text-[26px] leading-tight font-bold tracking-tight">What needs doing?</h1>
                </div>
              )}
              {hasChat && (
                <div className="mx-auto grid w-full grid-cols-1 gap-3 lg:max-w-2xl">
                  {chat?.title && (
                    <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-ink-400">
                      <MessagesSquare className="size-3.5" /> Saved to Chats
                    </p>
                  )}
                  {messages.map((m, i) => {
                    const live = i === lastIdx;
                    if (m.role === 'user')
                      return (
                        <div key={i} className="ml-10 justify-self-end rounded-[22px] rounded-br-md bg-ink-800 px-4 py-3 text-[15px] text-white shadow-[0_8px_20px_-10px_rgba(0,0,0,.5)]">
                          {m.text}
                        </div>
                      );
                    if (m.role === 'assistant') {
                      const hideActions = (live && (phase === 'plan' || phase === 'running')) || (i === lastIdx - 1 && phase === 'result');
                      return (
                        <div key={i} className="mr-10 grid justify-self-start gap-2">
                          {m.text && (
                            <div className={`flex items-start gap-2 rounded-[22px] rounded-bl-md px-4 py-3 text-[15px] ${m.question ? 'bg-brand-100 text-brand-700' : 'card'}`}>
                              {m.question && <HelpCircle className="mt-0.5 size-4 shrink-0" />}
                              {m.text}
                            </div>
                          )}
                          {!hideActions && m.actions?.length > 0 && <ActionChips actions={m.actions} />}
                        </div>
                      );
                    }
                    // result
                    if (live && phase === 'result') return null;
                    return (
                      <div key={i} className="mr-10 justify-self-start">
                        <p className="mb-1 px-1 text-xs font-semibold text-ink-500">
                          {m.outcomes.filter((o) => o.ok).length}/{m.outcomes.length} done
                        </p>
                        <ActionChips actions={m.actions} outcomes={m.outcomes} />
                      </div>
                    );
                  })}
                  {thinking && (
                    <div className="card relative overflow-hidden p-5">
                      <p className="text-sm font-semibold text-ink-500">Thinking…</p>
                      <div className="mt-3 grid gap-3">
                        {[0, 1, 2].map((i) => (
                          <div key={i} className="flex items-center gap-3">
                            <div className="size-11 rounded-2xl bg-ink-100/70 dark:bg-white/5" />
                            <div className="grid flex-1 gap-1.5">
                              <div className="h-3 w-2/3 rounded-full bg-ink-100/70 dark:bg-white/5" />
                              <div className="h-2.5 w-1/3 rounded-full bg-ink-100/70 dark:bg-white/5" />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="shimmer absolute inset-0" />
                    </div>
                  )}
                  <AnimatePresence mode="wait">
                    {(phase === 'plan' || phase === 'running') && turn && (
                      <PlanCard key="plan" transcript={turn.transcript} reply={null} actions={turn.actions} fallback={turn.fallback} busy={phase === 'running'} onChange={(actions) => setTurn((t) => ({ ...t, actions }))} onApprove={approve} onCancel={cancel} />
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
                </div>
              )}
              {!hasChat && (
                <Dashboard>
                  <EmptyState onPick={submit} />
                </Dashboard>
              )}
            </div>
          )}
          {tab === 'lists' && <ListsView />}
          {tab === 'chats' && <HistoryView currentId={chatId} onOpen={openChat} onNew={newChat} />}
          {tab === 'activity' && <Timeline />}
        </main>

      </div>

      {/* Header buttons are direct children of #lg-root so the WebGL glass can render them */}
      {tab !== 'home' || hasChat ? (
        <button ref={leftBtnRef} type="button" aria-label="Back to home" title="Back to home" className="lg-glass icon-btn lg-edge-l top-[max(env(safe-area-inset-top),0.75rem)] lg:top-6" onClick={() => (tab !== 'home' ? setTab('home') : newChat())}>
          <ChevronLeft className="size-5" strokeWidth={2.4} />
        </button>
      ) : (
        <button ref={leftBtnRef} type="button" aria-label="Toggle theme" className="lg-glass icon-btn lg-edge-l top-[max(env(safe-area-inset-top),0.75rem)] lg:top-6" onClick={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}>
          {settings.theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
      )}
      <button ref={rightBtnRef} type="button" aria-label="New chat" title="New chat" className="lg-glass icon-btn lg-edge-r top-[max(env(safe-area-inset-top),0.75rem)] lg:top-6" onClick={newChat}>
        <SquarePen className="size-5" />
      </button>

        {/* Command bar: text input, then the mic to its right (direct child of #lg-root for the WebGL glass) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            ref={barRef}
            className="lg-glass glass lg-bar absolute bottom-[88px] flex items-center gap-1.5 rounded-full py-1.5 pr-1.5 pl-5 lg:bottom-6"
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
                placeholder={listening ? 'Listening…' : clarify ? 'Type your answer…' : 'Type a command  (press / to focus)'}
                className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-ink-400"
              />
            )}
            {input && (
              <button
                type="button"
                aria-label="Clear text"
                className="grid size-9 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-black/5"
                onClick={() => {
                  setInput('');
                  setPendingSend(null);
                  inputRef.current?.focus();
                }}
              >
                <X className="size-[18px]" />
              </button>
            )}
            {input.trim() && !listening && (
              <button type="submit" aria-label="Send" disabled={thinking} className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-800 text-white transition active:scale-95 disabled:opacity-40">
                <ArrowUp className="size-5" strokeWidth={2.6} />
              </button>
            )}
            <div className="relative grid shrink-0 place-items-center">
              {listening && <motion.span className="absolute size-11 rounded-full bg-brand-400/50" animate={{ scale: [1, 1.7], opacity: [0.6, 0] }} transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }} />}
              <motion.button type="button" aria-label={listening ? 'Stop listening' : 'Speak a command'} onClick={onMic} whileTap={{ scale: 0.92 }} className="relative grid size-11 place-items-center rounded-full bg-brand-400 text-ink-900 shadow-[0_8px_18px_-6px_rgba(246,146,90,.8)]">
                {thinking ? (
                  <motion.span className="size-5 rounded-full border-[3px] border-ink-900/25 border-t-ink-900" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} />
                ) : listening ? (
                  <Square className="size-5 fill-current" />
                ) : (
                  <Mic className="size-5" strokeWidth={2.3} />
                )}
              </motion.button>
            </div>
          </form>

      {/* Bottom nav / desktop sidebar, active tab sits in a glass pill */}
      <nav ref={navRef} className="lg-glass glass-clear lg-nav absolute bottom-2 rounded-[30px] px-2 py-2 lg:inset-y-0 lg:my-auto lg:flex lg:h-fit lg:w-[88px] lg:flex-col lg:justify-start lg:rounded-[36px] lg:px-2 lg:py-4">
        <img src="/favicon.svg" alt="Talk-to-Do" className="mx-auto mb-4 hidden size-12 rounded-[14px] lg:block" />
        <div className="grid grid-cols-5 items-center lg:flex lg:flex-col lg:gap-2">
          {NAV.map((n) => {
            const active = n.id === tab || (n.id === 'settings' && showSettings);
            return (
              <button
                key={n.id}
                type="button"
                aria-label={n.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => (n.id === 'settings' ? setShowSettings(true) : setTab(n.id))}
                className={`relative flex flex-col items-center gap-0.5 rounded-[22px] px-1 py-2 text-[10px] font-semibold transition-colors lg:w-full lg:py-3 ${active ? 'text-ink-900' : 'text-ink-600 hover:text-ink-900'}`}
              >
                {active && (
                  <motion.span layoutId="navpill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} className="absolute inset-0 rounded-[22px] bg-white/65 shadow-[0_8px_20px_-8px_rgba(60,40,20,.4),inset_0_1.5px_0_#fff,inset_0_-1px_1px_rgba(120,90,60,.15)] ring-1 ring-white/80" />
                )}
                <n.icon className="relative size-[22px]" strokeWidth={active ? 2.4 : 2} />
                <span className="relative">{n.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Alerts (fired reminders / timers) and toasts */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto grid max-w-md gap-2 px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <AnimatePresence>
          {alerts.map((a) => (
            <motion.div key={a.key} initial={{ y: -40, opacity: 0, scale: 0.95 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -30, opacity: 0 }} className="glass-dark pointer-events-auto flex items-center gap-3 rounded-[26px] p-3 pr-3 text-white">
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
            <motion.div key={t.id} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="glass-dark justify-self-center rounded-full px-4 py-2 text-sm text-white">
              {t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>{showSettings && <SettingsSheet settings={settings} setSettings={setSettings} onClose={() => setShowSettings(false)} notify={notify} />}</AnimatePresence>
    </div>
  );
}

/** Compact list of actions inside a chat bubble. */
function ActionChips({ actions, outcomes }) {
  return (
    <ul className="card grid gap-0.5 p-2">
      {actions.map((a, i) => {
        const d = describe(a);
        const o = outcomes?.[i];
        return (
          <li key={i} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1">
            <span className={`grid size-8 shrink-0 place-items-center rounded-xl ${TINT[d.tint] || TINT.sand}`}>
              <d.icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={`truncate text-sm font-semibold ${o && !o.ok ? 'text-red-600' : ''}`}>{d.title}</p>
              <p className="truncate text-xs text-ink-500">{o && !o.ok ? o.error : d.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
