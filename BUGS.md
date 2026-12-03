# Known issues / not yet verified

- The live LLM call hasn't been tested with a real key (adapters are only tested against stub servers in `scripts/test-providers.js`).
- Gemini default model is `gemini-flash-latest`. Set `LLM_MODEL` if your key needs a specific version.
- Reminders only fire while the app is open or in the background (setTimeout plus a 30s sweep). Fully closed-app delivery needs Web Push (N4).
- Service worker, offline shell and install still need checking on a real Android phone.
- Only one link (email/message/maps/calendar) opens automatically after Approve. The rest have buttons on the result card.
- iOS Safari has no Web Speech API, so it falls back to typing.
- JS bundle is ~555 KB (framer-motion + dexie). It could be code-split.
