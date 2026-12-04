// Tests deterministic app-launch routing and link generation. Pure node, no network, no browser.
import { routeApps, appReply } from '../shared/intents.js';
import { mockPlan } from '../shared/mock.js';
import { plan } from '../shared/agentCore.js';
import { validateAction } from '../shared/tools.js';
import { whatsappUrl, telegramUrl, smsUrl, telUrl, mapsUrl, appLink, androidIntent } from '../src/tools/links.js';

let fail = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : extra);
};
const first = (t) => routeApps(t)?.[0];

// the two commands from the phone screenshot
let a = first('send hi to Siddhant Sawan on WhatsApp');
check('whatsapp message routed', a?.tool === 'send_message' && a.args.channel === 'whatsapp' && a.args.to === 'Siddhant Sawan' && a.args.text === 'Hi', JSON.stringify(a));
a = first('open Gilbert Hills on Google Maps');
check('maps search routed', a?.tool === 'open_maps' && a.args.query === 'Gilbert Hills' && a.args.mode === 'search', JSON.stringify(a));

// more shapes
check('navigate', first('navigate to Gilbert Hills')?.args.mode === 'navigate');
check('directions to', first('directions to nearest pharmacy')?.args.mode === 'navigate');
check('text = sms', first('text Riya that I am running late')?.args.channel === 'sms');
check('tell X ... on whatsapp', first('tell Dad I will be late on whatsapp')?.args.to === 'Dad' && first('tell Dad I will be late on whatsapp')?.args.text === 'I will be late');
check('two-word name', first('tell Riya Sharma I am late on whatsapp')?.args.to === 'Riya Sharma');
check('telegram', first('message Riya on telegram')?.args.channel === 'telegram');
check('call', first('call mom')?.tool === 'make_call');
check('call with a time is a reminder, not a call', routeApps('call mom tonight') === null);
check('open youtube', first('open youtube')?.args.app === 'youtube');
check('play on youtube', first('play lofi on youtube')?.args.query === 'lofi');
check('spotify search', first('open spotify and play arijit singh')?.args.query === 'arijit singh');
check('gpay', first('open google pay')?.args.app === 'gpay');
check('camera', first('open camera')?.args.app === 'camera');
check('email is not an app command', routeApps('send an email to my landlord') === null);
check('small talk is not a command', routeApps('how are you') === null);
check('compound command is left to the planner', routeApps('remind me to pay rent friday and open maps') === null);

// every routed action passes schema validation
const samples = ['send hi to Siddhant Sawan on WhatsApp', 'open Gilbert Hills on Google Maps', 'call mom', 'open youtube', 'message Riya on telegram', 'play lofi on youtube'];
check('routed actions validate', samples.every((t) => routeApps(t).every((x) => validateAction(x))));

// replies never claim it already happened
check('replies are honest', samples.every((t) => !/\b(opened|sent|called|done)\b/i.test(appReply(routeApps(t)))), appReply(routeApps(samples[0])));

// offline planner gives the same answer
check('offline planner routes the same', mockPlan('open Gilbert Hills on Google Maps').actions[0]?.tool === 'open_maps' && mockPlan('send hi to Siddhant Sawan on WhatsApp').actions[0]?.args.to === 'Siddhant Sawan');
check('offline planner still handles reminders', mockPlan('remind me tomorrow 9am to call mom', { now: '2026-12-03T15:00:00+05:30' }).actions[0]?.tool === 'create_reminder');

// server planner routes before any model and never calls Ling/LLM for these
let called = false;
const origFetch = globalThis.fetch;
globalThis.fetch = async () => {
  called = true;
  throw new Error('network must not be used');
};
const r = await plan({ text: 'open Gilbert Hills on Google Maps', now: '2026-12-03T15:00:00+05:30' }, { LING_API_KEY: 'k', LLM_PROVIDER: 'gemini', LLM_API_KEY: 'k' });
globalThis.fetch = origFetch;
check('server routes maps command without any model', r.provider === 'rules' && r.actions[0].tool === 'open_maps' && !called && /Tap Approve, then Open/.test(r.reply), JSON.stringify(r));

// link generation
check('wa.me with number', whatsappUrl('919876543210', 'Hi there') === 'https://wa.me/919876543210?text=Hi%20there');
check('wa.me chooser without number', whatsappUrl('', 'Hi') === 'https://wa.me/?text=Hi');
check('telegram chooser', telegramUrl('', 'Hi').startsWith('https://t.me/share/url'));
check('telegram number', telegramUrl('919876543210', '') === 'https://t.me/+919876543210');
check('sms', smsUrl('919876543210', 'Hi') === 'sms:+919876543210?&body=Hi');
check('tel', telUrl('919876543210') === 'tel:+919876543210' && telUrl('') === 'tel:');
check('maps search url', mapsUrl({ query: 'Gilbert Hills', mode: 'search' }) === 'https://www.google.com/maps/search/?api=1&query=Gilbert%20Hills');
check('maps navigate url', mapsUrl({ query: 'Gilbert Hills', mode: 'navigate' }).includes('/dir/?api=1&destination=Gilbert%20Hills') && mapsUrl({ query: 'x', mode: 'navigate' }).includes('dir_action=navigate'));
check('youtube search link', appLink('youtube', 'lofi beats').url === 'https://www.youtube.com/results?search_query=lofi%20beats');
check('spotify search link', appLink('spotify', 'arijit').url === 'https://open.spotify.com/search/arijit');
check('intent url has package and Play Store fallback', androidIntent({ pkg: 'com.phonepe.app' }).includes('package=com.phonepe.app') && decodeURIComponent(androidIntent({ pkg: 'com.phonepe.app' })).includes('play.google.com/store/apps/details?id=com.phonepe.app'));
check('camera action intent', androidIntent({ action: 'android.media.action.IMAGE_CAPTURE', fallback: 'https://x' }).includes('action=android.media.action.IMAGE_CAPTURE'));
process.exit(fail);
