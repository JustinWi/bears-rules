import test from 'node:test';
import assert from 'node:assert/strict';
import { START, GOAL, TD_POINTS, newDrive, yardsToGo, afterOffense, afterDefense } from '../app/js/drive.js';
import { MAX_POINTS_PER_PLAY } from '../app/js/board-rules.js';

test('downs and sidelines carry field position between snaps', () => {
  const start = Object.freeze(newDrive());
  assert.deepEqual(start, { score:0, plays:0, los:46, side:'offense' });
  let drive = afterOffense(start, { type:'down', y:33.6 });
  assert.equal(drive.los, 33.6);
  assert.equal(drive.gained, 12);
  drive = afterOffense(drive, { type:'out', y:20 });
  assert.equal(drive.gained, 14);
  assert.equal(yardsToGo(drive.los), 14);
  for (const type of ['out', 'down', 'incomplete', 'sack']) {
    const y = ['out', 'down'].includes(type) ? 28 : 8;
    assert.deepEqual(afterOffense(drive, { type, y }), { ...drive, gained:0 });
  }
  assert.equal(afterOffense(drive, { type:'down', y:2 }).los, GOAL + 1);
  assert.equal(drive.side, 'offense');
  assert.equal(drive.score, 0);
});

test('a touchdown scores seven and switches possession for free defense', () => {
  const drive = afterOffense({ ...newDrive(), plays:3, los:12 }, { type:'touchdown' });
  assert.equal(TD_POINTS, 7);
  assert.equal(drive.score, 7);
  assert.equal(drive.plays, 3);
  assert.equal(drive.los, START);
  assert.equal(drive.side, 'defense');
  for (const [score, type, expected] of [[7,'stopped',7], [14,'scored',7], [3,'scored',0]]) {
    assert.deepEqual(afterDefense({ ...drive, score }, { type }), { ...newDrive(), plays:3, score:expected });
  }
});

test('every outcome sequence stays within the submission limit', () => {
  function visit(drive, depth) {
    assert.ok(drive.score >= 0 && drive.score <= drive.plays * MAX_POINTS_PER_PLAY);
    if (!depth) return;
    if (drive.side === 'defense') {
      for (const type of ['stopped', 'scored']) visit(afterDefense(drive, { type }), depth - 1);
    } else {
      const paid = { ...drive, plays:drive.plays + 1 };
      for (const type of ['touchdown','out','down','incomplete','sack']) {
        visit(afterOffense(paid, { type, y:drive.los - 4 }), depth - 1);
      }
    }
  }
  visit(newDrive(), 6);
});
