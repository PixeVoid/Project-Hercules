import { memo } from 'react';
import { AnimatePresence } from 'framer-motion';
import { describe, TINT } from '../toolMeta.js';
import { ChatIcon as MessagesSquare, HelpIcon as HelpCircle } from './Icons.jsx';
import PlanCard from './PlanCard.jsx';
import ResultCard from './ResultCard.jsx';
import OpenLink from './OpenLink.jsx';

/** The chat transcript plus the live plan/result cards. Memoized: typing or live speech text in the
 *  command bar does not re-render it. */
function resultLabel(outcomes) {
  const ready = outcomes.filter((o) => o.ok && o.ready).length;
  const done = outcomes.filter((o) => o.ok && !o.ready).length;
  const failed = outcomes.filter((o) => !o.ok).length;
  if (ready && !done && !failed) return ready === 1 ? 'Ready to open' : `${ready} ready to open`;
  if (ready) return `${done} done · ${ready} ready to open`;
  if (failed) return `${done} of ${outcomes.length} done`;
  return 'Done';
}

function Conversation({ hasTitle, messages, phase, thinking, turn, result, onChangeActions, onApprove, onCancel, onDone }) {
  const lastIdx = messages.length - 1;
  return (
<div className="mx-auto grid w-full grid-cols-1 gap-3 lg:max-w-2xl">
      {hasTitle && (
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
          // Planned actions are shown once: in the live plan card, then in the result. Only a plan that was never run stays visible here.
          const hideActions = !live || phase === 'plan' || phase === 'running' || phase === 'result';
          return (
            <div key={i} className="mr-10 grid justify-self-start gap-2">
              {m.text && (
                <div className={`flex items-start gap-2 rounded-[22px] rounded-bl-md px-4 py-3 text-[15px] ${m.question ? 'bg-brand-100 text-brand-700' : 'card'}`}>
                  {m.question && <HelpCircle className="mt-0.5 size-4 shrink-0" />}
                  {m.text}
                </div>
              )}
              {!hideActions && m.actions?.length > 0 && (
                <>
                  <p className="px-1 text-xs font-semibold text-ink-400">Planned, not run</p>
                  <ActionChips actions={m.actions} />
                </>
              )}
            </div>
          );
        }
        // result
        if (live && phase === 'result') return null;
        return (
          <div key={i} className="mr-10 justify-self-start">
            <p className="mb-1 px-1 text-xs font-semibold text-ink-500">
              {resultLabel(m.outcomes)}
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
          <PlanCard key="plan" transcript={turn.transcript} reply={null} actions={turn.actions} fallback={turn.fallback} busy={phase === 'running'} onChange={onChangeActions} onApprove={onApprove} onCancel={onCancel} />
        )}
        {phase === 'result' && result && (
          <ResultCard
            key="result"
            {...result}
            onDone={onDone}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default memo(Conversation);

/** Compact list of actions inside a chat bubble. */
export function ActionChips({ actions, outcomes }) {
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
            {o?.ok && o.link && <OpenLink link={o.link} timelineId={o.timelineId} primary={!!o.ready} small />}
          </li>
        );
      })}
    </ul>
  );
}
