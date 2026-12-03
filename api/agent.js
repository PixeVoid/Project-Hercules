// Vercel serverless function: POST /api/agent
// The LLM key lives only here (Vercel env LLM_API_KEY), never in the client bundle.
import { plan } from '../shared/agentCore.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const result = await plan(body);
    res.setHeader('cache-control', 'no-store');
    return res.status(200).json(result);
  } catch (e) {
    console.error('[agent]', e.message);
    return res.status(502).json({ error: 'The assistant is unavailable right now.', detail: e.message });
  }
}
