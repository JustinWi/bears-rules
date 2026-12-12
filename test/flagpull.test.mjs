import test from 'node:test';
import assert from 'node:assert/strict';
import { PULL_MS, pullDifficulty, newPull, stepPull, tryPull, pullTimeLeft } from '../app/js/flagpull.js';

test('difficulty ramps between seven and forty-two points', () => {
  const easy = pullDifficulty(7), hard = pullDifficulty(42);
  assert.deepEqual(pullDifficulty(0), easy);
  assert.deepEqual(pullDifficulty(70), hard);
  assert.equal(easy.level, 0);
  assert.equal(hard.level, 1);
  assert.equal(pullDifficulty(24.5).level, .5);
  assert.equal(easy.hideChance, 0);
  assert.equal(easy.jukeEvery, Infinity);
  assert.equal(easy.jukeDistance, 0);
  assert.equal(hard.jukeEvery, 600);
  assert.ok(hard.hideChance > 0 && hard.jukeDistance > .8);
  assert.ok(hard.flagScale < easy.flagScale);
  assert.equal(easy.maxMisses, 3);
  assert.equal(hard.maxMisses, 2);
  for (let score=1; score<=70; score++) {
    const before = pullDifficulty(score-1), after = pullDifficulty(score);
    for (const key of Object.keys(easy)) {
      assert.ok(hard[key] > easy[key] ? after[key] >= before[key] : after[key] <= before[key], key);
    }
  }
});

test('exactly five active seconds, including the first-touch tutorial', () => {
  assert.equal(PULL_MS, 5000);
  for (const tutorial of [false,true]) {
    const state = newPull(42, { tutorial });
    if (tutorial) {
      assert.deepEqual(state.difficulty, pullDifficulty(0));
      stepPull(state, 20000);
      assert.equal(pullTimeLeft(state), 5000);
      assert.equal(tryPull(state, -1), 'miss');
    }
    assert.notEqual(stepPull(state, 4999), 'escape');
    assert.equal(pullTimeLeft(state), 1);
    assert.equal(stepPull(state, 1), 'escape');
    assert.equal(tryPull(state, 0), 'escape');
  }
});

test('visible flags pull, misses juke and eventually free the rival', () => {
  for (const score of [7,42]) {
    assert.equal(tryPull(newPull(score), 0), 'pulled');
    const state = newPull(score);
    for (let i=1; i<state.difficulty.maxMisses; i++) {
      assert.equal(tryPull(state, -1), 'miss');
      assert.notEqual(state.target, 0);
    }
    assert.equal(tryPull(state, -1), 'escape');
  }
  const state = newPull(42);
  stepPull(state, 600, () => 0);
  assert.equal(state.hidden, 0);
  assert.equal(tryPull(state, 0, () => 0), 'miss');
  stepPull(state, 280);
  assert.equal(state.hidden, -1);
  assert.equal(tryPull(state, 1), 'pulled');
});
