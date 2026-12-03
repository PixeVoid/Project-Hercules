import { useCallback, useEffect, useRef, useState } from 'react';

const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

const SILENCE_MS = 2800; // finish after this long with no new speech
const NO_SPEECH_MS = 9000; // give up if nothing is said at all

/**
 * Web Speech wrapper that keeps listening until the user taps stop or goes quiet.
 * Chrome ends a recognition session on its own after short pauses; while the user is still
 * in listening mode we restart it and keep the text so far.
 * status: idle | listening. onFinal(text) fires once when listening really ends.
 */
export function useSpeech({ lang = 'en-IN', onFinal } = {}) {
  const [status, setStatus] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);
  const recRef = useRef(null);
  const wantRef = useRef(false); // user is in listening mode
  const baseRef = useRef(''); // text from earlier (restarted) sessions
  const textRef = useRef(''); // full text so far
  const timerRef = useRef(0);
  const onFinalRef = useRef(onFinal);
  const langRef = useRef(lang);
  onFinalRef.current = onFinal;
  langRef.current = lang;

  const clearTimer = () => clearTimeout(timerRef.current);

  const finish = useCallback(() => {
    if (!wantRef.current) return;
    wantRef.current = false;
    clearTimer();
    setStatus('idle');
    const text = textRef.current.trim();
    try {
      recRef.current?.stop();
    } catch {
      /* already stopped */
    }
    if (text) onFinalRef.current?.(text);
  }, []);

  const armTimer = useCallback(
    (ms) => {
      clearTimer();
      timerRef.current = setTimeout(finish, ms);
    },
    [finish],
  );

  const begin = useCallback(() => {
    if (!SR || !wantRef.current) return;
    const rec = new SR();
    rec.lang = langRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let sessionFinal = '';
    rec.onresult = (e) => {
      if (recRef.current !== rec) return; // a stale session from before a stop/start
      let fin = '';
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else interim += r[0].transcript;
      }
      sessionFinal = fin;
      const text = [baseRef.current, fin, interim].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      textRef.current = text;
      setTranscript(text);
      armTimer(SILENCE_MS); // new speech: restart the silence countdown
    };
    rec.onerror = (e) => {
      if (recRef.current !== rec) return;
      if (e.error === 'no-speech' || e.error === 'aborted') return; // onend restarts or finishes
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setError('Microphone permission was blocked.');
        wantRef.current = false;
        clearTimer();
        setStatus('idle');
      } else {
        setError(`Voice error: ${e.error}`);
        finish();
      }
    };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      if (wantRef.current) {
        // The browser closed the session early: keep what we have and listen again.
        baseRef.current = [baseRef.current, sessionFinal].filter(Boolean).join(' ').trim();
        setTimeout(begin, 40);
      }
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setTimeout(begin, 250);
    }
  }, [armTimer, finish]);

  const start = useCallback(() => {
    if (!SR || wantRef.current) return;
    wantRef.current = true;
    baseRef.current = '';
    textRef.current = '';
    setTranscript('');
    setError(null);
    setStatus('listening');
    navigator.vibrate?.(15);
    armTimer(NO_SPEECH_MS);
    begin();
  }, [armTimer, begin]);

  const stop = useCallback(() => finish(), [finish]);

  useEffect(
    () => () => {
      wantRef.current = false;
      clearTimer();
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
    },
    [],
  );

  return { supported: !!SR, status, transcript, setTranscript, error, start, stop };
}
