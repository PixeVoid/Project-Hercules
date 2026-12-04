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

## Notifications that arrive when the app is closed

Reminders, calendar events (15 minutes before), timers and email follow-ups ("Did you send it?") are real Web Push
notifications: a title with the exact reminder, the time in the body, the app icon and badge, vibration, and
**Done** / **Snooze 10 min** buttons that work from the banner. Tapping opens the app.

How it works: the phone subscribes to push (VAPID). Each item is saved in **Upstash Redis** and a delayed message is
queued with **Upstash QStash**; at the due time QStash calls `/api/push/fire`, which sends the push with `web-push`.
Editing, deleting, completing or snoozing an item invalidates the queued message, so stale ones do nothing.

### Setup (all free tiers)
1. Generate VAPID keys once: `npm run vapid` (copy both keys).
2. Create an Upstash Redis database (console.upstash.com, or Vercel -> Storage -> Upstash). Copy the REST URL and token.
3. In Upstash -> QStash copy `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`.
4. In Vercel -> Settings -> Environment Variables add: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:you@example.com`),
   `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`.
   Set `PUBLIC_BASE_URL` to your production URL if you use a custom domain. Redeploy.
5. On the phone: open the site in Chrome, install it, open Settings -> Notifications -> **Enable**, then **Test**.

### Limits
- QStash free plan: about 500-1000 messages/day and delays up to 7 days (longer reminders re-queue themselves every 6 days). Each reminder costs one message, snoozes cost one more.
- Locally (`npm run dev`) the scheduler is in memory: it only fires while the dev server runs.
- iPhone needs iOS 16.4+ and the app added to the Home Screen. Android Chrome works in the browser too, but the installed app is more reliable.
- Push needs HTTPS (or localhost). Force-stopping the app or "battery optimization" can delay delivery on some Android phones.
- Anyone who knows a device id could schedule pushes to that device; ids are random 122-bit UUIDs and never shown.

## Tools
create_reminder, add_task, add_to_list, draft_email, add_calendar_event, update_item (follow-ups), send_message, set_timer, open_maps, ask_user, summarize_day.
