import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame } from '../app/js/game.js';

// Drive the public controls with a manual animation clock. The canvas is 10 px/yard.
class Element extends EventTarget {
  dataset = {};
  style = { setProperty() {} };
  classList = { add() {}, remove() {}, toggle() {} };
  setAttribute() {}
  append() {}
  focus() {}
  setPointerCapture() {}
  querySelector() { return new Element(); }
  get firstElementChild() { return new Element(); }
}

function field(t, funds = 24) {
  const main = new Element(), section = new Element(), canvas = new Element(), overlay = new Element();
  const tip = new Element(), score = new Element(), end = new Element(), field = new Element();
  const nodes = { '.game':section, canvas, '#overlay':overlay, '#game-tip':tip, '#drive-total':score, '#end-drive':end };
  main.querySelector = selector => nodes[selector];
  const noop = () => {};
  let endpoint, visibleFlag;
  const drawing = {
    lineTo(x, y) { endpoint = [x, y]; },
    stroke() { if (this.strokeStyle === '#ffe135') visibleFlag = endpoint; },
  };
  const context = new Proxy(drawing, { get:(target, name) => target[name] ?? noop });
  Object.assign(canvas, { clientWidth:320, clientHeight:540, parentElement:field,
    getBoundingClientRect:() => ({ left:0, top:0 }), getContext:() => context });
  let callback, time = 100, spent = 0, ended;
  const memory = new Map(), clips = [];
  const win = new Element(), scene = new AbortController();
  const globals = { window:win, document:Object.assign(new Element(), { createElementNS:() => new Element(), createElement:() => new Element() }),
    ResizeObserver:class { observe() {} disconnect() {} }, matchMedia:() => ({ matches:false }),
    requestAnimationFrame:fn => { callback = fn; return 1; }, cancelAnimationFrame:() => { callback = null; } };
  t.after(() => scene.abort());
  t.mock.method(Math, 'random', () => .9);
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable:true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  startGame({ main, signal:scene.signal, wallet:{ get:() => funds, spend() {
    if (!funds) return false;
    funds--; spent++; return true;
  } }, refresh:noop, storage:{ getItem:key => memory.get(key), setItem:(key,val) => memory.set(key,val) },
    audio:id => clips.push(id), onEnd:drive => { ended = drive; } });
  function emit(target, name, props) {
    target.dispatchEvent(Object.assign(new Event(name, { cancelable:true }), props));
  }
  return {
    phase:() => section.dataset.phase, result:() => overlay.innerHTML, clips, memory,
    button(play) {
      const button = { dataset:{ play }, hasAttribute:attr => attr === 'data-next' && play === 'Next' };
      const event = new Event('click');
      Object.defineProperty(event, 'target', { value:{ closest:() => button } });
      overlay.dispatchEvent(event);
    },
    key:key => emit(win, 'keydown', { key }), release:key => emit(win, 'keyup', { key }),
    tap:(x,y) => emit(canvas, 'pointerdown', { clientX:x, clientY:y, pointerId:1 }),
    visibleFlag:() => visibleFlag,
    advance(frames) { for (let i = 0; i < frames && callback; i++) { time += 40; callback(time); } },
    spent:() => spent, end() { end.onclick(); return ended; },
  };
}

function touchdown(game) {
  for (let i = 0; i < 20; i++) {
    game.button(i === 1 ? 'Quick' : 'Run');
    if (i === 0) {
      game.advance(200);
      assert.equal(game.phase(), 'run');
      assert.equal(game.memory.has('bears.tip.run'), false);
    }
    if (i === 1) {
      game.advance(45);
      assert.equal(game.phase(), 'pass');
      game.key('1');
      assert.equal(game.phase(), 'flight');
    }
    game.key('ArrowUp');
    game.advance(400);
    game.release('ArrowUp');
    assert.equal(game.phase(), 'result');
    if (game.result().includes('Touchdown!')) return;
    game.button('Next');
    assert.equal(game.phase(), 'choose');
  }
  assert.fail('Drive did not reach the goal');
}

test('offense carries the spot into a touchdown and a free flag grab', t => {
  const game = field(t, 2);
  touchdown(game);
  assert.match(game.result(), /data-next/);
  assert.match(game.result(), /\+7/);
  assert.equal(game.memory.get('bears.tip.run'), '1');
  assert.equal(game.memory.get('bears.tip.pass'), '1');
  const plays = game.spent();
  assert.equal(plays, 2);
  game.button('Next');
  game.advance(300);
  assert.equal(game.phase(), 'defense');
  game.tap(160, 300);
  for (let i = 0; i < 180 && game.phase() === 'defense'; i++) game.advance(1);
  assert.equal(game.phase(), 'grab');
  assert.equal(game.memory.get('bears.tip.defense'), '1');
  game.key('1');
  assert.equal(game.phase(), 'grab'); // The left flag is behind him in this pose.
  game.tap(...game.visibleFlag());
  assert.equal(game.phase(), 'result');
  assert.match(game.result(), /Stopped!/);
  assert.equal(game.result().includes('data-next'), false);
  assert.equal(game.memory.get('bears.tip.grab'), '1');
  assert.deepEqual(game.clips, ['touchdown','their-ball','stopped']);
  assert.equal(game.spent(), plays);
  assert.deepEqual(game.end(), { score:7, plays });
});

for (const escape of ['two misses', 'timeout']) {
  test('rival breaks free after ' + escape + ' and scores', t => {
    const game = field(t);
    touchdown(game);
    const plays = game.spent();
    game.button('Next');
    game.tap(160, 300);
    for (let i = 0; i < 180 && game.phase() === 'defense'; i++) game.advance(1);
    assert.equal(game.phase(), 'grab');
    if (escape === 'two misses') {
      game.tap(0, 0);
      assert.equal(game.phase(), 'grab');
      game.tap(0, 0);
    } else game.advance(63);
    assert.equal(game.phase(), 'defense');
    assert.equal(game.memory.has('bears.tip.grab'), false);
    game.advance(300);
    assert.match(game.result(), /They scored!/);
    assert.match(game.result(), /-7/);
    assert.equal(game.clips.at(-1), 'they-scored');
    game.button('Next');
    assert.equal(game.phase(), 'choose');
    game.button('Deep');
    assert.deepEqual(game.end(), { score:0, plays:plays + 1 });
  });
}

test('ending a defensive possession keeps the touchdown', t => {
  const game = field(t);
  touchdown(game);
  game.button('Next');
  assert.deepEqual(game.end(), { score:7, plays:game.spent() });
});
