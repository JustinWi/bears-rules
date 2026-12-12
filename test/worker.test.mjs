import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, SEASON_START_MS } from '../worker/src/handler.js';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { d1Store } from '../worker/src/index.js';

function fixture() {
  const hits = [], scores = [];
  const store = {
    countHits: (ip, since) => hits.filter(h => h.ip === ip && h.ms > since).length,
    addHit: (ip, ms) => hits.push({ ip, ms }),
    pruneHits: before => { while (hits.length && hits[0].ms < before) hits.shift(); },
    addScore: (initials, score, plays, ms) => scores.push({ initials, score, plays, ms }),
    top(limit, since) {
      const best = new Map();
      for (const { initials, score } of scores.filter(row => row.ms >= since).sort((a,b) => b.score - a.score || a.ms - b.ms)) {
        if (!best.has(initials)) best.set(initials, { initials, score });
      }
      return [...best.values()].slice(0, limit);
    },
    total: since => scores.filter(row => row.ms >= since).reduce((sum, row) => sum + row.score, 0),
  };
  function request({ method = 'POST', path = '/score', body = { initials:' ab ', score: 7, plays:1, v:2 },
    origin = 'https://justinwi.github.io', ip = '192.0.2.1', now = SEASON_START_MS } = {}) {
    return handle(new Request('https://example.test' + path, {
      method, headers: { Origin: origin, 'CF-Connecting-IP': ip },
      body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    }), {}, store, now);
  }
  return { request, store, hits, scores };
}

test('valid submission is saved and returns board; stored IP is a truncated hash', async () => {
  const { request, hits, scores } = fixture();
  const response = await request();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { total:7, top:[{initials:'AB', score:7}] });
  assert.equal(scores.length, 1);
  assert.match(hits[0].ip, /^[0-9a-f]{16}$/);
});

test('invalid initials, numbers, JSON and oversized UTF-8 bodies', async () => {
  for (const [change, status] of [[{initials:'Z'},400], [{initials:'f-u-k'},400], [{score:8},400], [{v:undefined},400], [{v:1},400],
    [{plays:1.5},400], [{score:4.1},400], ['{',400], ['null',400], ['🥇'.repeat(257),413]]) {
    const { request, scores } = fixture();
    const body = typeof change === 'string' ? change : { initials:'JK', plays:1, score:7, v:2, ...change };
    const response = await request({ body });
    assert.equal(response.status, status);
    assert.ok((await response.json()).error);
    assert.equal(scores.length, 0);
  }
});

test('six attempts per IP per ten minutes including invalid JSON, and daily pruning', async () => {
  const { request, hits } = fixture();
  assert.equal((await request({ body:'{' })).status, 400);
  for (let i = 1; i < 6; i++) assert.equal((await request()).status, 200);
  assert.equal((await request()).status, 429);
  assert.equal((await request({ ip:'192.0.2.2' })).status, 200);
  assert.equal((await request({ now:SEASON_START_MS + 660000 })).status, 200);
  await request({ now:SEASON_START_MS + 90_000_000 });
  assert.equal(hits.length, 1);
});

test('CORS, routing and public board access', async () => {
  const { request, hits } = fixture();
  for (const origin of ['https://evil.example', 'http://localhost.evil.example','https://justinwi.github.io.evil.example', 'null']) {
    assert.equal((await request({ origin })).status, 403);
  }
  assert.equal((await request({ path:'/board', origin:'https://evil.example' })).status, 405);
  assert.equal((await request({ path:'/missing' })).status, 404);
  assert.equal(hits.length, 0);
  for (const origin of ['http://localhost:8080','http://127.0.0.1:3010','https://justinwi.github.io']) {
    const res = await request({ method:'OPTIONS', origin });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(res.headers.get('Access-Control-Allow-Methods'), 'GET, POST, OPTIONS');
    assert.equal(res.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  }
  const get = await request({ method:'GET', path:'/board', origin:'https://evil.example' });
  assert.equal(get.headers.get('Access-Control-Allow-Origin'), '*');
});

test('board returns ten best distinct initials, ranks earlier best first, sums every play score', async () => {
  const { request, store } = fixture();
  const letters = 'ABCDEFGHIJKL'.split('');
  store.addScore('BB', 70, 1, SEASON_START_MS - 1);
  letters.forEach((c, i) => store.addScore(c + c, i, 2, SEASON_START_MS + i));
  store.addScore('AA', 11, 2, SEASON_START_MS + 14);
  store.addScore('BB', 45, 7, SEASON_START_MS + 15);
  const response = await request({ path:'/board', method:'GET' });
  const { top, total } = await response.json();
  assert.equal(top.length, 10);
  assert.equal(total, 122);
  assert.deepEqual(top.map(row => row.initials), ['BB','LL','AA','KK','JJ','II','HH','GG','FF','EE']);
});

test('D1 statements rank by earliest best and atomically cap overlapping reservations', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(await readFile(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  function prepare(sql, args = []) {
    const statement = sqlite.prepare(sql);
    return {
      bind: (...values) => prepare(sql, values),
      first: key => statement.get(...args)[key],
      run: () => ({ meta: statement.run(...args) }),
      all: () => ({ results: statement.all(...args) }),
    };
  }
  const store = d1Store({ prepare });
  assert.equal(await store.total(SEASON_START_MS), 0);
  for (const [initials, score, ms] of [['CD',70,-1], ['BA',2,0], ['AB',20,1], ['BA',20,2], ['CD',42,3]]) {
    await store.addScore(initials,score,6,SEASON_START_MS + ms);
  }
  assert.deepEqual(Array.from(await store.top(2, SEASON_START_MS), row => ({ ...row })), [
    { initials:'CD', score:42 }, { initials:'AB', score:20 },
  ]);
  assert.equal(await store.total(SEASON_START_MS), 84);
  const writes = await Promise.all(Array.from({length:7}, () => store.addHit('digest', 1000)));
  assert.equal(writes.filter(Boolean).length, 6);
  assert.equal(await store.countHits('digest', 0), 6);
  assert.ok(await store.addHit('digest', 601000));
  await store.pruneHits(2000);
  assert.equal(await store.countHits('digest', 0), 1);
});
