// Runs every command in docs/dataset/commands.json through the real planner
// (shared/agentCore.js) and scores the result.
//   node scripts/eval-dataset.js          -> LLM planner (reads LLM_* from .env / environment)
//   node scripts/eval-dataset.js --mock   -> on-device rule-based fallback planner
// Writes docs/dataset/results-<provider>.json and prints a summary.
import fs from 'node:fs';
import { plan } from '../shared/agentCore.js';

const root = new URL('..', import.meta.url).pathname;
const env = { ...process.env };
if (fs.existsSync(root + '.env')) {
  for (const line of fs.readFileSync(root + '.env', 'utf8').split('\n')) {
    const i = line.indexOf('=');
    if (i > 0 && !line.trim().startsWith('#') && !env[line.slice(0, i).trim()]) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}
const mock = process.argv.includes('--mock');
const data = JSON.parse(fs.readFileSync(root + 'docs/dataset/commands.json', 'utf8'));
const NOW = data.reference_now.split(' ')[0];

const alts = (s) => String(s).toLowerCase().split('|');
const DATE = new Set(['datetime', 'start', 'end']);
const EXACT = new Set(['list_name', 'priority', 'channel', 'item_type']);

function check(field, want, got) {
  if (got === undefined || got === null) return false;
  if (DATE.has(field)) return Date.parse(want) === Date.parse(got);
  if (field === 'due') return String(got).slice(0, 10) === String(want).slice(0, 10);
  if (EXACT.has(field)) return alts(want).includes(String(got).toLowerCase().trim());
  if (typeof want === 'number') return Number(got) === want;
  if (field === 'items') {
    const g = (Array.isArray(got) ? got : [got]).map((x) => String(x).toLowerCase());
    return want.every((w) => g.some((x) => x.includes(w.toLowerCase())));
  }
  if (typeof want === 'object') return Object.entries(want).every(([k, v]) => check(k, v, got[k]));
  return alts(want).some((k) => String(got).toLowerCase().includes(k));
}

const matches = (exp, act) => exp.tool === act.tool && Object.entries(exp.args).every(([k, v]) => check(k, v, act.args?.[k]));

function score(tc, actions) {
  const want = [...tc.expected_tools].sort().join(',');
  const got = actions.map((a) => a.tool).sort().join(',');
  const intent = want === got;
  const used = new Set();
  const argsOk =
    intent &&
    tc.expected.every((e) => {
      const i = actions.findIndex((a, j) => !used.has(j) && matches(e, a));
      if (i < 0) return false;
      used.add(i);
      return true;
    });
  return { intent, pass: argsOk };
}

// --only TC45,TC47 re-runs just those ids and merges them into the last results file.
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > 0 ? new Set(process.argv[onlyArg + 1].split(',')) : null;
const outFile = (p) => root + `docs/dataset/results-${p}.json`;
const prevFile = only && outFile(mock ? 'mock' : (env.LLM_PROVIDER || 'anthropic').toLowerCase());
const results = only && fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, 'utf8')).results : [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const tc of data.commands) {
  if (only && !only.has(tc.id)) continue;
  let t0 = Date.now();
  let out;
  for (let attempt = 0; attempt < 4; attempt++) {
    t0 = Date.now();
    try {
      out = await plan({ text: tc.command, now: NOW, timezone: data.timezone, recent: tc.recent, userName: 'Ankit', mock }, env);
      break;
    } catch (e) {
      out = { reply: 'ERROR: ' + e.message, actions: [], provider: 'error' };
      if (!/quota|rate|429/i.test(e.message)) break;
      await wait(30000); // free-tier rate limit: wait and retry
    }
  }
  const ms = Date.now() - t0;
  const s = score(tc, out.actions || []);
  const at = results.findIndex((r) => r.id === tc.id);
  if (at >= 0) results.splice(at, 1);
  results.push({ id: tc.id, command: tc.command, language: tc.language, category: tc.category, expected_tools: tc.expected_tools, actual: out.actions, reply: out.reply, provider: out.provider, ms, ...s });
  console.log(`${s.pass ? 'PASS' : s.intent ? 'ARGS' : 'FAIL'} ${tc.id} ${ms}ms ${tc.command}  ->  ${(out.actions || []).map((a) => a.tool).join(', ') || '(no tool)'}`);
  if (!mock) await wait(4500); // stay under ~15 requests/minute
}

const provider = mock ? 'mock' : results.find((r) => r.provider !== 'error')?.provider || 'error';
results.sort((a, b) => a.id.localeCompare(b.id));
const by = (k) => Object.entries(results.reduce((m, r) => ((m[r[k]] ||= { n: 0, intent: 0, pass: 0 }), m[r[k]].n++, (m[r[k]].intent += r.intent), (m[r[k]].pass += r.pass), m), {}));
const summary = {
  provider,
  model: mock ? 'rule-based (shared/mock.js)' : env.LLM_MODEL || 'default',
  run_at: new Date().toISOString(),
  total: results.length,
  intent_correct: results.filter((r) => r.intent).length,
  fully_correct: results.filter((r) => r.pass).length,
  avg_ms: Math.round(results.reduce((a, r) => a + r.ms, 0) / results.length),
  by_category: Object.fromEntries(by('category')),
  by_language: Object.fromEntries(by('language')),
};
fs.writeFileSync(root + `docs/dataset/results-${provider}.json`, JSON.stringify({ summary, results }, null, 1));
console.log('\n' + JSON.stringify(summary, null, 1));
