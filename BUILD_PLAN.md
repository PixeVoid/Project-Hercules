# Talk-to-Do — 24h Build Plan

> **Theme:** Mobile AI · AI Personal Smartphone Assistant · "Users need intelligent task automation" · LLM, NLP, AI Agents
>
> **One-liner:** Say what you need in one breath. An AI agent splits it into actions, shows you the plan, and runs it on your phone. No app store, just an installable PWA.

**Hero demo command:** *"Remind me to pay rent Friday at 10am, email my landlord that it's coming, and add milk and eggs to groceries."*
→ 3 tool calls → plan card → Approve → reminder scheduled, email draft opens, list updated, timeline shows all three ✅

---

## Table of contents

1. [Features (MVP / Stretch / Nice-to-have)](#1-features)
2. [Architecture & stack](#2-architecture--stack)
3. [Data model](#3-data-model-indexeddb--dexie)
4. [Agent tool schemas](#4-agent-tool-schemas)
5. [System prompt](#5-system-prompt)
6. [Folder structure](#6-folder-structure)
7. [Hour-by-hour timeline](#7-hour-by-hour-timeline)
8. [Team split](#8-team-split)
9. [Phase checklists](#9-phase-checklists)
10. [Demo checklist](#10-demo-checklist)
11. [Submission checklist](#11-submission-checklist)
12. [Risks & fallbacks](#12-risks--fallbacks)
13. [Pitch / slide outline](#13-pitch--slide-outline)

---

## 1. Features

### 🟢 MVP (must ship, this is the demo)

| # | Feature | What it does | Owner |
|---|---------|--------------|-------|
| M1 | **Installable PWA** | Manifest, icons, service worker, works offline (app shell), "Add to Home Screen" | FE |
| M2 | **Voice input** | Big mic button → Web Speech API → live transcript. Text box fallback | Voice |
| M3 | **Agent planner** | `/api/agent` sends text + tool schemas to LLM, gets back structured tool calls | Agent |
| M4 | **Plan card (human-in-the-loop)** | Shows each proposed action with icon + params, user can **Approve all / remove / edit** before running | FE |
| M5 | **Tool: `create_reminder`** | Saves reminder, fires a notification at the right time | Voice |
| M6 | **Tool: `add_task`** | Adds a to-do with optional due date + priority | Agent |
| M7 | **Tool: `add_to_list`** | Adds items to named lists (groceries, packing…) | Agent |
| M8 | **Tool: `draft_email`** | LLM writes subject + body, opens `mailto:` link | Agent |
| M9 | **Tool: `add_calendar_event`** | Generates `.ics` file → opens in phone calendar | Agent |
| M10 | **Actions timeline** | Every executed action, with status (pending / done / failed) and time | FE |
| M11 | **Local persistence** | Tasks, lists, reminders, timeline saved in IndexedDB (Dexie) | FE |
| M12 | **Natural date parsing** | "Friday", "tomorrow 6pm", "in 2 hours" → ISO datetime (LLM gets current date + timezone in prompt) | Agent |

### 🟡 Stretch (do if MVP done by hour 13)

| # | Feature | What it does |
|---|---------|--------------|
| S1 | **Follow-up context** | "Move that to Saturday" / "actually make it 9am" — send last N actions to LLM, new tool `update_item` |
| S2 | **Today view / daily brief** | Tap "My day" → agent summarizes reminders, tasks, events; optional text-to-speech readout (`speechSynthesis`) |
| S3 | **Clarifying questions** | If info is missing ("email who?"), agent returns `ask_user` instead of guessing |
| S4 | **Tool: `send_message`** | Opens WhatsApp (`https://wa.me/?text=`) or SMS (`sms:`) with drafted text |
| S5 | **Tool: `set_timer`** | "Timer 10 minutes for pasta" — countdown UI + notification |
| S6 | **Tool: `web_lookup` / `open_maps`** | "Directions to nearest pharmacy" → opens Google Maps URL |
| S7 | **Edit / undo actions** | Undo any timeline entry (delete task, cancel reminder) |
| S8 | **Multilingual input** | Hindi / Hinglish voice → same actions (set `recognition.lang`, LLM handles it) |

### 🔵 Nice-to-have (only if you're flying)

| # | Feature |
|---|---------|
| N1 | Web Share Target: share text/screenshot from another app into Talk-to-Do → extract actions |
| N2 | Screenshot → actions (vision LLM reads a bill/ticket and suggests reminders) |
| N3 | Routines: "every weekday 8am tell me my top 3 tasks" saved as a rule |
| N4 | Real push via server (Web Push + VAPID) so reminders fire when app is fully closed |
| N5 | Google Calendar API sync instead of `.ics` |
| N6 | Wake word / continuous listening mode |
| N7 | Streaming plan (actions appear one by one as LLM generates) |
| N8 | Haptics (`navigator.vibrate`) + sound on action done |

---

## 2. Architecture & stack

```
┌──────────────────────── Phone (PWA) ────────────────────────┐
│                                                              │
│  🎤 Web Speech API ──► transcript ──► fetch /api/agent       │
│                                            │                 │
│  Plan Card ◄── tool_calls JSON ◄───────────┘                 │
│     │ Approve                                                │
│     ▼                                                        │
│  Tool Executor (client-side)                                 │
│   ├─ create_reminder → Dexie + setTimeout/SW → Notification  │
│   ├─ add_task / add_to_list → Dexie                          │
│   ├─ draft_email → mailto:                                   │
│   ├─ add_calendar_event → .ics Blob download                 │
│   └─ (stretch) send_message → wa.me / sms:                   │
│     │                                                        │
│     ▼                                                        │
│  Timeline (Dexie) ──► UI                                     │
│                                                              │
│  Service Worker: app-shell cache, notification click,        │
│  periodic reminder check                                     │
└──────────────────────────────────────────────────────────────┘
                         │ HTTPS
                         ▼
┌──────────── Vercel Serverless /api/agent ────────────┐
│  builds system prompt (date, tz, recent context)     │
│  calls LLM with tools[] ──► returns tool_calls only  │
│  API key lives here, never in the client             │
└──────────────────────────────────────────────────────┘
```

**Key design choice:** the LLM only **plans** (returns tool calls). The **phone executes** them. This keeps it fast, private, works without OAuth, and gives you the "human approves the plan" story judges like.

### Stack

| Layer | Choice | Why |
|-------|--------|-----|
| Build | **Vite + React (TS or JS)** | Fast setup, best PWA plugin |
| PWA | **vite-plugin-pwa** (Workbox) | Manifest + SW in ~10 lines of config |
| Styling | **Tailwind CSS** (+ optional shadcn/ui) | Fast, mobile-first |
| Animation | **Framer Motion** | Plan card / timeline animations |
| Storage | **Dexie.js** (IndexedDB) | Simple, works offline |
| Dates | **date-fns** or **chrono-node** | Formatting; chrono as fallback parser |
| Voice | **Web Speech API** (`webkitSpeechRecognition`) | Free, no key, works on Chrome/Android |
| TTS (stretch) | `speechSynthesis` | Free |
| Calendar | **ics** npm package (or hand-written string) | `.ics` file → native calendar |
| Backend | **Vercel serverless function** `/api/agent` | Hides API key, free tier |
| LLM | **Gemini Flash** (generous free tier) **or Claude Haiku/Sonnet** — any model with tool calling | Whichever you have credits for. Keep it swappable in one file |
| Deploy | **Vercel** | Push to GitHub → live HTTPS URL (PWA needs HTTPS) |

---

## 3. Data model (IndexedDB / Dexie)

```js
// src/db.js
import Dexie from 'dexie';
export const db = new Dexie('talktodo');
db.version(1).stores({
  tasks:     '++id, title, due, priority, done, createdAt',
  lists:     '++id, listName, item, done, createdAt',
  reminders: '++id, text, at, fired, createdAt',
  events:    '++id, title, start, end, location, createdAt',
  timeline:  '++id, runId, tool, status, createdAt', // status: planned|done|failed|undone
  runs:      '++id, transcript, createdAt'           // one per voice command
});
```

Each timeline row also stores `args` (the tool input) and `result` (e.g. created item id) so you can show details and undo.

---

## 4. Agent tool schemas

Generic JSON Schema format. Works with Claude (`input_schema`), Gemini (`parameters`) and OpenAI-style (`parameters`). Keep these in one file: `shared/tools.js`.

```json
[
  {
    "name": "create_reminder",
    "description": "Schedule a reminder notification on the user's phone at a specific time.",
    "parameters": {
      "type": "object",
      "properties": {
        "text":     { "type": "string", "description": "What to remind the user about, short." },
        "datetime": { "type": "string", "description": "ISO 8601 with timezone offset, e.g. 2026-12-05T10:00:00+05:30" }
      },
      "required": ["text", "datetime"]
    }
  },
  {
    "name": "add_task",
    "description": "Add a to-do item to the user's task list.",
    "parameters": {
      "type": "object",
      "properties": {
        "title":    { "type": "string" },
        "due":      { "type": "string", "description": "Optional ISO 8601 date or datetime." },
        "priority": { "type": "string", "enum": ["low", "medium", "high"] }
      },
      "required": ["title"]
    }
  },
  {
    "name": "add_to_list",
    "description": "Add one or more items to a named list such as groceries or packing.",
    "parameters": {
      "type": "object",
      "properties": {
        "list_name": { "type": "string", "description": "Lowercase list name, e.g. 'groceries'." },
        "items":     { "type": "array", "items": { "type": "string" }, "minItems": 1 }
      },
      "required": ["list_name", "items"]
    }
  },
  {
    "name": "draft_email",
    "description": "Write an email draft for the user to review and send from their mail app.",
    "parameters": {
      "type": "object",
      "properties": {
        "to":      { "type": "string", "description": "Email address if known, else the person's name or role (e.g. 'landlord')." },
        "subject": { "type": "string" },
        "body":    { "type": "string", "description": "Polite, concise email body, signed as the user." }
      },
      "required": ["to", "subject", "body"]
    }
  },
  {
    "name": "add_calendar_event",
    "description": "Create a calendar event the user can add to their phone calendar.",
    "parameters": {
      "type": "object",
      "properties": {
        "title":    { "type": "string" },
        "start":    { "type": "string", "description": "ISO 8601 with offset." },
        "end":      { "type": "string", "description": "ISO 8601 with offset. Default start + 1 hour." },
        "location": { "type": "string" },
        "notes":    { "type": "string" }
      },
      "required": ["title", "start"]
    }
  }
]
```

### Stretch tools

```json
[
  {
    "name": "update_item",
    "description": "Change a previously created reminder, task, list item or event. Use for follow-ups like 'move that to Saturday'.",
    "parameters": {
      "type": "object",
      "properties": {
        "item_type": { "type": "string", "enum": ["reminder", "task", "list_item", "event"] },
        "item_id":   { "type": "integer", "description": "Id from the recent context." },
        "changes":   { "type": "object", "description": "Only the fields to change, e.g. {\"datetime\": \"...\"}" }
      },
      "required": ["item_type", "item_id", "changes"]
    }
  },
  {
    "name": "send_message",
    "description": "Draft a WhatsApp or SMS message for the user to send.",
    "parameters": {
      "type": "object",
      "properties": {
        "channel": { "type": "string", "enum": ["whatsapp", "sms"] },
        "to":      { "type": "string", "description": "Phone number if known, else name." },
        "text":    { "type": "string" }
      },
      "required": ["channel", "text"]
    }
  },
  {
    "name": "set_timer",
    "description": "Start a countdown timer.",
    "parameters": {
      "type": "object",
      "properties": {
        "minutes": { "type": "number" },
        "label":   { "type": "string" }
      },
      "required": ["minutes"]
    }
  },
  {
    "name": "open_maps",
    "description": "Open a map search or directions.",
    "parameters": {
      "type": "object",
      "properties": { "query": { "type": "string" } },
      "required": ["query"]
    }
  },
  {
    "name": "ask_user",
    "description": "Ask ONE short clarifying question when a required detail is missing and cannot be reasonably guessed.",
    "parameters": {
      "type": "object",
      "properties": { "question": { "type": "string" } },
      "required": ["question"]
    }
  },
  {
    "name": "summarize_day",
    "description": "Give the user a spoken-style summary of their day from the provided data.",
    "parameters": {
      "type": "object",
      "properties": { "summary": { "type": "string" } },
      "required": ["summary"]
    }
  }
]
```

### `/api/agent` contract

```http
POST /api/agent
{
  "text": "remind me to pay rent friday...",
  "now": "2026-12-03T14:05:00+05:30",
  "timezone": "Asia/Kolkata",
  "recent": [ { "id": 12, "type": "reminder", "text": "pay rent", "datetime": "..." } ]   // stretch S1
}

200 OK
{
  "reply": "Got it, 3 things.",            // short line to show/speak
  "actions": [
    { "tool": "create_reminder", "args": { "text": "Pay rent", "datetime": "2026-12-05T10:00:00+05:30" } },
    { "tool": "draft_email",     "args": { "to": "landlord", "subject": "Rent for December", "body": "..." } },
    { "tool": "add_to_list",     "args": { "list_name": "groceries", "items": ["milk", "eggs"] } }
  ]
}
```

Server-side: validate every action against the schema (e.g. with **zod** or a hand check). Drop unknown tools. If the LLM returns zero actions, return `reply` only.

---

## 5. System prompt

```text
You are Talk-to-Do, a phone assistant that turns what the user says into actions.

Current date/time: {{now}} ({{timezone}}).

Rules:
- Split the request into separate actions. Call one tool per action.
- Convert relative times ("Friday", "tomorrow evening", "in 2 hours") into ISO 8601 with the user's offset.
  Defaults: morning=09:00, afternoon=14:00, evening=18:00, night=21:00. A date with no time = 09:00.
- If a day is in the past this week, use next week.
- Emails: short, polite, signed "– {{userName}}". Never invent email addresses; put the name/role in "to".
- Only use the tools provided. Never answer with plain text when a tool fits.
- If a required detail is truly missing, call ask_user with ONE question.
- Recent items (for "that", "it", "move it"): {{recent}}
```

---

## 6. Folder structure

```
talk-to-do/
├─ api/
│  └─ agent.js            # Vercel serverless function (LLM call)
├─ shared/
│  └─ tools.js            # tool schemas (used by api + client)
├─ public/
│  ├─ icons/ (192, 512, maskable)
│  └─ favicon.svg
├─ src/
│  ├─ main.jsx
│  ├─ App.jsx
│  ├─ db.js               # Dexie
│  ├─ agent.js            # fetch /api/agent
│  ├─ executor.js         # runs each tool client-side
│  ├─ tools/
│  │  ├─ reminder.js
│  │  ├─ task.js
│  │  ├─ list.js
│  │  ├─ email.js
│  │  └─ calendar.js      # .ics builder
│  ├─ hooks/
│  │  ├─ useSpeech.js
│  │  └─ useReminders.js  # schedules notifications
│  ├─ components/
│  │  ├─ MicButton.jsx
│  │  ├─ PlanCard.jsx
│  │  ├─ ActionRow.jsx
│  │  ├─ Timeline.jsx
│  │  ├─ TodayView.jsx
│  │  ├─ ListsView.jsx
│  │  └─ EmptyState.jsx   # example commands
│  └─ sw-extra.js         # notificationclick, etc.
├─ vite.config.js         # VitePWA config
├─ .env.example           # LLM_API_KEY=
└─ README.md
```

---

## 7. Hour-by-hour timeline

| Hours | Phase | Goal at end of phase |
|-------|-------|----------------------|
| **0–2** | Setup | Live HTTPS URL on Vercel, installable PWA shell, screens stubbed |
| **2–7** | Agent core | Typed command → real tool calls → plan card → Approve → items saved |
| **7–11** | Voice + execution | Mic works, reminders fire, `.ics` + `mailto` work, timeline live. **MVP DONE** 🎯 |
| **11–13** | Break / sleep | Rest. Seriously. Bugs look easier after sleep |
| **13–18** | Stretch features | Follow-ups, Today view, clarifying questions, offline polish |
| **18–21** | UI polish | Animations, dark mode, empty state, icons, splash |
| **21–24** | Demo prep | Freeze features, sample data, backup video, slides, rehearse ×3 |

🛑 **Feature freeze at hour 21.** After that: bug fixes and demo only.

---

## 8. Team split

### 3 people

| Role | Owns | Phases |
|------|------|--------|
| **A: Frontend + PWA** | Vite/PWA setup, layout, PlanCard, Timeline, Lists/Today views, Dexie, polish, dark mode | 0–2 lead, 2–21 UI |
| **B: Agent + tools** | `/api/agent`, LLM integration, tool schemas, system prompt, validation, executor, email/calendar tools, follow-up context | 2–18 lead |
| **C: Voice + notifications + demo** | `useSpeech`, mic UX, reminder scheduling, SW notifications, TTS, testing on real phones, slides, video, script | 7–11 lead, 21–24 lead |

### 2 people
- **A:** Frontend + PWA + voice
- **B:** Agent + tools + notifications. Both do demo prep at hour 21.

### Solo
Follow the timeline top-down. Skip all stretch except S1 (follow-ups) and S2 (Today view).

### Sync points (5 min stand-ups)
- **Hour 2:** URL live? Everyone can run locally?
- **Hour 7:** Typed command → plan → saved end-to-end?
- **Hour 11:** MVP demo run-through on a real phone.
- **Hour 18:** What's cut? Lock the stretch list.
- **Hour 21:** Feature freeze.

---

## 9. Phase checklists

### Phase 0 — Setup (hours 0–2)

- [ ] Create GitHub repo, add all teammates
- [ ] `npm create vite@latest talk-to-do -- --template react`
- [ ] Install: `tailwindcss`, `vite-plugin-pwa`, `dexie`, `dexie-react-hooks`, `date-fns`, `framer-motion`
- [ ] Configure Tailwind, mobile-first base styles (`max-w-md mx-auto`)
- [ ] Configure `VitePWA` (`registerType: 'autoUpdate'`, manifest name/short_name/theme_color/display: `standalone`)
- [ ] Make icons: 192, 512, maskable 512 (use a PWA asset generator)
- [ ] Connect repo to Vercel, first deploy, confirm HTTPS URL
- [ ] Open URL on Android Chrome → "Install app" works
- [ ] Get LLM API key, add `LLM_API_KEY` to Vercel env + local `.env`
- [ ] Stub screens: Home (mic + input), Plan card, Timeline, Lists, Today
- [ ] Bottom nav: Home · Lists · Today · Timeline
- [ ] `.env` in `.gitignore` ✅

### Phase 1 — Agent core (hours 2–7)

- [ ] Write `shared/tools.js` with the 5 MVP schemas
- [ ] Write `api/agent.js`: read body, build system prompt with `now` + `timezone`, call LLM with tools
- [ ] Parse LLM tool calls → `{ tool, args }[]`
- [ ] Validate args (required fields, ISO dates parse); drop invalid
- [ ] Return `{ reply, actions }`; handle LLM errors with a 500 + friendly message
- [ ] Test with curl / REST client on 10 sample commands (see test set below)
- [ ] Client `agent.js`: POST text + `new Date().toISOString()` + `Intl.DateTimeFormat().resolvedOptions().timeZone`
- [ ] `db.js` Dexie schema
- [ ] `executor.js`: switch on tool name → call tool module → write timeline row (`done` / `failed`)
- [ ] `add_task` → Dexie
- [ ] `add_to_list` → Dexie (one row per item)
- [ ] `draft_email` → build `mailto:?subject=&body=` (URL-encode!), open on tap
- [ ] `add_calendar_event` → build `.ics` string → Blob → download/open
- [ ] `create_reminder` → Dexie (firing comes in phase 2)
- [ ] PlanCard: list actions with icon, human-readable summary, remove (✕) per action, **Approve** button
- [ ] Loading state while agent thinks ("Thinking…" shimmer)
- [ ] Text input works end-to-end ✅

**Test commands (use these all day):**
- [ ] "Remind me to pay rent Friday at 10am, email my landlord, add milk to groceries"
- [ ] "Add eggs, bread and butter to my grocery list"
- [ ] "Meeting with Riya tomorrow 4pm at Starbucks"
- [ ] "Remind me in 2 minutes to drink water"
- [ ] "Email my professor that I'll miss class Monday because I'm sick"
- [ ] "I need to finish the report by Thursday, it's urgent"
- [ ] "Pack charger, passport and headphones for the trip"
- [ ] "Call mom tonight" (should become reminder/task)
- [ ] Hinglish: "kal subah 8 baje gym yaad dilana"
- [ ] Nonsense / chit-chat: "how are you" → no actions, friendly reply

### Phase 2 — Voice + execution (hours 7–11)

- [ ] `useSpeech` hook: start/stop, `interimResults: true`, show live transcript
- [ ] Feature-detect: hide mic and show text-only if unsupported
- [ ] Auto-send on speech end (with 1s "edit?" window) or tap to send
- [ ] Mic button states: idle / listening (pulse) / thinking / done
- [ ] Ask Notification permission on first Approve that includes a reminder (not on load)
- [ ] `useReminders`: on load + every 30s, check Dexie for due reminders → `registration.showNotification()` → mark `fired`
- [ ] `setTimeout` for reminders due within the session (precise timing for demo)
- [ ] SW `notificationclick` → focus/open app
- [ ] Timeline view: grouped by run (transcript as header), each action with status chip + time
- [ ] Lists view: lists with checkable items
- [ ] Tasks shown in Today view with due + priority
- [ ] Test the full hero command on a **real Android phone** with the installed PWA
- [ ] **MVP freeze checkpoint:** hero demo works 3 times in a row ✅
- [ ] Commit + tag `v-mvp`, deploy

### Phase 3 — Break (hours 11–13)

- [ ] Push all code, deploy, make sure prod works
- [ ] Write down known bugs in a `BUGS.md`
- [ ] Sleep / eat / walk

### Phase 4 — Stretch features (hours 13–18)

- [ ] **S1 Follow-ups:** send last 5 created items as `recent`; add `update_item` tool; executor updates Dexie + reschedules reminder
- [ ] Test: "remind me to call mom at 6" → "make it 7" → reminder moves
- [ ] **S2 Today view:** "My day" button → send today's data → `summarize_day` → show card + read aloud with `speechSynthesis`
- [ ] **S3 Clarify:** handle `ask_user` → show question as chat bubble, next voice input answers it
- [ ] **S4 send_message:** WhatsApp/SMS deep links
- [ ] **S5 set_timer:** countdown chip + notification at 0
- [ ] **S7 Undo:** swipe/✕ on timeline entry → reverses the action
- [ ] Offline: app shell loads with airplane mode; show "offline, can't reach agent" banner; Lists/Today still work
- [ ] Rate-limit/error handling: retry once, then friendly error in timeline
- [ ] Deploy + re-test hero demo

### Phase 5 — UI polish (hours 18–21)

- [ ] Empty state: 4 tappable example commands ("Try: …")
- [ ] Plan card animation (actions slide in one by one)
- [ ] Action icons per tool (⏰ ✅ 🛒 ✉️ 📅)
- [ ] Success animation / haptic (`navigator.vibrate(30)`) on Approve
- [ ] Dark mode (`prefers-color-scheme` + toggle)
- [ ] Safe-area padding for notches (`env(safe-area-inset-*)`)
- [ ] Splash / theme color matches brand
- [ ] Lighthouse PWA audit: installable ✅, no console errors
- [ ] Remove debug logs, check no API key in client bundle
- [ ] 🛑 **Feature freeze** at hour 21

### Phase 6 — Demo prep (hours 21–24)

- [ ] Seed script / button: fill sample lists, tasks, timeline so screens aren't empty
- [ ] Reset button to clear data before live demo
- [ ] Record backup demo video (screen record on phone, 60–90s)
- [ ] Build slides (see §13)
- [ ] Write README (see submission checklist)
- [ ] Rehearse full pitch ×3 with a timer
- [ ] Final deploy, test prod URL on demo phone

---

## 10. Demo checklist

**Before you go on stage**
- [ ] Demo phone charged + Do Not Disturb **off** for the app's notifications (but silence calls)
- [ ] PWA installed on home screen, opened once, notification permission **granted**
- [ ] Mic permission **granted**
- [ ] Data reset, then seed light sample data
- [ ] Phone on stable network (hotspot from a teammate as backup)
- [ ] Screen mirroring / camera to projector tested
- [ ] Backup video open on laptop, ready to play
- [ ] Mail app signed in (so `mailto` opens a real draft)
- [ ] Hero command typed in Notes as a copy-paste fallback if voice fails in a noisy room

**Demo script (~2 min)**
1. [ ] Problem (15s): "Phone tasks are 5 apps and 20 taps. We just want to say it."
2. [ ] Show home screen icon → open app (it's a PWA, no store)
3. [ ] Speak hero command
4. [ ] Plan card appears: point out the agent split 1 sentence into 3 actions
5. [ ] Tap Approve → email draft opens, list updates, timeline shows ✅✅✅
6. [ ] Follow-up: "actually make the rent reminder 9am" → updates (stretch S1)
7. [ ] Short reminder ("in 1 minute…") set earlier fires **live** during the pitch 🔔
8. [ ] "My day" → assistant reads summary aloud (stretch S2)
9. [ ] Architecture slide (20s) → what's next (15s)

---

## 11. Submission checklist

- [ ] Public GitHub repo, clean commit history, no secrets (`git log -p | grep -i key` sanity check)
- [ ] README with:
  - [ ] One-liner + screenshot/GIF
  - [ ] Live URL
  - [ ] Features list (what works vs. planned)
  - [ ] Architecture diagram
  - [ ] Tech stack
  - [ ] How to run locally (`npm i`, `.env.example`, `npm run dev`)
  - [ ] Team members + roles
- [ ] Live deployed URL works in incognito
- [ ] Demo video uploaded (YouTube unlisted / Drive with public link)
- [ ] Slides exported as PDF
- [ ] Submission form filled: title, description, theme ("Mobile AI · AI Personal Smartphone Assistant"), tech tags (LLM, NLP, AI Agents, PWA)
- [ ] Mention how it hits the theme: **LLM** (planning), **NLP** (intent + entity/date extraction from speech), **AI Agent** (tool calling + execution + memory of recent actions)
- [ ] Submitted before deadline (aim 30 min early)

---

## 12. Risks & fallbacks

| Risk | Likelihood | Fallback |
|------|------------|----------|
| iOS Safari: no Web Speech / limited push in PWA | High | Demo on **Android Chrome**. Text input always works. Mention iOS 16.4+ web push in "next steps" |
| Notifications don't fire when app is closed | High | Use in-app `setTimeout` + SW check while open for the demo; real Web Push (N4) is "next steps" |
| Speech recognition fails in noisy hall | Medium | Text box + pre-typed command to paste; use a lapel/earphone mic |
| LLM returns bad JSON / wrong tool | Medium | Use native tool calling (not free-text JSON), validate server-side, low temperature, retry once |
| LLM gets dates wrong | Medium | Always send `now` + timezone; show parsed date on plan card so user can fix before Approve; chrono-node fallback |
| API rate limit / out of credits / venue wifi dies | Medium | Have 2 provider keys (e.g. Gemini + Claude) behind one adapter; phone hotspot; **mock mode** that returns canned actions for the hero command |
| API key leaked in client | Low | Key only in Vercel env, only used in `/api/agent`; check built bundle |
| `mailto:` / `.ics` behave differently per phone | Medium | Test on demo phone early (hour 7); fallback: show email in a copyable card, "Add to Google Calendar" URL instead of `.ics` |
| Service worker caching old build | Medium | `registerType: 'autoUpdate'`, hard refresh / reinstall before demo |
| Scope creep | High | Feature freeze at 21h; stretch only after MVP passes 3 runs |
| Team member stuck | Medium | Sync points every few hours; swap tasks instead of grinding |

**Mock mode** (build this in phase 1, it's 10 lines): if `?mock=1` or the API fails, return a hard-coded `actions` array for the hero command. Saves the demo if the network dies.

---

## 13. Pitch / slide outline

1. **Problem** — Doing simple things on a phone takes many apps and taps. People think in sentences, not menus.
2. **Solution** — Talk-to-Do: say it once, an AI agent plans and runs the actions. Installable PWA, no app store.
3. **Live demo** (or video)
4. **How it works** — architecture diagram (§2): Speech → LLM planner with tool calling → human approval → on-device execution → memory
5. **Why it's an agent** — multi-step planning, tool use, context memory for follow-ups, human-in-the-loop safety
6. **What's next** — real Web Push, Google Calendar/Gmail APIs, screenshot-to-actions, routines, more languages

---

*Golden rule: a working hero demo at hour 11 beats ten half-done features at hour 24.* 🚀
