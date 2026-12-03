# Talk-to-Do demo script (about 2 minutes)

## Before going on stage
- Android phone, Chrome, PWA installed from the live HTTPS URL and opened once.
- Notifications and microphone allowed (Settings sheet → Notifications → Allow).
- Settings → Reset all data, then Load sample data.
- Hero command saved in Notes to paste if voice fails in a noisy room.
- Mail app signed in, so the email draft opens for real.
- 3 minutes before the pitch, say: "Remind me in 3 minutes to wrap up the demo". It fires live near the end.
- Backup screen recording ready on the laptop.

## Script
1. **Problem (15s).** "Doing simple things on a phone takes five apps and twenty taps. People think in sentences, not menus."
2. **Open the app** from the home screen icon. "It's a PWA. No app store."
3. **Tap the mic** and say:
   > Remind me to pay rent Friday at 10am, email my landlord that it's coming, and add milk and eggs to groceries.
4. **Plan card.** "One sentence, three actions. Nothing runs until I approve, and I can edit any of them." Tap ✎ on the reminder to show the editable time.
5. **Approve all 3.** The email draft opens. Come back: the result card shows ✓✓✓. Flip to Lists (milk, eggs) and Timeline.
6. **Follow-up.** Say "actually make the rent reminder 9am". The plan card shows *Change "Pay rent" → 9 AM*. Approve.
7. **Live reminder.** The one set before the pitch fires with a sound and a notification.
8. **My day.** Today tab → ☀️ My day. The assistant reads the summary aloud.
9. **How it works (20s).** Speech → LLM planner with tool calling → human approval → on-device execution → memory of recent actions for follow-ups. The API key stays on the server, and the data stays on the phone.
10. **What's next (15s).** Real Web Push when the app is closed, Google Calendar and Gmail APIs, screenshot-to-actions, routines.

## If something breaks
- **No network or LLM error:** the app plans on-device automatically and shows an "on-device" chip. Keep going.
- **Voice fails:** paste the command into the text box.
- **The .ics file doesn't open a calendar:** use the "Add to Google Calendar" link on the result card.
