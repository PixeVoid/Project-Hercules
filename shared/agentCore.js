// Server-side planner: builds the system prompt, calls the LLM with tool schemas,
// normalises tool calls to { tool, args }[] and validates them.
// Provider is swappable via LLM_PROVIDER = anthropic | gemini | openai | mock.

import { ALL_TOOLS, validateAction } from './tools.js';
import { mockPlan, mockBrief } from './mock.js';

const DEFAULT_MODELS = {
  anthropic: 'claude-haiku-5-5',
  gemini: 'gemini-3.8-flash',
  openai: 'gpt-4o-mini',
};

const DEFAULT_FALLBACKS = { gemini: 'gemini-3.5-flash-lite,gemini-3.1-flash-lite', anthropic: '', openai: '' };

export function buildSystemPrompt({ now, timezone, recent, userName, mode, day }) {
  const base = `You are Talk-to-Do, a phone assistant that turns what the user says into actions.

Current date/time: ${now} (${timezone}). Today is ${weekday(now, timezone)}.

Rules:
- Split the request into separate actions. Call one tool per action. Call several tools in one turn when the user asks for several things.
- Convert relative times ("Friday", "tomorrow evening", "in 2 hours") into ISO 8601 with the user's UTC offset (the offset in the current date/time above).
  Defaults: morning=09:00, afternoon=14:00, evening=18:00, night/tonight=21:00. A date with no time = 09:00.
- If a named weekday is today or already past this week, use next week's.
- Emails: short, polite, signed "– ${userName}". Never invent email addresses; put the name/role in "to".
- "Call X" or "buy X" with a time is a reminder; things to get from a shop go on the "groceries" list unless another list is named.
- Tasks with words like urgent/ASAP/important get priority "high".
- The user may speak Hindi or Hinglish ("kal" = tomorrow, "subah" = morning, "shaam" = evening, "raat" = night, "baje" = o'clock, "yaad dilana" = remind). Write item text in English.
- Only use the tools provided. Never answer with plain text when a tool fits.
- For follow-ups like "make it 9am", "move that to Saturday", "actually 7", use update_item on the matching recent item. Keep the item's date unless a new day is given.
- If a required detail is truly missing and cannot be reasonably guessed, call ask_user with ONE question instead of guessing. Do not ask when a sensible default exists.
- For chit-chat with no action, reply with one short friendly sentence and call no tools.
- Alongside tool calls, write one short sentence for the user (e.g. "Got it, 3 things.").

Recent items (for "that", "it", "move it"): ${JSON.stringify(recent || [])}`;
  if (mode === 'brief') {
    return `${base}

The user asked for their daily brief. Call summarize_day exactly once with a warm, spoken-style summary (3-5 sentences, times in 12-hour format, no lists or markdown) of this data:
${JSON.stringify(day || {})}`;
  }
  return base;
}

function weekday(now, timezone) {
  try {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: timezone }).format(new Date(now));
  } catch {
    return new Date(now).toDateString().slice(0, 3);
  }
}

const cooldown = new Map(); // model -> time until which it is skipped after a failure
let TIMEOUT_MS = 5000; // per-model; set from LLM_TIMEOUT_MS in plan()

async function postJSON(url, headers, body, timeoutMs = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data?.error?.message || `LLM HTTP ${r.status}`);
      err.status = r.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

