// Ling provider tests against a local stub speaking its OpenAI-style wire format. No real key needed.
import http from 'node:http';
import { plan } from '../shared/agentCore.js';

let last;
let mode = 'ok';
const server = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    last = { url: req.url, auth: req.headers.authorization, body: JSON.parse(b) };
    if (mode === 'hang') return; // never answers
    res.setHeader('content-type', 'application/json');
    if (mode === '429') {
      res.statusCode = 429;
      return res.end(JSON.stringify({ error: { message: 'Rate limit reached for requests' } }));
    }
    if (last.body.tools && mode === 'tools')
      return res.end(JSON.stringify({ choices: [{ message: { content: '', tool_calls: [{ function: { name: 'add_to_list', arguments: JSON.stringify({ list_name: 'Groceries', items: ['milk'] }) } }] } }] }));
    res.end(JSON.stringify({ choices: [{ message: { content: 'Hey! I am doing great. Want a reminder set?' } }] }));
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const body = { text: 'how are you', now: '2026-12-03T15:00:00+05:30', timezone: 'Asia/Kolkata' };
const env = { LING_API_KEY: 'test-key', LING_BASE_URL: base, LING_TIMEOUT_MS: '800' };
let fail = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', name, extra);
};

// 1. chit-chat goes to Ling, no tools, thinking disabled, bearer auth, correct path
let r = await plan(body, env);
check('chat uses Ling', r.provider === 'ling' && r.actions.length === 0 && /doing great/.test(r.reply), r.model);
check('chat request shape', last.url === '/v1/chat/completions' && last.auth === 'Bearer test-key' && last.body.thinking.type === 'disabled' && !last.body.tools && last.body.model === 'Ling-3.0-flash');

// 2. a command does NOT go to Ling in chat mode (falls to the planner; here the offline one, no Gemini key)
last = null;
r = await plan({ ...body, text: 'add milk to groceries' }, env);
check('command skips Ling in chat mode', r.provider === 'mock' && r.actions[0]?.tool === 'add_to_list' && last === null);

// 3. agent mode: Ling plans tools, validated
r = await plan({ ...body, text: 'add milk to groceries' }, { ...env, LING_MODE: 'agent' }) ;
mode = 'tools';
r = await plan({ ...body, text: 'add milk to groceries' }, { ...env, LING_MODE: 'agent' });
check('agent mode tool call', r.provider === 'ling' && r.actions[0]?.args.list_name === 'groceries' && !('tool_choice' in last.body));

// 4. 429 and hang fall back to the offline planner within the timeout
mode = '429';
r = await plan({ ...body, text: 'hello there' }, { ...env, LING_API_KEY: 'k2', LING_MODEL: 'Ling-x1' });
check('429 falls back', r.provider === 'mock' && r.reply.length > 0);
mode = 'hang';
const t = Date.now();
r = await plan({ ...body, text: 'hi friend' }, { ...env, LING_MODEL: 'Ling-x2' });
check('hang falls back fast', r.provider === 'mock' && Date.now() - t < 2500, `${Date.now() - t}ms`);

// 5. no key: Ling is never contacted
mode = 'ok';
last = null;
r = await plan(body, { LING_BASE_URL: base });
check('no key, no Ling call', last === null && r.provider === 'mock');
server.close();
process.exit(fail);
