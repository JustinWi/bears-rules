import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanInitials, validSubmission, BLOCKED, MAX_PLAYS_PER_DRIVE, MAX_POINTS_PER_PLAY } from '../app/js/board-rules.js';
import { fetchBoard } from '../app/js/board.js';

test('clean before validating length and blocked combinations', () => {
  assert.equal(cleanInitials(' a. b!'), 'AB');
  assert.equal(cleanInitials('aBc'), 'ABC');
  for (const bad of [null, 12, '', 'a', 'ABCD', 'F-u', ' a.S.s ', ...BLOCKED]) assert.equal(cleanInitials(bad), null);
});

test('submission limits are inclusive whole numbers', () => {
  assert.equal(MAX_POINTS_PER_PLAY, 70);
  assert.equal(MAX_PLAYS_PER_DRIVE, 50);
  for (const [plays, score, ok] of [[1,0,true], [50,3500,true], [1,71,false], [0,0,false], [51,0,false], [2,1.5,false], [1.5,0,false], [1,-1,false]]) {
    const result = validSubmission({ initials: 'BB', score, plays });
    assert.equal(result.ok, ok);
    assert.equal(Boolean(result.error), !ok);
  }
  assert.equal(validSubmission(null).ok, false);
});

test('offline board keeps best per initials, earliest ties and total across visits', async () => {
  const map = new Map();
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) };
  for (const [initials, score] of [['AA',1], ['BB',50], ['AA',50], ['BB',10]]) {
    await fetchBoard(storage, { initials, score, plays: 1 }, '');
  }
  assert.deepEqual(await fetchBoard(storage, undefined, ''), {
    offline: true, total: 111, top: [{initials:'BB', score:50}, {initials:'AA', score:50}],
  });
});
