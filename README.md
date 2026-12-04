# Talk-to-Do

Say what you need in one breath. An AI agent splits it into actions, shows you the plan, and runs it on your phone. No app store, just an installable PWA.

## How it works
Speech (Web Speech API) → `/api/agent` (LLM with tool calling, key stays server-side) → plan card (you approve or edit) → on-device executor (IndexedDB, notifications, mailto, .ics, wa.me, Maps) → timeline with undo.

If there's no API key, the network fails, or you use `?mock=1`, a rule-based planner on the device takes over.

## Run locally
```bash
npm i
cp .env.example .env   # set LLM_PROVIDER + LLM_API_KEY (optional)
npm run dev            # or: npm run build && npx vite preview --host
```
Tests: `node scripts/test-mock.js`, `node scripts/test-providers.js`.

## Deploy to Vercel
1. Push the repo to GitHub, then in Vercel choose **Add New → Project** and import it. Framework preset: Vite (build `npm run build`, output `dist`; `vercel.json` already sets this).
2. Add environment variables (Production + Preview): `LLM_PROVIDER=gemini`, `LLM_API_KEY=<your key>`, optional `LLM_MODEL=gemini-3.8-flash`, `LLM_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-3.1-flash-lite`, `LLM_TIMEOUT_MS=5000`, `USER_NAME=<your name>`. For fast chat replies add `LING_API_KEY=<your Ling key>` (optional `LING_MODEL=Ling-3.0-flash`, `LING_MODE=chat`, `LING_TIMEOUT_MS=4000`).
3. Deploy. `api/agent.js` runs as a serverless function (30s max); the key never reaches the browser.
4. Open the HTTPS URL on Android Chrome and use "Install app" / "Add to Home screen".

`.npmrc` sets `ignore-scripts=true` so a dependency's postinstall step can't break the Vercel build.

## Tools
create_reminder, add_task, add_to_list, draft_email, add_calendar_event, update_item (follow-ups), send_message, set_timer, open_maps, ask_user, summarize_day.
