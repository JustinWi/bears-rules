import { RULES } from './rules.js';

export const SPEED_MS = 3000;
export const SPEECH_LAG_MS = 700;
export const TAP_SPEED_MS = 3000;
export const LEVELS = ['Learn', 'Easy', 'Mix', 'Speed', 'Speed Mix'];

function nameOf(level) {
  if (Number.isInteger(level)) return LEVELS[level - 1];
  const name = level.toLowerCase().replace(/[ -]/g, '');
  return LEVELS.find(item => item.toLowerCase().replace(' ', '') === name);
}

export function shuffle(items, rng = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function orderFor(level, rng) {
  const numbers = RULES.map(rule => rule.n);
  return ['Mix', 'Speed Mix'].includes(nameOf(level)) ? shuffle(numbers, rng) : numbers;
}

export function isSpeed(level) {
  return ['Speed', 'Speed Mix'].includes(nameOf(level));
}

export function inTime(level, mode, clipEndMs, firstEventMs) {
  if (!isSpeed(level)) return true;
  const allowance = mode === 'tap' ? TAP_SPEED_MS : SPEED_MS + SPEECH_LAG_MS;
  return Number.isFinite(firstEventMs) && firstEventMs <= clipEndMs + allowance;
}

export function startLevel(level, rule = 1, rng) {
  level = nameOf(level);
  return { level, order: level === 'Learn' ? [rule] : orderFor(level, rng), index: 0,
    phase: 'round', practice: 0, retry: false, perfect: true, results: [], earned: 0 };
}

export function afterExplanation(state) {
  return state.phase === 'explain' ? { ...state, phase: 'final' } : state;
}

// The UI plays feedback for the previous rule before opening the returned phase.
export function answer(state, correct) {
  if (!['round', 'final'].includes(state.phase)) return state;
  if (state.level === 'Learn') {
    if (!correct) return state;
    if (state.phase === 'final') return { ...state, phase: 'done', earned: state.earned + 3 };
    const practice = state.practice + 1;
    return { ...state, practice, phase: practice === 3 ? 'explain' : 'round', earned: state.earned + 1 };
  }
  if (!correct && !state.retry) return { ...state, retry: true, perfect: false };
  const index = state.index + 1;
  const done = index === state.order.length;
  const perfect = state.perfect && correct;
  return { ...state, index, perfect, retry: false, results: [...state.results, correct],
    phase: done ? 'done' : 'round', earned: state.earned + Number(correct) + (done && perfect ? 3 : 0) };
}
