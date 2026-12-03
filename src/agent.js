// Client for /api/agent. Falls back to the on-device mock planner when the
// network or the LLM fails, or when ?mock=1 is in the URL.
import { mockPlan, mockBrief } from '../shared/mock.js';
import { validateAction } from '../shared/tools.js';
import { recentItems } from './db.js';
import { localIso } from './time.js';

export const isMockForced = () => new URLSearchParams(location.search).has('mock') || localStorage.getItem('ttd-mock') === '1';
export const userName = () => localStorage.getItem('ttd-name') || 'Me';

export { localIso };

async function call(body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  } finally {
    clearTimeout(t);
  }
}

/** Ask the agent to plan actions for `text`. Returns { reply, actions, mock, fallbackReason? } */
export async function askAgent(text) {
  const recent = await recentItems();
  const body = {
    text,
    now: localIso(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    recent,
    userName: userName(),
    mock: isMockForced(),
  };
  if (!navigator.onLine || body.mock) {
    return { ...mockPlan(text, { now: body.now, recent, userName: body.userName }), fallbackReason: navigator.onLine ? null : 'offline' };
  }
  try {
    const out = await call(body);
    return { ...out, actions: (out.actions || []).map(validateAction).filter(Boolean) };
  } catch (e) {
    console.warn('agent failed, using on-device planner', e);
    return { ...mockPlan(text, { now: body.now, recent, userName: body.userName }), fallbackReason: 'error' };
  }
}

/** Daily brief: send today's data, get a spoken-style summary back. */
export async function askBrief(day) {
  const body = {
    mode: 'brief',
    text: 'Give me my daily brief.',
    now: localIso(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    userName: userName(),
    day,
    mock: isMockForced(),
  };
  if (!navigator.onLine || body.mock) return { summary: mockBrief(day), mock: true };
  try {
    const out = await call(body);
    const s = out.actions?.find((a) => a.tool === 'summarize_day')?.args?.summary || out.reply;
    return { summary: s || mockBrief(day), mock: !!out.mock };
  } catch {
    return { summary: mockBrief(day), mock: true };
  }
}
