import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RULES } from '../app/js/rules.js';
import { SUMMARIES, SKIP_SCROLL, skipUnlocked, explainArt } from '../app/js/explain.js';

const manifest = JSON.parse(readFileSync(new URL('../app/audio/manifest.json', import.meta.url), 'utf8'));
const spoken = n => {
  const clips = manifest.clips || manifest;
  const entry = Array.isArray(clips) ? clips.find(c => c.id === 'rule' + n + '-explain') : clips['rule' + n + '-explain'];
  return typeof entry === 'string' ? entry : entry.text;
};

test('bullets say exactly what the explain clip says', () => {
  for (const rule of RULES) {
    const bullets = SUMMARIES[rule.n];
    assert.ok(bullets.length >= 2 && bullets.length <= 3, 'rule ' + rule.n + ' has 2-3 bullets');
    assert.equal(rule.response + '! ' + bullets.join(' '), spoken(rule.n), 'rule ' + rule.n);
  }
});

test('every rule has its own picture', () => {
  const pictures = new Set(RULES.map(rule => explainArt(rule.n)));
  assert.equal(pictures.size, 9);
  for (const svg of pictures) {
    assert.match(svg, /^<svg [^>]*viewBox="0 0 320 180"/);
    assert.ok(!svg.includes('undefined') && !svg.includes('NaN'));
  }
});

test('skip stays locked until a small scroll', () => {
  assert.equal(skipUnlocked(0, 900, 400), false);
  assert.equal(skipUnlocked(SKIP_SCROLL - 1, 900, 400), false);
  assert.equal(skipUnlocked(SKIP_SCROLL, 900, 400), true);
  assert.equal(skipUnlocked(300, 900, 400), true);
});

test('skip never traps when the words fit or barely overflow', () => {
  assert.equal(skipUnlocked(0, 400, 400), true);
  assert.equal(skipUnlocked(0, 401, 400), true);
  assert.equal(skipUnlocked(0, 420, 400), false);
  assert.equal(skipUnlocked(18, 420, 400), true);
});
