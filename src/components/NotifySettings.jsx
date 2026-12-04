import { useEffect, useState } from 'react';
import { disablePush, enablePush, getServerConfig, isIOS, isStandalone, nudgesOn, pushEnabled, pushSupported, setNudges, testPush } from '../push.js';
import { canInstall, promptInstall } from '../install.js';
import { BellIcon, CheckCircleIcon } from './Icons.jsx';

function Toggle({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-brand-500' : 'bg-ink-200 dark:bg-white/15'}`}>
      <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

/** Install prompt, notification permission/push flow, test button. */
export default function NotifySettings({ notify }) {
  const [, bump] = useState(0);
  const [busy, setBusy] = useState('');
  const [info, setInfo] = useState(null); // server config
  const [nudges, setNudgesState] = useState(nudgesOn());
  useEffect(() => {
    const f = () => bump((x) => x + 1);
    addEventListener('ttd-push-change', f);
    addEventListener('ttd-install-change', f);
    getServerConfig().then(setInfo).catch(() => setInfo({ push: false, offline: true }));
    return () => {
      removeEventListener('ttd-push-change', f);
      removeEventListener('ttd-install-change', f);
    };
  }, []);

  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const on = pushEnabled();
  const standalone = isStandalone();
  const ios = isIOS();

  const run = async (name, fn, ok) => {
    setBusy(name);
    try {
      await fn();
      if (ok) notify(ok);
    } catch (e) {
      notify(e.message || 'Something went wrong');
    }
    setBusy('');
    bump((x) => x + 1);
  };

  const localTest = async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg || perm !== 'granted') throw new Error('Allow notifications first.');
    await reg.showNotification('Test notification', {
      body: 'This is what your reminders will look like.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      vibrate: [160, 80, 160],
      tag: 'test',
      actions: [{ action: 'open', title: 'Open app' }],
      data: { kind: 'test', url: '/' },
    });
  };

  const row = 'flex items-center justify-between gap-3 py-3';
  const hint = 'text-xs text-ink-400';
  return (
    <div className="divide-y divide-ink-200/60 dark:divide-white/5">
      {!standalone && (
        <div className={row}>
          <div>
            <p className="text-sm font-medium">Install on your phone</p>
            <p className={hint}>{canInstall() ? 'Adds Talk-to-Do to your home screen. Needed for notifications on iPhone.' : ios ? 'Tap Share, then “Add to Home Screen”.' : 'In Chrome: ⋮ menu, then “Install app”.'}</p>
          </div>
          {canInstall() && (
            <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => run('install', promptInstall)}>
              Install
            </button>
          )}
        </div>
      )}
      <div className={row}>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <BellIcon className="size-4 text-brand-600" /> Notifications when the app is closed
          </p>
          <p className={hint}>
            {!pushSupported()
              ? ios && !standalone
                ? 'Install to your Home Screen first (iOS 16.4+).'
                : 'Not supported in this browser.'
              : perm === 'denied'
                ? 'Blocked. Allow notifications in your browser or site settings.'
                : on
                  ? 'On. Reminders, events, timers and email nudges reach you at the right time.'
                  : info && !info.push
                    ? 'The server has no push keys yet (see the README).'
                    : 'Off. Reminders only alert while the app is open.'}
          </p>
        </div>
        {pushSupported() &&
          (on ? (
            <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={!!busy} onClick={() => run('off', disablePush, 'Push notifications turned off')}>
              Turn off
            </button>
          ) : (
            <button type="button" className="btn-primary px-3.5 py-2 text-xs" disabled={!!busy || perm === 'denied'} onClick={() => run('on', enablePush, 'Notifications on')}>
              {busy === 'on' ? 'Enabling…' : 'Enable'}
            </button>
          ))}
      </div>
      <div className={row}>
        <div>
          <p className="text-sm font-medium">Send a test notification</p>
          <p className={hint}>{on ? 'Goes through the server, like a real reminder. Switch to another app to see the banner.' : 'Shows a local banner (works only while the app is open).'}</p>
        </div>
        <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={!!busy || perm !== 'granted'} onClick={() => run('test', on ? testPush : localTest, on ? 'Sent. Look for the banner.' : null)}>
          {busy === 'test' ? 'Sending…' : 'Test'}
        </button>
      </div>
      <div className={row}>
        <div>
          <p className="text-sm font-medium">Email follow-up nudges</p>
          <p className={hint}>30 minutes after a draft: “Did you send it?”</p>
        </div>
        <Toggle
          label="Email nudges"
          on={nudges}
          onChange={(v) => {
            setNudges(v);
            setNudgesState(v);
          }}
        />
      </div>
      {on && info && info.scheduler === 'memory' && (
        <p className="flex items-start gap-1.5 py-3 text-xs text-brand-700">
          <CheckCircleIcon className="mt-0.5 size-3.5 shrink-0" /> Local test mode: the scheduler lives in memory, so scheduled reminders only fire while the dev server runs. Add QStash and Redis keys for the real thing.
        </p>
      )}
    </div>
  );
}
