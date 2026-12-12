import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../app/js/rules.js';
import { ACCEPT, normalize, responseScore, bestRule, isMatch, isMatchAny } from '../app/js/matcher.js';

const accepted = [
  'stop the run|Stop the run!|stop the ron|stop the rum|stopped the run|stop da run|stop to run|stop a run|rule number one stop the run|Rule number 1, stop the run|um stop the run|rule #1 stop the run yeah',
  'not past you|not pass you|not passed you|knot passed you|nah past you|not past chu|not fast you',
  "watch the belly|watch the bell|wash the belly|watch a belly|watch the bailey|what's the belly|watch the jelly",
  "don't stop till you score|dont stop til you score|don't stop until you score|don't stop to you score|don't stop till you sore|don't stop till you scored|do not stop till you score|don't stop till we score",
  'together we thrive|together we drive|together we five|to gather we thrive|together with thrive|together we strive',
  'you run or you sit|you run or you set|you ran or you sit|u run or u sit|you run are you sit|your run or your sit|you run or you sat',
  'always stay in|always stay inn|all ways stay in|always stayin|always stay in bounds|rule seven always stay in|always stay end',
  'learn to be great|learned to be great|learn to be grape|learn 2 be great|learning to be great|learn to be gray|learn to be grade',
  "that ball is mine|the ball is mine|that balls mine|that bowl is mine|that ball's mine|dat ball is mine|that ball is mind",
];

test('normalize punctuation, curly quotes and numbers', () => {
  assert.equal(normalize(' “Don’t! Learn 2 be GREAT.” '), 'dont learn two be great');
  assert.equal(normalize('1-2-3-4-5-6-7-8-9'), 'one two three four five six seven eight nine');
  assert.equal(RULES[6].call, 'Rule 7');
});

for (const { n, call } of RULES) {
  test('rule ' + n + ' accepts close syllables and picks the closest rule', () => {
    for (const phrase of accepted[n - 1].split('|')) {
      const score = responseScore(phrase, n);
      assert.ok(score >= ACCEPT && score <= 1, phrase + ' scored ' + score);
      assert.equal(bestRule(phrase).n, n, phrase);
      assert.ok(isMatch(phrase, n), phrase);
    }
  });
  test('rule ' + n + ' rejects unrelated speech, calls and other rules', () => {
    const other = RULES.filter(r => r.n !== n).map(r => r.response);
    for (const phrase of ['', '   ', 'um', 'hello', 'I like pizza', 'banana', 'what', "I don't know", call, normalize(call), ...other]) {
      assert.equal(isMatch(phrase, n), false, phrase);
    }
  });
}

test('incomplete answers and alternative results', () => {
  for (const [n, phrase] of [[1, 'stop'], [1, 'the run'], [7, 'always'], [4, "don't"], [9, 'mine'], [3, 'the belly']]) {
    assert.equal(isMatch(phrase, n), false);
  }
  assert.ok(isMatchAny(['stop the rum', 'stop the run'], 1));
  assert.ok(isMatchAny(['hello', 'stop the run'], 1));
  assert.ok(!isMatchAny(['hello', 'banana'], 1));
  assert.ok(!isMatchAny([], 1));
});

test('speech adapter accepts interim alternatives, respects first-event timing, and recovers from device failures', async t => {
  let recognizer, throwsLeft = 0, caption;
  class Recognition {
    constructor() { recognizer = this; }
    start() {
      if (throwsLeft > 0) { throwsLeft--; throw new Error('Microphone unavailable'); }
    }
    abort() { this.aborted = true; }
    hear(transcripts, isFinal = false) {
      const part = transcripts.map(transcript => ({ transcript }));
      part.isFinal = isFinal;
      this.onresult({ resultIndex: 0, results: [part] });
    }
  }
  globalThis.window = { webkitSpeechRecognition: Recognition };
  t.after(() => { delete globalThis.window; });
  const { listen, warmMic } = await import('../app/js/speech.js');
  const signal = new AbortController().signal;
  const clock = t.mock.method(performance, 'now', () => 10000);
  const start = (level = 'Easy') => listen({ rule: 1, level, clipEnd: 10000,
    caption: text => { caption = text; }, signal });
  let mic = start('Speed');
  assert.equal(recognizer.lang, 'en-US');
  assert.equal(recognizer.interimResults, true);
  assert.equal(recognizer.continuous, false);
  assert.equal(recognizer.maxAlternatives, 5);
  recognizer.onspeechstart();
  clock.mock.mockImplementation(() => 14000);
  recognizer.hear(['strawberry', 'stop the rum']);
  assert.equal(await mic.result, 'correct');
  assert.equal(caption, 'strawberry');
  assert.ok(recognizer.aborted);

  mic = start('Speed');
  recognizer.hear(['stop the run']);
  assert.equal(await mic.result, 'late');
  t.mock.timers.enable({ apis:['setTimeout'] });
  clock.mock.mockImplementation(() => 10000);
  const readyTimes = [];
  mic = listen({ rule:1, level:'Speed', clipEnd:10000, signal, caption:() => {}, onReady:at => readyTimes.push(at) });
  clock.mock.mockImplementation(() => 11500);
  t.mock.timers.tick(1500);
  recognizer.onstart();
  recognizer.onaudiostart();
  clock.mock.mockImplementation(() => 15200);
  t.mock.timers.tick(3700);
  recognizer.onspeechstart();
  recognizer.hear(['stop the run']);
  assert.equal(await mic.result, 'correct');
  assert.deepEqual(readyTimes, [11500]);
  mic = start();
  const previous = recognizer;
  mic.restart();
  assert.ok(previous.aborted);
  recognizer.hear(['pizza'], true);
  assert.equal(await mic.result, 'miss');
  for (const error of ['network','audio-capture','service-not-allowed','not-allowed','no-speech']) {
    mic = start();
    recognizer.onerror({ error });
    assert.equal(await mic.result, error === 'no-speech' ? 'miss' : 'fallback');
  }
  throwsLeft = 2;
  assert.equal(await start().result, 'fallback');

  let warmed = warmMic(signal);
  recognizer.onaudiostart();
  assert.ok(await warmed);
  assert.ok(recognizer.aborted);
  warmed = warmMic(signal);
  recognizer.onerror({ error:'not-allowed' });
  assert.equal(await warmed, false);
  warmed = warmMic(signal);
  t.mock.timers.tick(1500);
  assert.ok(await warmed);
  assert.ok(recognizer.aborted);
});
