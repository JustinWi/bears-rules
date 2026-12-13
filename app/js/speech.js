import { isMatchAny } from './matcher.js';
import { isSpeed, inTime, SPEED_MS, SPEECH_LAG_MS } from './levels.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const hasSpeech = Boolean(SR);
// Safari and every iOS browser use Apple's recognizer. After an <audio> clip, or once any session
// is cut short, its later sessions can start and then never hear (WebKit bug 321436). So on Apple a
// turn opens one recognizer from the kid's tap, lets a heard answer end on its own, and releases
// the mic before the next clip plays.
const agent = navigator.userAgent || '';
export const appleSpeech = hasSpeech && /AppleWebKit/.test(agent) && !/Chrome\/|Android/.test(agent);
const unavailable = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network']);
const LISTEN_MS = 6000;
const START_WAIT_MS = 20000; // Room to answer Safari's microphone prompt.
const GRACE_MS = 1200;       // A heard answer ends by itself; stop it only after this.
const STOP_WAIT_MS = 800;
const DEAF_TURNS = 2;        // Apple sessions in a row that start but hear nothing.
let deafTurns = 0;

export function warmMic(signal) {
  return new Promise(resolve => {
    let probe;
    const timer = setTimeout(finish, 1500);
    function finish(error) {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      if (probe) {
        probe.onstart = probe.onaudiostart = probe.onerror = probe.onend = null;
        try { probe.abort(); } catch { /* Already closed. */ }
      }
      resolve(error !== 'not-allowed' && error !== 'service-not-allowed');
    }
    if (signal.aborted) return finish();
    signal.addEventListener('abort', finish, { once:true });
    try {
      probe = new SR();
      probe.onstart = probe.onaudiostart = probe.onend = () => finish();
      probe.onerror = event => finish(event.error);
      probe.start();
    } catch { finish(); }
  });
}

// A manual restart replaces the recognizer without extending either deadline.
// Gentle mode (Apple) opens one recognizer per turn and resolves only after it has ended.
export function listen({ rule, level, clipEnd, caption, signal, onReady, gentle = appleSpeech }) {
  let active, firstEvent, readyAt, startedFailures = 0, opened = false, heard = false, closing = false, ended = false;
  let expire, speedTimer, closeTimer, resolve;
  const result = new Promise(done => { resolve = done; });

  function detach() {
    if (!active) return;
    active.onstart = active.onaudiostart = active.onspeechstart = active.onresult = active.onerror = active.onend = null;
    try { active.abort(); } catch { /* Already ended. */ }
    active = null;
  }

  function settle(value) {
    if (ended) return;
    ended = true;
    detach();
    clearTimeout(expire);
    clearTimeout(speedTimer);
    clearTimeout(closeTimer);
    signal.removeEventListener('abort', cancel);
    resolve(value);
  }
  function finish(value) {
    if (ended || closing) return;
    if (!gentle || !active || value === 'fallback') return settle(value);
    closing = true;
    clearTimeout(expire);
    clearTimeout(speedTimer);
    const session = active;
    session.onstart = session.onaudiostart = session.onspeechstart = session.onresult = null;
    session.onerror = session.onend = () => { active = null; settle(value); };
    const cut = () => {
      try { session.stop(); } catch { /* Already ended. */ }
      closeTimer = setTimeout(() => settle(value), STOP_WAIT_MS);
    };
    if (firstEvent === undefined) cut();
    else closeTimer = setTimeout(cut, GRACE_MS);
  }
  function cancel() { settle('cancel'); }
  const windowStart = () => Math.max(clipEnd, readyAt ?? clipEnd);
  // A session that opened but never produced a transcript. Twice in a row means the mic is deaf.
  function deaf() {
    if (!gentle || heard || ++deafTurns < DEAF_TURNS) return false;
    deafTurns = 0;
    return true;
  }
  function deadlines() {
    clearTimeout(expire);
    clearTimeout(speedTimer);
    expire = setTimeout(() => finish(deaf() ? 'fallback' : 'miss'), LISTEN_MS);
    if (isSpeed(level) && firstEvent === undefined) speedTimer = setTimeout(() => finish('late'),
      Math.max(0, windowStart() + SPEED_MS + SPEECH_LAG_MS + 1 - performance.now()));
  }
  function markSpeech() {
    firstEvent ??= performance.now();
    clearTimeout(speedTimer);
    if (!inTime(level, 'speech', windowStart(), firstEvent)) finish('late');
  }
  function restart() {
    if (ended || closing || (gentle && opened)) return;
    detach();
    try {
      active = new SR();
      Object.assign(active, { lang: 'en-US', interimResults: true, maxAlternatives: 5, continuous: false });
      let listening = false;
      function ready() {
        if (listening) return;
        listening = true;
        if (readyAt === undefined) {
          readyAt = performance.now();
          deadlines();
        }
        onReady?.(windowStart());
      }
      active.onstart = active.onaudiostart = ready;
      active.onspeechstart = () => { ready(); markSpeech(); };
      active.onresult = event => {
        heard = true;
        deafTurns = 0;
        markSpeech();
        if (ended || closing) return;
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
      active.onend = () => { active = null; settle(deaf() ? 'fallback' : 'miss'); };
      active.start();
      opened = true;
      startedFailures = 0;
    } catch {
      detach();
      if (++startedFailures >= 2) finish('fallback');
      else queueMicrotask(restart);
    }
  }
  signal.addEventListener('abort', cancel, { once: true });
  if (gentle) expire = setTimeout(() => finish('fallback'), START_WAIT_MS);
  else deadlines();
  if (signal.aborted) cancel();
  else restart();
  return { result, restart };
}
