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
// ---- regression cases found by auditing natural phrasings ----
const q = (s) => first(s)?.args?.query;
check('"show me X on maps" drops "me"', q('show me gilbert hills on maps') === 'gilbert hills');
check('nearest is not duplicated', q('where is the nearest petrol pump') === 'nearest petrol pump');
check('open maps app', first('open maps')?.args.app === 'maps' && validateAction(first('open maps')) !== null);
check('"send a whatsapp to dad saying ..." parses name and text', first('send a whatsapp to dad saying i reached')?.args.to === 'Dad' && first('send a whatsapp to dad saying i reached')?.args.text === 'I reached');
check('"whatsapp mom hi"', first('whatsapp mom hi')?.args.to === 'Mom' && first('whatsapp mom hi')?.args.text === 'Hi');
check('"text mom ..." is sms', first('text mom i am coming')?.args.channel === 'sms');
check('play X defaults to youtube', first('play despacito')?.args.app === 'youtube' && first('play despacito')?.args.query === 'despacito');
check('take a photo opens camera', first('take a photo')?.args.app === 'camera');
check('how do i get to X navigates', first('how do i get to connaught place')?.args.mode === 'navigate');
check('X near me searches maps', q('find restaurants near me') === 'restaurants near me');
check('take me home navigates', first('take me home')?.args.mode === 'navigate');
check('wifi toggle is honest', /can't flip/.test(appReply(routeApps('turn on wifi'))) && routeApps('turn on wifi')[0].args.app === 'settings');
check('payments are honest', /can't make payments/.test(appReply(routeApps('pay 500 to riya'))) && routeApps('pay 500 to riya')[0].args.app === 'gpay');
check('questions are not reminders', mockPlan('what is the weather today', { now: '2026-12-03T15:00:00+05:30' }).actions.length === 0);
check('"start a 10 minute timer"', mockPlan('start a 10 minute timer').actions[0]?.tool === 'set_timer' && mockPlan('start a 10 minute timer').actions[0].args.minutes === 10);
check('thanks gets a polite reply', /welcome/i.test(mockPlan('thanks').reply));
check('plain "text me later" is not routed', routeApps('text me later') === null);

// ---- websites and Chrome ----
const url = (s) => first(s)?.args?.url;
check('open chrome is the app', first('open chrome')?.args.app === 'chrome');
check('open a domain', url('open google.com') === 'https://google.com');
check('open this website <url>', url('open this website https://www.wikipedia.org/wiki/India') === 'https://www.wikipedia.org/wiki/India');
check('known site name', url('open amazon') === 'https://www.amazon.in');
check('go to <domain> in chrome beats maps', first('go to github.com in chrome')?.tool === 'open_url' && url('go to github.com in chrome') === 'https://github.com');
check('go to a place is still maps', first('go to the airport')?.tool === 'open_maps');
check('open chrome and go to <site>', url('open chrome and go to flipkart.com') === 'https://flipkart.com');
check('web search', url('google best pizza near me') === 'https://www.google.com/search?q=best%20pizza%20near%20me' && url('search for cheap flights')?.includes('cheap%20flights'));
check('youtube search stays an app action', first('search lofi on youtube')?.tool === 'open_app');
check('open youtube stays the app', first('open youtube')?.tool === 'open_app');
check('javascript: and data: URLs are refused', routeApps('open javascript:alert(1)') === null && routeApps('open data:text/html,hi') === null);
check('unknown bare word is not hijacked', routeApps('open xyz') === null);
check('open_url validates', validateAction(first('open google.com')) !== null);
check('open_url reply is honest', /Tap Approve, then Open/.test(appReply(routeApps('open google.com'))));

// ---- alarms ----
check('"set an alarm for 6 am"', first('set an alarm for 6 am')?.tool === 'set_alarm' && first('set an alarm for 6 am').args.time === '06:00');
check('"wake me up at 7"', first('wake me up at 7')?.args.time === '07:00');
check('pm and 24h clocks', first('alarm at 6:30 pm')?.args.time === '18:30' && first('alarm 18:45')?.args.time === '18:45');
check('alarm tomorrow with label', first('set alarm 6:30 tomorrow for gym')?.args.date === 'tomorrow' && first('set alarm 6:30 tomorrow for gym')?.args.label === 'Gym');
check('alarm without a time is not routed', routeApps('set an alarm') === null);
check('set_alarm validates and rejects bad times', validateAction(first('wake me up at 7')) !== null && validateAction({ tool: 'set_alarm', args: { time: '25:00' } }) === null);
check('offline planner makes alarms too', mockPlan('wake me up at 7').actions[0]?.tool === 'set_alarm');
check('a timer is still a timer', mockPlan('set a timer for 5 minutes').actions[0]?.tool === 'set_timer');

// a model that claims it opened something gets its reply replaced
{
  const orig = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "Sure, I've opened WhatsApp and sent your message!", tool_calls: [{ function: { name: 'send_message', arguments: JSON.stringify({ channel: 'whatsapp', to: 'Riya', text: 'Hello there' }) } }] } }] }) });
  const out = await plan({ text: 'please say hello there to riya and also remind me tomorrow 9am to study', now: '2026-12-03T15:00:00+05:30' }, { LLM_PROVIDER: 'openai', LLM_API_KEY: 'k' });
  globalThis.fetch = orig;
  check('false claims from a model are replaced', out.actions[0]?.tool === 'send_message' && !/sent|opened/i.test(out.reply) && /Tap Approve/.test(out.reply), out.reply);
}
process.exit(fail);
