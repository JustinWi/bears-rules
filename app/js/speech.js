import { isMatchAny } from './matcher.js';
import { isSpeed, inTime, SPEED_MS, SPEECH_LAG_MS } from './levels.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const hasSpeech = Boolean(SR);
const unavailable = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network']);

// A manual restart replaces the recognizer without extending either deadline.
export function listen({ rule, level, clipEnd, caption, signal }) {
  let active, firstEvent, startedFailures = 0, ended = false, expire, speedTimer, resolve;
  const result = new Promise(done => { resolve = done; });

  function detach() {
    if (!active) return;
    active.onspeechstart = active.onresult = active.onerror = active.onend = null;
    try { active.abort(); } catch { /* Already ended. */ }
    active = null;
  }

  function finish(value) {
    if (ended) return;
    ended = true;
    detach();
    clearTimeout(expire);
    clearTimeout(speedTimer);
    signal.removeEventListener('abort', cancel);
    resolve(value);
  }
  function cancel() { finish('cancel'); }
  function markSpeech() {
    firstEvent ??= performance.now();
    clearTimeout(speedTimer);
    if (!inTime(level, 'speech', clipEnd, firstEvent)) finish('late');
  }
  function restart() {
    if (ended) return;
    detach();
    try {
      active = new SR();
      Object.assign(active, { lang: 'en-US', interimResults: true, maxAlternatives: 5, continuous: false });
      active.onspeechstart = markSpeech;
      active.onresult = event => {
        markSpeech();
        if (ended) return;
        let finalMiss = false;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const part = event.results[i];
          const alternatives = Array.from(part, item => item.transcript);
          caption(alternatives[0] || '');
          if (isMatchAny(alternatives, rule)) return finish('correct');
          finalMiss ||= part.isFinal;
        }
        if (finalMiss) finish('miss');
      };
      active.onerror = event => finish(unavailable.has(event.error) ? 'fallback' : 'miss');
      active.onend = () => finish('miss');
      active.start();
      startedFailures = 0;
    } catch {
      detach();
      if (++startedFailures >= 2) finish('fallback');
      else queueMicrotask(restart);
    }
  }
  signal.addEventListener('abort', cancel, { once: true });
  expire = setTimeout(() => finish('miss'), 6000);
  if (isSpeed(level)) speedTimer = setTimeout(() => finish('late'), Math.max(0, clipEnd + SPEED_MS + SPEECH_LAG_MS + 1 - performance.now()));
  if (signal.aborted) cancel();
  else restart();
  return { result, restart };
}
