// Tiny check that your Ling key works. Usage: node scripts/ling-check.js
// Reads LING_API_KEY (and optional LING_MODEL / LING_BASE_URL) from .env or the environment. Never prints the key.
import { readFileSync, existsSync } from 'node:fs';

const env = { ...process.env };
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split('\n')) {
  const i = l.indexOf('=');
  if (i > 0 && !l.startsWith('#') && env[l.slice(0, i)] === undefined) env[l.slice(0, i)] = l.slice(i + 1).trim();
}
const key = env.LING_API_KEY;
if (!key) {
  console.error('LING_API_KEY is not set. Add it to .env (see .env.example) and run again.');
  process.exit(1);
}
const base = (env.LING_BASE_URL || 'https://api.ant-ling.com').replace(/\/+$/, '');
const model = env.LING_MODEL || 'Ling-3.0-flash';

async function call(body) {
  const t = Date.now();
  const r = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, thinking: { type: 'disabled' }, temperature: 0.3, ...body }),
  });
  const data = await r.json().catch(() => ({}));
  return { ms: Date.now() - t, status: r.status, data };
}

console.log(`Model: ${model}`);
const chat = await call({ messages: [{ role: 'user', content: 'Say hello in one short sentence.' }], max_tokens: 60 });
if (chat.status !== 200) {
  console.error(`Chat FAILED (HTTP ${chat.status}):`, chat.data?.error?.message || JSON.stringify(chat.data).slice(0, 200));
  process.exit(1);
}
console.log(`Chat OK in ${chat.ms}ms: ${chat.data.choices?.[0]?.message?.content?.trim()}`);

const tool = await call({
  messages: [{ role: 'user', content: 'Add milk and eggs to my groceries list.' }],
  tools: [{ type: 'function', function: { name: 'add_to_list', description: 'Add items to a named list.', parameters: { type: 'object', properties: { list_name: { type: 'string' }, items: { type: 'array', items: { type: 'string' } } }, required: ['list_name', 'items'] } } }],
  max_tokens: 120,
});
const calls = tool.data.choices?.[0]?.message?.tool_calls;
console.log(calls?.length ? `Tool calling OK in ${tool.ms}ms: ${calls[0].function.name}(${calls[0].function.arguments})` : `Tool calling: no tool call returned (HTTP ${tool.status}). Keep LING_MODE=chat.`);
console.log('Done. If chat worked, Ling is ready: restart the dev server.');
