# Talk-to-Do: AI Personal Smartphone Assistant

**Domain:** Mobile AI  |  **Technologies:** LLM, NLP, AI Agents

## Problem Statement
Doing simple things on a phone (set a reminder, email someone, add to a list, add a calendar event) takes several apps and many taps. Users need intelligent task automation: say what you want once, in your own words, and have the phone do it.

## Objectives
1. Turn one spoken or typed sentence (English or Hinglish) into one or more actions.
2. Support 11 tools: reminder, task, list, email draft, calendar event, message, timer, maps, update, ask a question, daily summary.
3. Never run anything without user approval (plan, approve, execute), with undo.
4. Work on a phone without an app store (installable PWA), and keep working offline with a fallback planner.
5. Measurable target: at least 80% of the 63 test commands planned correctly.

## Proposed Solution
The user speaks (Web Speech API) or types. The text goes to a serverless endpoint `/api/agent`, where an LLM picks tools and fills their arguments. The app shows a plan card; the user approves or edits it; the phone then runs the actions and records them in a timeline.

## LLM, NLP and AI Agents: what they mean and where we use them
| Term | Simple meaning | Where in this project |
|---|---|---|
| **LLM** (Large Language Model) | A big AI model trained on lots of text that can understand and write language. | Gemini (`gemini-3.5-flash-lite`) called in `shared/agentCore.js` through `/api/agent`. It reads the command and decides what to do. The code can also use Claude or OpenAI models. |
| **NLP** (Natural Language Processing) | Making computers understand human language. | Finding the **intent** (reminder? email?), **entities** (who, what, list name) and **dates/times** ("Friday 10am" becomes `2026-12-04T10:00+05:30`), including Hinglish ("kal subah 8 baje gym yaad dilana"). Done by the LLM prompt, and by the rule-based parser `parseWhen` and `planClause` in `shared/mock.js` when offline. |
| **AI Agent** | An AI that does not just answer, it plans steps and uses tools to act. | The plan, approve, execute loop: the LLM returns tool calls (`create_reminder`, `draft_email`, `add_calendar_event`...), `validateAction` checks them, the user approves, and `src/executor.js` runs them (IndexedDB reminders and lists, `mailto:` email drafts, `.ics` calendar files). It remembers recent items so "make it 9am" works. |

## System Architecture
Voice/Text -> `/api/agent` (system prompt + tool schemas -> LLM) -> validation -> Plan card (user approves) -> On-device executor (IndexedDB, notifications, mailto, .ics, wa.me, Maps) -> Timeline with undo.
If there is no API key, no network or an LLM error, the on-device rule-based planner takes over. Stack: React, Vite, PWA, Dexie, Vercel serverless function. The API key stays on the server.

## Features
Multi-action commands in one sentence; English and Hinglish; follow-ups ("move that to Saturday"); clarifying question when a detail is missing; editable plan card; undo; daily "My day" summary read aloud; offline fallback; installable PWA.

## Dataset
`docs/dataset/commands.json` has **63 labeled test commands** (52 English, 11 Hinglish) in 12 categories. Each has the command text, expected tools, expected arguments and language. **This is an evaluation dataset written by hand for testing, not training data, because no model is trained in this project.** Reference time for tests: Thursday 3 Dec 2026, 14:05 IST.

## Test Cases and Results
Run with `node scripts/eval-dataset.js`. Real results, nothing invented. "Pass" = correct tools and correct arguments (dates, list names, priority, etc.).

| ID | Input | Expected | Actual (Gemini) | Result |
|---|---|---|---|---|
| TC02 | Remind me to pay rent Friday at 10am | create_reminder, 4 Dec 10:00 | create_reminder "Pay rent", 4 Dec 10:00 | Pass |
| TC11 | kal subah 8 baje gym yaad dilana | create_reminder, 4 Dec 08:00 | create_reminder "Gym", 4 Dec 08:00 | Pass |
| TC14 | doodh aur ande groceries mein add karo | add_to_list groceries: milk, egg | groceries: Milk, Eggs | Pass |
| TC21 | I need to finish the report by Thursday, it's urgent | add_task, high, due 10 Dec | high, due 4 Dec | **Fail** (wrong date; today is Thursday so it should be next week) |
| TC27 | Add eggs, bread and butter to my grocery list | add_to_list groceries x3 | groceries: eggs, bread, butter | Pass |
| TC36 | Email my professor that I'll miss class Monday because I'm sick | draft_email to professor | polite email signed "- Ankit" | Pass |
| TC40 | Meeting with Riya tomorrow 4pm at Starbucks | add_calendar_event, 4 Dec 16:00, Starbucks | same, end 17:00 | Pass |
| TC55 | kal subah 9 baje doctor appointment calendar mein daalo aur doodh groceries mein add karo | event + list "milk" | event + list item "doodh" | **Fail** (item not translated to English) |
| TC58 | actually make the rent reminder 7pm | update_item reminder #3 -> 19:00 | update_item #3, 19:00 | Pass |
| TC60 | Remind me | ask_user | asks what and when | Pass |
| TC62 | how are you | no tool | no tool | Pass |

**Overall results (all 63 commands in the dataset):**

| Planner | Tested | Correct tools | Fully correct | Avg time |
|---|---|---|---|---|
| Gemini LLM | 54 of 63 | 54 / 54 (100%) | 52 / 54 (96%) | 2.7 s |
| Offline rule-based fallback | 63 of 63 | 52 / 63 (83%) | 49 / 63 (78%) | under 1 ms |

**Honest note:** 9 Gemini commands (TC45, TC47 to TC54: WhatsApp, timers, maps and the multi-action commands) could not be tested because the free API quota ran out, so they are not counted. Those are listed as not tested, not as passed. The offline planner was tested on all 63; it fails mostly on Hinglish lists, follow-ups and clarifying questions, which is why the LLM is the main planner. Full per-command output is in `docs/dataset/results-gemini.json` and `results-mock.json`.

## Conclusion and Future Scope
Talk-to-Do shows that an LLM with tool calling, plus NLP for dates and Hinglish, plus an approve-then-execute agent loop can automate everyday phone tasks from one sentence. The LLM reached 96% on the commands it was tested on, above the 80% target. Future work: finish the remaining 9 tests, push notifications when the app is closed, Gmail and Google Calendar APIs, more Indian languages, screenshot-to-actions, and routines.
