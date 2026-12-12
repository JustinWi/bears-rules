import { LEVELS } from './levels.js';
import { RULES } from './rules.js';

// The test hook changes access only. Stars and the current level reflect real progress.
export function firstUnlearned(learned) {
  return RULES.find(rule => !learned.has(rule.n))?.n ?? null;
}

export function ruleUnlocked(n, learned, all = false) {
  return Number.isInteger(n) && n >= 1 && n <= RULES.length &&
    (all || learned.has(n) || n === firstUnlearned(learned));
}

export function levelDone(index, learned, cleared) {
  return index === 0 ? firstUnlearned(learned) === null : cleared.has(LEVELS[index]);
}

export function levelUnlocked(index, learned, cleared, all = false) {
  return Number.isInteger(index) && index >= 0 && index < LEVELS.length &&
    (all || index === 0 || levelDone(index - 1, learned, cleared));
}

export function currentLevel(learned, cleared) {
  const index = LEVELS.findIndex((_, i) => !levelDone(i, learned, cleared));
  return index < 0 ? LEVELS.length - 1 : index;
}
