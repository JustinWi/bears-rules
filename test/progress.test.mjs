import test from 'node:test';
import assert from 'node:assert/strict';
import { firstUnlearned, ruleUnlocked, levelDone, levelUnlocked, currentLevel } from '../app/js/progress.js';
import { LEVELS } from '../app/js/levels.js';

test('replay learned rules, filling the earliest gap first', () => {
  const learned = new Set([1, 3]);
  assert.equal(firstUnlearned(learned), 2);
  for (const n of [1, 2, 3]) assert.ok(ruleUnlocked(n, learned));
  assert.equal(ruleUnlocked(4, learned), false);
  learned.add(2);
  assert.equal(firstUnlearned(learned), 4);
});

test('finishing each level opens the next, ending on Speed Mix', () => {
  const learned = new Set(), cleared = new Set();
  for (const [i, name] of LEVELS.entries()) {
    assert.equal(currentLevel(learned, cleared), i);
    assert.equal(levelDone(i, learned, cleared), false);
    for (const j of LEVELS.keys()) assert.equal(levelUnlocked(j, learned, cleared), j <= i);
    if (i === 0) for (let n = 1; n <= 9; n++) learned.add(n);
    else cleared.add(name);
    assert.ok(levelDone(i, learned, cleared));
  }
  assert.equal(firstUnlearned(learned), null);
  assert.equal(currentLevel(learned, cleared), LEVELS.length - 1);
});

test('unlock hook grants access while preserving earned progress', () => {
  const learned = new Set(), cleared = new Set();
  for (let n = 1; n <= 9; n++) assert.ok(ruleUnlocked(n, learned, true));
  for (const i of LEVELS.keys()) {
    assert.ok(levelUnlocked(i, learned, cleared, true));
    assert.equal(levelDone(i, learned, cleared, true), false);
  }
  assert.equal(firstUnlearned(learned, true), 1);
  assert.equal(currentLevel(learned, cleared, true), 0);
});
