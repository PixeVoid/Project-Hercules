import { mockPlan } from '../shared/mock.js';
import { validateAction } from '../shared/tools.js';
const now = '2026-12-03T14:05:00+05:30';
const cmds = [
  'Remind me to pay rent Friday at 10am, email my landlord that it\'s coming, and add milk and eggs to groceries.',
  'Add eggs, bread and butter to my grocery list',
  'Meeting with Riya tomorrow 4pm at Starbucks',
  'Remind me in 2 minutes to drink water',
  "Email my professor that I'll miss class Monday because I'm sick",
  "I need to finish the report by Thursday, it's urgent",
  'Pack charger, passport and headphones for the trip',
  'Call mom tonight',
  'kal subah 8 baje gym yaad dilana',
  'how are you',
  'set a timer for 10 minutes for pasta',
  'whatsapp Riya that I am running late',
  'directions to nearest pharmacy',
];
for (const c of cmds) {
  const r = mockPlan(c, { now, userName: 'Ankit' });
  console.log('\n>', c, '\n ', r.reply);
  for (const a of r.actions) console.log('  ', validateAction(a) ? 'OK ' : 'BAD', a.tool, JSON.stringify(a.args));
}
console.log(JSON.stringify(mockPlan('make it 9am', { now, recent: [{ id: 3, type: 'reminder', text: 'Pay rent' }] }).actions));
