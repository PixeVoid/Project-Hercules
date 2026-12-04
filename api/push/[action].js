// Vercel serverless route: /api/push/<action> (config, subscribe, unsubscribe, schedule, cancel, snooze, test, fire)
import { handlePush } from '../../shared/pushInfra.js';

// Raw body is needed to verify QStash signatures.
export const config = { api: { bodyParser: false } };

async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  const action = req.query?.action || new URL(req.url, 'http://x').pathname.split('/').pop();
  const rawBody = req.method === 'POST' ? await readRaw(req) : '';
  const out = await handlePush(action, { method: req.method, rawBody, headers: req.headers });
  res.setHeader('cache-control', 'no-store');
  res.status(out.status).json(out.json);
}
