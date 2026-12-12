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
  assert.equal(MAX_POINTS_PER_PLAY, 7);
  assert.equal(MAX_PLAYS_PER_DRIVE, 50);
  for (const [plays, score, ok] of [[1,0,true], [1,7,true], [50,350,true], [1,8,false], [0,0,false], [51,0,false], [2,1.5,false], [1.5,0,false], [1,-1,false]]) {
    const result = validSubmission({ initials: 'BB', score, plays, v: 2 });
    assert.equal(result.ok, ok);
    assert.equal(Boolean(result.error), !ok);
  }
  for (const v of [undefined, 1, '2']) {
    assert.deepEqual(validSubmission({ initials:'BB', score:0, plays:1, v }), { ok:false, error:'Update the game.' });
  }
  assert.equal(validSubmission(null).ok, false);
});

test('offline board keeps best per initials, earliest ties and total across visits', async () => {
  const old = JSON.stringify({ top:[{initials:'AA', score:70}], total:70 });
  const map = new Map([['bears.board', old]]);
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) };
  for (const [initials, score] of [['AA',1], ['BB',7], ['AA',7], ['BB',2]]) {
    await fetchBoard(storage, { initials, score, plays: 1 }, '');
  }
  assert.equal(map.get('bears.board'), old);
  assert.ok(map.has('bears.board.v2'));
  assert.deepEqual(await fetchBoard(storage, undefined, ''), {
    offline: true, total: 17, top: [{initials:'BB', score:7}, {initials:'AA', score:7}],
  });
});

test('client posts the versioned score to the configured board', async t => {
  const saved = new Map();
  const storage = { getItem:key => saved.get(key), setItem:(key, value) => saved.set(key, value) };
  let sent;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent = { url, method:options.method, body:JSON.parse(options.body) };
    return Response.json({ top:[], total:7 });
  });
  const submission = { initials:'JK', score:7, plays:1 };
  const board = await fetchBoard(storage, submission, 'https://board.example/');
  assert.deepEqual(sent, { url:'https://board.example/score', method:'POST', body:{ ...submission, v:2 } });
  assert.equal(board.offline, false);
});
