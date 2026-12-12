import test from 'node:test';
import assert from 'node:assert/strict';
import { playPoints } from '../app/js/game.js';
import { startLevel, answer, afterExplanation, inTime, orderFor, SPEED_MS, SPEECH_LAG_MS, TAP_SPEED_MS } from '../app/js/levels.js';

test('each level visits each rule exactly once and mixed levels shuffle', () => {
  const ordered = [1,2,3,4,5,6,7,8,9];
  let seed = 312;
  const rng = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
  for (const level of ['Easy', 'Speed']) assert.deepEqual(orderFor(level, rng), ordered);
  for (const level of ['Mix', 'Speed Mix']) {
    const order = orderFor(level, rng);
    assert.notDeepEqual(order, ordered);
    assert.deepEqual(order.sort((a, b) => a - b), ordered);
  }
});

test('learn requires three correct, explanation, then one more with a bonus', () => {
  let state = startLevel('Learn', 7);
  assert.deepEqual(state.order, [7]);
  for (let i = 0; i < 3; i++) {
    state = answer(state, false);
    assert.equal(state.practice, i);
    state = answer(state, true);
    assert.equal(state.earned, i + 1);
  }
  assert.equal(state.phase, 'explain');
  state = afterExplanation(state);
  assert.equal(answer(state, false).phase, 'final');
  assert.equal(answer(state, false).earned, 3);
  state = answer(state, true);
  assert.equal(state.phase, 'done');
  assert.equal(state.earned, 6);
  assert.equal(answer(state, true), state);
});

test('first miss retries and second miss advances without a football', () => {
  let state = answer(startLevel('Easy'), false);
  assert.equal(state.index, 0);
  assert.equal(state.retry, true);
  state = answer(state, false);
  assert.deepEqual(state.results, [false]);
  assert.equal(state.earned, 0);
  assert.equal(state.retry, false);
  assert.equal(state.index, 1);
  while (state.phase !== 'done') state = answer(state, true);
  assert.equal(state.earned, 8);
});

test('perfect bonus requires all nine on first try', () => {
  for (const missed of [true, false]) {
    let state = startLevel('Easy');
    if (missed) state = answer(state, false);
    while (state.phase !== 'done') state = answer(state, true);
    assert.deepEqual(state.results, Array(9).fill(true));
    assert.equal(state.earned, missed ? 9 : 12);
  }
});

test('speed boundaries include the last millisecond', () => {
  assert.deepEqual([SPEED_MS, SPEECH_LAG_MS, TAP_SPEED_MS], [1500, 700, 3000]);
  for (const level of ['Speed', 'Speed Mix']) {
    for (const [mode, limit] of [['speech', 2200], ['tap', 3000]]) {
      assert.ok(inTime(level, mode, 100, 100 + limit));
      assert.ok(!inTime(level, mode, 100, 101 + limit));
      assert.ok(!inTime(level, mode, 100, null));
    }
  }
  assert.ok(inTime('Easy', 'speech', 100, 20000));
});

test('field scoring measures whole yards from the start and caps touchdowns at 70', () => {
  for (const [y, yards] of [[54,0], [46,0], [44.5,1], [35,11], [6,40], [4,40]]) {
    assert.equal(playPoints(y, false), yards);
  }
  assert.equal(playPoints(6, true), 70);
});
