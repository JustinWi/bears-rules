const player = new Audio();
player.preload = 'auto';
let clips = {};
let cancelPlayback = null;
const loading = new AbortController();
const loadTimer = setTimeout(() => loading.abort(), 5000);
export const audioReady = fetch('audio/manifest.json', { signal: loading.signal })
  .then(response => response.json()).then(manifest => { clips = manifest.clips; })
  .catch(() => {}).finally(() => clearTimeout(loadTimer));

export function stopAudio() {
  cancelPlayback?.();
}

// Unlock the shared player inside the level tap, before awaiting microphone permission.
export function primeAudio() {
  player.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==';
  player.play().catch(() => {});
}

// Tap levels play directly from the first gesture. Mic levels prime this player first.
export function play(id) {
  stopAudio();
  const clip = clips[id];
  if (!clip?.file) return Promise.resolve();
  return new Promise(resolve => {
    const started = performance.now();
    let timer;
    function finish() {
      if (cancelPlayback !== finish) return;
      cancelPlayback = null;
      clearTimeout(timer);
      player.onended = player.onerror = player.onloadedmetadata = null;
      player.pause();
      document.body.classList.remove('coach-talking');
      resolve();
    }
    cancelPlayback = finish;
    player.onended = player.onerror = finish;
    player.onloadedmetadata = () => {
      if (Number.isFinite(player.duration)) {
        clearTimeout(timer);
        timer = setTimeout(finish, Math.max(0, player.duration * 1000 + 1000 - (performance.now() - started)));
      }
    };
    timer = setTimeout(finish, 15000);
    player.src = 'audio/' + clip.file;
    document.body.classList.add('coach-talking');
    try { player.play().catch(finish); } catch { finish(); }
  });
}
