import { RULES } from './rules.js';

export const ACCEPT = 0.764;
const digits = 'zero one two three four five six seven eight nine'.split(' ');

export function normalize(text) {
  return String(text ?? '').toLowerCase().replace(/[‘’']/g, '')
    .replace(/\d/g, digit => ' ' + digits[Number(digit)] + ' ')
    .replace(/[^a-z]+/g, ' ').trim();
}

function words(text) {
  return normalize(text)
    .replace(/^rule (?:number )?(?:one|two|three|four|five|six|seven|eight|nine)\b/, '')
    .replace(/\bdo not\b/g, 'dont').replace(/\bto gather\b/g, 'together')
    .replace(/\ball ways\b/g, 'always').replace(/\bstayin\b/g, 'stay in')
    .replace(/\bballs mine\b/g, 'ball is mine').replace(/\bu\b/g, 'you')
    .replace(/\btwo\b/g, 'to').trim().split(' ').filter(Boolean);
}

function sound(word) {
  return word.replace(/^kn/, 'n').replace(/tch|sh|ch/g, 'j').replace(/th/g, 'd')
    .replace(/ph|v/g, 'f').replace(/[ckqg]/g, 'k').replace(/[bp]/g, 'p')
    .replace(/[sz]/g, 's').replace(/ed$/, 'd').replace(/[aeiouyh]/g, '')
    .replace(/(.)\1+/g, '$1');
}

function similarity(left, right) {
  if (left === right) return 1;
  const row = Array.from({ length: right.length + 1 }, (_, i) => i);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const above = row[j];
      row[j] = Math.min(above + 1, row[j - 1] + 1, diagonal + Number(left[i - 1] !== right[j - 1]));
      diagonal = above;
    }
  }
  return 1 - row[right.length] / Math.max(left.length, right.length);
}

function tokenScore(left, right) {
  if (left === right) return 1;
  const a = sound(left), b = sound(right);
  if (a && a === b) return 0.94;
  // Weak syllables and articles are often transcribed as each other.
  if (right === 'the' && ['a', 'da', 'to'].includes(left)) return 0.82;
  if (right === 'you' && left === 'chu') return 0.80;
  return Math.max(similarity(left, right), a && b ? 0.92 * similarity(a, b) : 0);
}

const targets = RULES.map(rule => words(rule.response));

function score(input, target) {
  if (!target || input.length < target.length) return 0;
  let best = 0;
  for (let start = 0; start <= input.length - target.length; start++) {
    let sum = 0;
    for (let i = 0; i < target.length; i++) sum += tokenScore(input[start + i], target[i]);
    best = Math.max(best, sum / target.length);
  }
  return best;
}

export function responseScore(heard, ruleN) {
  return score(words(heard), targets[ruleN - 1]);
}

export function bestRule(heard) {
  const input = words(heard);
  let best = { n: 1, score: 0 };
  for (const { n } of RULES) {
    const value = score(input, targets[n - 1]);
    if (value > best.score) best = { n, score: value };
  }
  return best;
}

export function isMatch(heard, ruleN) {
  const best = bestRule(heard);
  return best.n === ruleN && best.score >= ACCEPT;
}

export const isMatchAny = (alternatives, ruleN) => alternatives.some(text => isMatch(text, ruleN));
