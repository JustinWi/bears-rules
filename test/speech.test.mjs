import test from 'node:test';
import assert from 'node:assert/strict';

// A fake recognizer that records starts, stops and aborts, and checks that two never overlap.
const made = [];
const live = new Set();
let failStarts = 0, overlaps = 0, gumCalls = 0;
class FakeRecognition {
  constructor() { this.starts = 0; this.stops = 0; this.aborts = 0; made.push(this); }
  start() {
    if (failStarts > 0) { failStarts--; throw new Error('busy'); }
    if (live.size) overlaps++;
    this.starts++;
    live.add(this);
  }
  stop() { this.stops++; }
  abort() { this.aborts++; live.delete(this); }
  emit(type, extra = {}) {
    if (type === 'end') live.delete(this);
    this['on' + type]?.({ type, ...extra });
  }
  say(text, isFinal = true) {
    const part = [{ transcript: text }];
    part.isFinal = isFinal;
    this.emit('result', { resultIndex: 0, results: [part] });
  }
}
globalThis.window = { SpeechRecognition: FakeRecognition };
const nav = { userAgent: '', mediaDevices: { getUserMedia: () => { gumCalls++; return Promise.reject(new Error('unused')); } } };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav });

const IOS_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1';
const IOS_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36';

let copies = 0;
async function load(userAgent) {
  nav.userAgent = userAgent;
  made.length = 0;
  live.clear();
  failStarts = 0;
  return import('../app/js/speech.js?copy=' + ++copies);
}
async function peek(promise) {
  let value = 'pending';
  promise.then(result => { value = result; });
  await new Promise(resolve => setImmediate(resolve));
  return value;
}
function turn(listen, extra = {}) {
  const session = new AbortController();
  const mic = listen({ rule: 1, level: 'Easy', clipEnd: performance.now(), caption() {}, signal: session.signal, ...extra });
  return { mic, session };
}

test('iOS Chrome and Safari take the Apple path; Android Chrome does not', async () => {
  assert.equal((await load(IOS_CHROME)).appleSpeech, true);
  assert.equal((await load(IOS_SAFARI)).appleSpeech, true);
  assert.equal((await load(ANDROID_CHROME)).appleSpeech, false);
});

test('Apple turn: one recognizer, one start, and a heard answer ends by itself', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { listen } = await load(IOS_CHROME);
  const { mic } = turn(listen);
  mic.restart();
  mic.restart();
  assert.equal(made.length, 1);
  assert.equal(made[0].starts, 1);
  made[0].emit('start');
  made[0].emit('audiostart');
  made[0].say('stop the run', false);
  assert.equal(await peek(mic.result), 'pending', 'the next clip waits for the session to end');
  made[0].emit('end');
  assert.equal(await mic.result, 'correct');
  assert.equal(made[0].stops + made[0].aborts, 0, 'never cut short');
  assert.equal(made.length, 1);
});

test('Apple turn: a session that keeps going is stopped after the grace, then released', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { listen } = await load(IOS_SAFARI);
  const { mic } = turn(listen);
  made[0].emit('audiostart');
  made[0].say('stop the run');
  t.mock.timers.tick(1199);
  assert.equal(made[0].stops, 0);
  t.mock.timers.tick(1);
  assert.equal(made[0].stops, 1);
  assert.equal(await peek(mic.result), 'pending');
  t.mock.timers.tick(800);
  assert.equal(await mic.result, 'correct');
  assert.equal(live.size, 0, 'mic released before the next clip');
});

test('Apple: two sessions in a row that hear nothing switch to tap', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { listen } = await load(IOS_CHROME);
  const first = turn(listen);
  made[0].emit('audiostart');
  t.mock.timers.tick(6000);
  made[0].emit('end');
  assert.equal(await first.mic.result, 'miss');
  const second = turn(listen);
  made[1].emit('audiostart');
  made[1].emit('end');
  assert.equal(await second.mic.result, 'fallback');
  assert.equal(made.length, 2, 'one recognizer per turn');
});

test('Apple: a heard transcript resets the deaf count', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { listen } = await load(IOS_CHROME);
  const results = [];
  for (const words of [null, 'hello there', null]) {
    const { mic } = turn(listen);
    const rec = made.at(-1);
    rec.emit('audiostart');
    if (words) rec.say(words);
    else t.mock.timers.tick(6000);
    rec.emit('end');
    results.push(await mic.result);
  }
  assert.deepEqual(results, ['miss', 'miss', 'miss']);
});

test('Apple: refused or missing start falls back to tap', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { listen } = await load(IOS_CHROME);
  const refused = turn(listen);
  made[0].emit('error', { error: 'not-allowed' });
  assert.equal(await refused.mic.result, 'fallback');
  const stuck = turn(listen);
  t.mock.timers.tick(19999);
  assert.equal(await peek(stuck.mic.result), 'pending', 'room to answer the permission prompt');
  t.mock.timers.tick(1);
  assert.equal(await stuck.mic.result, 'fallback');
});

test('start() that throws is retried once, then falls back with no storm', async () => {
  for (const agent of [IOS_CHROME, ANDROID_CHROME]) {
    const { listen } = await load(agent);
    failStarts = 99;
    const { mic } = turn(listen);
    assert.equal(await mic.result, 'fallback');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(made.length, 2, agent);
  }
});

test('a session that ends early is not restarted on either path', async () => {
  for (const agent of [IOS_CHROME, ANDROID_CHROME]) {
    const { listen } = await load(agent);
    const { mic } = turn(listen);
    made[0].emit('start');
    made[0].emit('end');
    assert.equal(await mic.result, 'miss');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(made.length, 1, agent);
  }
});

test('Android Chrome keeps manual restart and stops on the first match', async () => {
  const { listen } = await load(ANDROID_CHROME);
  const { mic } = turn(listen);
  mic.restart();
  assert.equal(made.length, 2);
  assert.equal(made[0].aborts, 1);
  made[1].emit('audiostart');
  made[1].say('stop the run', false);
  assert.equal(await mic.result, 'correct');
  assert.equal(made[1].aborts, 1, 'stopped right away');
});

test('leaving the turn releases the mic at once', async () => {
  const { listen } = await load(IOS_CHROME);
  const { mic, session } = turn(listen);
  made[0].emit('audiostart');
  session.abort();
  assert.equal(await mic.result, 'cancel');
  assert.equal(live.size, 0);
});

test('never two recognizers at once, and no getUserMedia', () => {
  assert.equal(overlaps, 0);
  assert.equal(gumCalls, 0);
});