const providers = {
  async anthropic({ key, model, system, text, forceTool, baseUrl }) {
    const data = await postJSON(
      `${baseUrl || 'https://api.anthropic.com'}/v1/messages`,
      { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      {
        model,
        max_tokens: 1500,
        temperature: 0.2,
        system,
        messages: [{ role: 'user', content: text }],
        tools: ALL_TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
        tool_choice: forceTool ? { type: 'tool', name: forceTool } : { type: 'auto' },
      },
    );
    const blocks = data.content || [];
    return {
      reply: blocks.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim(),
      calls: blocks.filter((b) => b.type === 'tool_use').map((b) => ({ tool: b.name, args: b.input })),
    };
  },

  async gemini({ key, model, system, text, forceTool, baseUrl }) {
    const data = await postJSON(
      `${baseUrl || 'https://generativelanguage.googleapis.com'}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': key },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        tools: [{ functionDeclarations: ALL_TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }],
        toolConfig: {
          functionCallingConfig: forceTool ? { mode: 'ANY', allowedFunctionNames: [forceTool] } : { mode: 'AUTO' },
        },
        generationConfig: { temperature: 0.2 },
      },
    );
    const parts = data.candidates?.[0]?.content?.parts || [];
    return {
      reply: parts.filter((p) => p.text).map((p) => p.text).join(' ').trim(),
      calls: parts.filter((p) => p.functionCall).map((p) => ({ tool: p.functionCall.name, args: p.functionCall.args || {} })),
    };
  },

  async openai({ key, model, system, text, forceTool, baseUrl }) {
    const data = await postJSON(
      `${baseUrl || 'https://api.openai.com'}/v1/chat/completions`,
      { authorization: `Bearer ${key}` },
      {
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: text },
        ],
        tools: ALL_TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
        tool_choice: forceTool ? { type: 'function', function: { name: forceTool } } : 'auto',
      },
    );
    const msg = data.choices?.[0]?.message || {};
    return {
      reply: (msg.content || '').trim(),
      calls: (msg.tool_calls || []).map((c) => {
        let args = {};
        try {
          args = JSON.parse(c.function.arguments || '{}');
        } catch {
          /* dropped by validation */
        }
        return { tool: c.function.name, args };
      }),
    };
  },
};

/**
 * Plan actions for a request body.
 * body: { text, now, timezone, recent, mode?: 'plan'|'brief', day?, mock? }
 * returns { reply, actions, provider, mock? }
 */
export async function plan(body, env = process.env) {
  const text = String(body?.text || '').slice(0, 2000).trim();
  const now = body?.now || new Date().toISOString();
  const timezone = body?.timezone || 'UTC';
  const recent = Array.isArray(body?.recent) ? body.recent.slice(-8) : [];
  const userName = String(body?.userName || env.USER_NAME || 'Me').slice(0, 40);
  const mode = body?.mode === 'brief' ? 'brief' : 'plan';
  const provider = (env.LLM_PROVIDER || 'anthropic').toLowerCase();
  const key = env.LLM_API_KEY || env.ANTHROPIC_API_KEY || env.GEMINI_API_KEY || env.OPENAI_API_KEY;

  if (mode === 'plan' && !text) return { reply: 'Say or type what you need.', actions: [], provider: 'none' };

  const useMock = body?.mock || provider === 'mock' || !key || !providers[provider];
  if (useMock) {
    if (mode === 'brief') return { reply: mockBrief(body.day), actions: [{ tool: 'summarize_day', args: { summary: mockBrief(body.day) } }], provider: 'mock', mock: true };
    return { ...mockPlan(text, { now, recent, userName }), provider: 'mock' };
  }

  const system = buildSystemPrompt({ now, timezone, recent, userName, mode, day: body.day });
  const args = {
    key,
    model: env.LLM_MODEL || DEFAULT_MODELS[provider],
    baseUrl: env.LLM_BASE_URL ? env.LLM_BASE_URL.replace(/\/+$/, '') : undefined,
    system,
    text: mode === 'brief' ? text || 'Give me my daily brief.' : text,
    forceTool: mode === 'brief' ? 'summarize_day' : null,
  };

  // Try the primary model, then fall back through LLM_FALLBACK_MODELS when a model is overloaded (503/429).
  const chain = [args.model, ...(env.LLM_FALLBACK_MODELS || DEFAULT_FALLBACKS[provider] || '').split(',').map((x) => x.trim()).filter((x) => x && x !== args.model)];
  TIMEOUT_MS = Number(env.LLM_TIMEOUT_MS) || 5000;
  let out;
  let lastErr;
  const live = chain.filter((m) => (cooldown.get(m) || 0) < Date.now());
  for (const model of live.length ? live : chain) {
    try {
      out = await providers[provider]({ ...args, model });
      args.model = model;
      break;
    } catch (e) {
      lastErr = e;
      cooldown.set(model, Date.now() + 60000);
      console.warn(`[agent] ${model} failed: ${e.name === 'AbortError' ? 'timeout' : e.message.slice(0, 80)}`);
    }
  }
  if (!out) {
    // Every model failed or timed out: still give the user a plan from the on-device planner.
    console.warn('[agent] all models failed, using offline planner:', lastErr?.message);
    if (mode === 'brief') return { reply: mockBrief(body.day), actions: [{ tool: 'summarize_day', args: { summary: mockBrief(body.day) } }], provider: 'mock', mock: true, fallback: true };
    return { ...mockPlan(text, { now, recent, userName }), provider: 'mock', fallback: true };
  }

  const actions = out.calls.map(validateAction).filter(Boolean);
  const ask = actions.find((a) => a.tool === 'ask_user');
  const reply =
    ask?.args.question ||
    out.reply ||
    (actions.length ? (actions.length === 1 ? 'Got it, 1 thing.' : `Got it, ${actions.length} things.`) : "I'm not sure what to do with that.");
  return { reply, actions: ask ? [ask] : actions, provider, model: args.model };
}
