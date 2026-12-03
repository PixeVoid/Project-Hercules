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

## Deploy
Import the repo into Vercel and set `LLM_PROVIDER` and `LLM_API_KEY` in its environment variables. `api/agent.js` becomes the serverless function.

## Tools
create_reminder, add_task, add_to_list, draft_email, add_calendar_event, update_item (follow-ups), send_message, set_timer, open_maps, ask_user, summarize_day.
