// Verifies each provider adapter against a local stub that speaks its wire format.
import http from 'node:http';
import { plan } from '../shared/agentCore.js';

const calls = [
  { name: 'create_reminder', args: { text: 'Pay rent', datetime: '2026-12-04T10:00:00+05:30' } },
  { name: 'add_to_list', args: { list_name: 'Groceries', items: ['milk', 'eggs'] } },
  { name: 'bogus_tool', args: {} },
  { name: 'add_task', args: { title: 'x', due: 'not a date', priority: 'urgent' } },
];
let seen;
const server = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    seen = { url: req.url, headers: req.headers, body: JSON.parse(b) };
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/v1/messages'))
      return res.end(JSON.stringify({ content: [{ type: 'text', text: 'Got it, 2 things.' }, ...calls.map((c) => ({ type: 'tool_use', name: c.name, input: c.args }))] }));
    if (req.url.includes(':generateContent'))
      return res.end(JSON.stringify({ candidates: [{ content: { parts: calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) } }] }));
    return res.end(JSON.stringify({ choices: [{ message: { content: null, tool_calls: calls.map((c) => ({ function: { name: c.name, arguments: JSON.stringify(c.args) } })) } }] }));
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const body = { text: 'test', now: '2026-12-03T15:00:00+05:30', timezone: 'Asia/Kolkata' };
let fail = 0;
for (const p of ['anthropic', 'gemini', 'openai']) {
  const out = await plan(body, { LLM_PROVIDER: p, LLM_API_KEY: 'k', LLM_BASE_URL: base });
  const ok = out.actions.length === 3 && out.actions[1].args.list_name === 'groceries' && !out.actions[2].args.due && !out.actions[2].args.priority;
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', p, seen.url, JSON.stringify(out.actions.map((a) => a.tool)), out.reply);
}
const brief = await plan({ ...body, mode: 'brief', day: {} }, { LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'k', LLM_BASE_URL: base });
console.log(seen.body.tool_choice.name === 'summarize_day' ? 'PASS' : 'FAIL', 'brief forces summarize_day');
server.close();
process.exit(fail);
