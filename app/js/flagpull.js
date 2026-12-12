export const PULL_MS = 5000;

export function pullDifficulty(score) {
  const level = Math.min(1, Math.max(0, (score - 7) / 35));
  return { level, swaySpeed:1.3 + 4 * level, jukeEvery:level ? 600 / level : Infinity,
    jukeDistance:.95 * level, flagScale:1 - .36 * level, hideChance:.8 * level,
    maxMisses:level < .5 ? 3 : 2 };
}

export function newPull(score, { tutorial = false } = {}) {
  const difficulty = pullDifficulty(tutorial ? 0 : score);
  return { difficulty, started:!tutorial, elapsed:0, motion:0, misses:0, x:0, target:0,
    nextJuke:difficulty.jukeEvery, hidden:-1, revealAt:0, outcome:null, side:-1 };
}

export const pullTimeLeft = state => Math.max(0, PULL_MS - state.elapsed);

function juke(state, rand) {
  const d = state.difficulty;
  const direction = state.target ? -Math.sign(state.target) : (rand() < .5 ? -1 : 1);
  state.target = direction * Math.max(.28, d.jukeDistance);
  state.hidden = rand() < d.hideChance ? (direction < 0 ? 0 : 1) : -1;
  state.revealAt = state.motion + 280;
  state.nextJuke = state.motion + d.jukeEvery;
}

// dt is active game time in milliseconds. x is a fraction of the free space beside the rival.
export function stepPull(state, dt, rand = Math.random) {
  if (state.outcome) return state.outcome;
  state.motion += dt;
  if (state.started) state.elapsed += dt;
  if (!pullTimeLeft(state)) return state.outcome = 'escape';
  if (state.motion >= state.revealAt) state.hidden = -1;
  if (state.motion >= state.nextJuke) juke(state, rand);
  const sway = .12 * Math.sin(state.motion * state.difficulty.swaySpeed / 1000);
  const destination = Math.max(-1, Math.min(1, state.target + sway));
  state.x += (destination - state.x) * (1 - Math.exp(-dt / 85));
}

export function tryPull(state, side, rand = Math.random) {
  if (state.outcome) return state.outcome;
  state.started = true;
  if ((side === 0 || side === 1) && side !== state.hidden) {
    state.side = side;
    return state.outcome = 'pulled';
  }
  if (++state.misses >= state.difficulty.maxMisses) return state.outcome = 'escape';
  juke(state, rand);
  return 'miss';
}
