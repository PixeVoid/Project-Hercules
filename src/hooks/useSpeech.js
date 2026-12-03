import { useCallback, useEffect, useRef, useState } from 'react';

const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

/**
 * Web Speech API wrapper. status: idle | listening | error
 * onFinal(text) fires once when the user stops talking.
 */
export function useSpeech({ lang = 'en-IN', onFinal } = {}) {
  const [status, setStatus] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);
  const recRef = useRef(null);
  const finalRef = useRef('');
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const stop = useCallback(() => recRef.current?.stop(), []);

  const start = useCallback(() => {
    if (!SR) return;
    recRef.current?.abort();
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalRef.current = '';
    setTranscript('');
    setError(null);
    rec.onresult = (e) => {
      let interim = '';
      let fin = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else interim += r[0].transcript;
      }
      finalRef.current = fin;
      setTranscript((fin + ' ' + interim).trim());
    };
    rec.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') {
        setError(e.error === 'not-allowed' ? 'Microphone permission was blocked.' : `Voice error: ${e.error}`);
      }
      setStatus('idle');
    };
    rec.onend = () => {
      setStatus('idle');
      const text = finalRef.current.trim();
      if (text) onFinalRef.current?.(text);
    };
    recRef.current = rec;
    try {
      rec.start();
      setStatus('listening');
      navigator.vibrate?.(15);
    } catch (e) {
      setError(e.message);
    }
  }, [lang]);

  useEffect(() => () => recRef.current?.abort(), []);

  return { supported: !!SR, status, transcript, setTranscript, error, start, stop };
}
