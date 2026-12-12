import { RULES } from './rules.js';
import { LEVELS, startLevel, answer, afterExplanation, isSpeed, inTime, shuffle, SPEED_MS, TAP_SPEED_MS } from './levels.js';
import { createWallet } from './wallet.js';
import { audioReady, play, stopAudio } from './audio.js';
import { hasSpeech, listen } from './speech.js';
import { startGame } from './game.js';
import { cleanInitials } from './board-rules.js';
import { fetchBoard, localBoard } from './board.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const cache = new Map();
// Keep this session playable if the browser denies persistent storage.
const storage = {
  getItem(key) {
    if (cache.has(key)) return cache.get(key);
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setItem(key, value) {
    try { localStorage.setItem(key, value); cache.delete(key); } catch { cache.set(key, value); }
  },
};
const wallet = createWallet(storage);
function learnedRules() {
  try { return new Set(JSON.parse(storage.getItem('bears.learned') || '[]')); } catch { return new Set(); }
}
const learned = learnedRules();
const forceTap = new URLSearchParams(location.search).get('mode') === 'tap';
let preferred = storage.getItem('bears.mode') || (hasSpeech ? 'mic' : 'tap');
let micFailed = false, scene = new AbortController();
const mode = () => (forceTap || !hasSpeech || micFailed) ? 'tap' : preferred;
const icon = (name, cls = '') => `<svg aria-hidden="true" class="icon ${cls}" viewBox="0 0 24 24"><use href="#i-${name}"/></svg>`;
const art = (id, cls) => `<svg aria-hidden="true" class="${cls}"><use href="#${id}"/></svg>`;
const levelIcons = ['book','easy','mix','speed','bolt'];
const descriptions = ['Rule by rule','In order','Random order','Beat the clock','Timed shuffle'];
const arrow = icon('chev');

function refresh() {
  $('#money').textContent = wallet.get();
  $('#balance').setAttribute('aria-label', wallet.get() + ' footballs');
}
function switchView(name) {
  scene.abort(); stopAudio(); scene = new AbortController();
  document.body.dataset.screen = name;
  main.dataset.state = name === 'round' ? 'playing' : 'done';
  main.className = name;
  $('#mode').hidden = name !== 'home';
  $('#status').textContent = '';
  window.scrollTo(0,0);
  main.focus({ preventScroll: true });
  return scene.signal;
}
function delay(ms, signal) {
  return new Promise(resolve => {
    const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); };
    const timer = setTimeout(finish, ms);
    if (signal.aborted) finish();
    else signal.addEventListener('abort', finish, { once:true });
  });
}
function award(n) {
  if (!n) return;
  wallet.add(n); refresh();
  const fly = document.createElement('div');
  fly.className = 'football-fly';
  fly.innerHTML = art('football','small-ball') + '+' + n;
  const dest = $('#balance').getBoundingClientRect();
  fly.style.setProperty('--dest-x', dest.left + dest.width / 2 - innerWidth / 2 + 'px');
  fly.style.setProperty('--dest-y', dest.top - innerHeight * .52 + 'px');
  document.body.append(fly);
  setTimeout(() => fly.remove(), 850);
}
function coach() {
  return `<div class="coach">${art('bear','coach-head')}<span class="waves"><i></i><i></i><i></i></span></div>`;
}
const markings = `<svg class="markings" viewBox="0 0 460 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
 <path d="M8 186q84 4 97-42t78-41m-13-9 14 8-12 12M299 65q55-48 109-17l-6-13m6 13-17 3" stroke-dasharray="6 7"/>
 <path d="m58 119 12 12m0-12-12 12m287 40 13 13m0-13-13 13M112 42l12 12m0-12-12 12"/>
 <circle cx="74" cy="166" r="7"/><circle cx="276" cy="36" r="7"/><circle cx="371" cy="122" r="7"/>
 </g></svg>`;

function home() {
  switchView('home'); refresh();
  const toggle = $('#mode');
  const current = mode();
  toggle.innerHTML = icon(micFailed ? 'muted' : current === 'mic' ? 'mic' : 'hand') + '<span>' + (current === 'mic' ? 'Mic' : 'Tap') + ' mode</span>';
  toggle.disabled = forceTap || !hasSpeech || micFailed;
  toggle.setAttribute('aria-label', current === 'mic' ? 'Mic mode. Switch to tap' : 'Tap mode. Switch to microphone');
  toggle.onclick = () => { preferred = current === 'mic' ? 'tap' : 'mic'; storage.setItem('bears.mode', preferred); home(); };
  main.innerHTML = `<section class="hero">
    <div class="hero-copy"><h1>BEARS <em>RULES</em></h1><p>Walnut Acres 3rd Grade Bears</p></div>
    <div class="hero-art">${markings}<div class="hero-disc"></div>${art('bear','mascot')}</div></section>
    <div class="dashboard"><section class="practice"><div class="section-head"><h2>Practice</h2><span class="rule-tally">${icon('star')} ${learned.size}/9 learned</span></div>
    <div class="levels">${LEVELS.map((name,i) => `<button class="level level-${i}" data-level="${i}">
      <span class="level-icon">${icon(levelIcons[i])}</span><span class="level-text"><strong>${name}</strong><small>${descriptions[i]}</small></span>${arrow}</button>`).join('')}</div></section>
    <section class="arcade"><div class="section-head"><h2>Arcade</h2></div><div class="arcade-card">
    <div class="field-art" aria-hidden="true"><div class="yard yard-l">10</div><div class="yard yard-r">20</div>${markings}<div class="speed-lines"></div>${art('football','feature-ball')}</div>
    <div class="arcade-copy"><h3>Flag football</h3><p>One football per play</p><button id="play" class="play-btn ${wallet.get() ? '' : 'empty'}" aria-label="${wallet.get() ? 'Play flag football' : 'Earn a football in practice'}">
    <span>▶ &nbsp;Play</span><span>${art('football','small-ball')} ${wallet.get()}</span></button>
    ${wallet.get() ? '' : '<small class="earn-hint"><b>↖</b> Earn footballs in practice</small>'}</div></div>
    <button id="board" class="board-link"><span class="cup-box">${icon('cup')}</span><strong>Board</strong>${arrow}</button></section></div>`;
  main.querySelectorAll('[data-level]').forEach(button => {
    const i = Number(button.dataset.level);
    button.onclick = () => i ? runLevel(LEVELS[i]) : grid();
  });
  $('#play').onclick = () => wallet.get() ? game() : grid();
  $('#board').onclick = () => board();
}

function grid() {
  switchView('grid');
  const first = RULES.find(r => !learned.has(r.n))?.n;
  main.innerHTML = `<section class="sheet"><div class="section-head"><h1>Learn the rules</h1><span class="rule-tally">${icon('star')} ${learned.size}/9</span></div>
  <div class="rule-grid">${RULES.map(({n}) => `<button data-rule="${n}" aria-label="Rule ${n}${learned.has(n) ? ', learned' : ''}" class="${n === first ? 'next-rule' : ''}">
  <small>RULE</small><b>${n}</b>${learned.has(n) ? icon('star') : n === first ? icon('arrow') : ''}</button>`).join('')}</div></section>`;
  main.querySelectorAll('[data-rule]').forEach(b => { b.onclick = () => runLevel('Learn', Number(b.dataset.rule)); });
}
function dots(state) {
  const learn = state.level === 'Learn';
  const count = learn ? 3 : 9;
  return `<div class="dots" aria-label="${learn ? state.practice : state.results.filter(Boolean).length} of ${count} correct">${Array.from({length:count}, (_,i) => {
    const got = learn ? (i < state.practice ? true : undefined) : state.results[i];
    return '<i class="' + (got === undefined ? '' : got ? 'got' : 'missed') + '"></i>';
  }).join('')}</div>`;
}
function roundLayout(state, rule) {
  main.innerHTML = `<section class="round-card"><div class="round-head"><span>${icon(levelIcons[LEVELS.indexOf(state.level)])} ${state.level}</span><div id="pips">${dots(state)}</div></div>
  <div class="round-body">${coach()}<h1>${rule.call}</h1><h2 id="response"></h2><div id="feedback"></div>
  <div id="turn"></div><p id="caption"></p></div></section>`;
}
function showHint(rule, fade = false) {
  const node = $('#response');
  node.textContent = rule?.response || '';
  node.className = fade ? 'faded' : '';
}
function choiceButtons(rule) {
  const others = shuffle(RULES.filter(r => r.n !== rule.n)).slice(0,2);
  return shuffle([rule, ...others]).map(r => `<button data-choice="${r.n}">${r.response}</button>`).join('');
}

// Choices are visible during the call. An early tap is latched until the audio ends.
function tapTurn(rule, level, signal) {
  const turn = $('#turn');
  turn.innerHTML = `<div class="choices">${choiceButtons(rule)}</div>`;
  let resolve, timer, closed = false;
  const tapped = new Promise(done => { resolve = done; });
  function finish(n) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    resolve({ n, at: performance.now() });
    turn.querySelectorAll('button').forEach(b => { b.disabled = true; b.classList.toggle('selected', Number(b.dataset.choice) === n); });
  }
  function cancel() { finish(-1); }
  signal.addEventListener('abort', cancel, { once:true });
  turn.querySelectorAll('button').forEach(b => { b.onclick = () => finish(Number(b.dataset.choice)); });
  return async clipEnd => {
    main.dataset.state = 'tap';
    if (!closed) {
      const limit = isSpeed(level) ? TAP_SPEED_MS : 15000;
      timer = setTimeout(() => finish(0), Math.max(0, clipEnd + limit + 1 - performance.now()));
    }
    const { n, at } = await tapped;
    if (n === -1) return 'cancel';
    if (!inTime(level, 'tap', clipEnd, at)) return 'late';
    return n === rule.n ? 'correct' : 'miss';
  };
}
function bar(level, duration, clipEnd) {
  if (!isSpeed(level)) return;
  const node = document.createElement('div');
  node.className = 'timer-bar';
  node.innerHTML = '<i></i>';
  node.style.setProperty('--duration', duration + 'ms');
  node.style.setProperty('--elapsed', Math.min(0, clipEnd - performance.now()) + 'ms');
  $('#turn').prepend(node);
}

async function attempt(state, rule, signal) {
  main.dataset.state = 'playing';
  showHint(state.level === 'Learn' && state.phase !== 'final' ? rule : null, true);
  const tap = mode() === 'tap' ? tapTurn(rule, state.level, signal) : null;
  if (tap && micFailed) $('#caption').innerHTML = icon('muted') + ' Tap your answer';
  await play('rule' + rule.n + '-call');
  const clipEnd = performance.now();
  if (signal.aborted) return 'cancel';
  if (tap) { bar(state.level, TAP_SPEED_MS, clipEnd); return tap(clipEnd); }
  main.dataset.state = 'listening';
  $('#turn').innerHTML = `<button class="mic-btn" aria-label="Restart microphone">${icon('mic')}</button>
    <button class="text-btn tap-instead">Use tap</button>`;
  bar(state.level, SPEED_MS, clipEnd);
  const micSession = new AbortController();
  const stop = () => micSession.abort();
  signal.addEventListener('abort', stop, { once:true });
  const mic = listen({ rule:rule.n, level:state.level, clipEnd, signal:micSession.signal,
    caption: text => { if (!signal.aborted) $('#caption').textContent = text; } });
  $('.mic-btn').onclick = mic.restart;
  let manual = false;
  $('.tap-instead').onclick = () => { manual = true; stop(); };
  const result = await mic.result;
  signal.removeEventListener('abort', stop);
  if (signal.aborted || (!manual && result !== 'fallback')) return result;
  if (manual) { preferred = 'tap'; storage.setItem('bears.mode', 'tap'); }
  else micFailed = true;
  $('#caption').innerHTML = icon('muted') + ' Tap your answer';
  const fallback = tapTurn(rule, state.level, signal);
  bar(state.level, TAP_SPEED_MS, clipEnd);
  return fallback(clipEnd);
}
async function runLevel(level, chosen = 1) {
  const signal = switchView('round');
  let state = startLevel(level, chosen);
  if (level === 'Learn') {
    const rule = RULES[chosen-1];
    roundLayout(state, rule); showHint(rule);
    await play('rule' + chosen + '-pair');
    if (signal.aborted) return;
    await play('now-your-turn');
  }
  while (!signal.aborted && state.phase !== 'done') {
    const n = state.order[state.index], rule = RULES[n-1];
    roundLayout(state, rule);
    const result = await attempt(state, rule, signal);
    if (signal.aborted) return;
    const correct = result === 'correct';
    const next = answer(state, correct);
    main.dataset.state = correct ? 'correct' : 'miss';
    $('#turn').replaceChildren();
    $('#caption').textContent = '';
    $('#feedback').innerHTML = correct ? icon('check','big-check') : '<span class="retry-symbol">↻</span>';
    $('#status').textContent = correct ? 'Correct!' : result === 'late' ? 'Too slow' : 'Try again';
    $('#pips').innerHTML = dots(next);
    award(next.earned - state.earned);
    if (level === 'Learn' && next.phase === 'done') {
      learned.add(n); storage.setItem('bears.learned', JSON.stringify([...learned]));
    }
    await play(correct ? 'nice' : result === 'late' ? 'too-slow' : 'try-again');
    if (signal.aborted) return;
    if (!correct && (level === 'Learn' || state.retry)) {
      main.dataset.state = 'playing'; $('#feedback').replaceChildren(); showHint(rule);
      await play('rule' + n + '-pair');
      if (signal.aborted) return;
    }
    state = next;
    if (state.phase === 'explain') {
      main.dataset.state = 'explain'; $('#feedback').replaceChildren(); showHint(rule);
      $('#turn').innerHTML = '<button class="text-btn" id="skip">Skip →</button>';
      $('#skip').onclick = stopAudio;
      await play('rule' + n + '-explain');
      if (signal.aborted) return;
      $('#turn').replaceChildren(); showHint(null); main.dataset.state = 'playing';
      await play('one-more-time');
      state = afterExplanation(state);
    } else if (state.phase !== 'done') await delay(400, signal);
  }
  if (!signal.aborted) finishLevel(state, chosen);
}

function finishLevel(state, chosen) {
  const signal = switchView('summary');
  const learn = state.level === 'Learn';
  const right = state.results.filter(Boolean).length;
  const next = RULES.find(r => r.n > chosen && !learned.has(r.n)) || RULES.find(r => !learned.has(r.n)) || RULES[chosen];
  main.innerHTML = `<section class="sheet celebration">${coach()}<h1>${learn ? 'Rule ' + chosen + ' learned!' : 'Level complete!'}</h1>
  <div class="stars" aria-label="${learn ? 1 : right} stars">${Array.from({length:learn ? 1 : 9},(_,i) => icon('star',learn || i < right ? 'filled' : '')).join('')}</div>
  <div class="earn-total">${art('football','small-ball')} +<strong id="count">0</strong></div>
  <div class="actions">${learn ? (next ? '<button class="primary" id="next">Next rule →</button>' : '') : '<button class="primary" id="again">Play again</button><button id="go-play">Go play</button>'}
  <button id="go-home">Home</button></div></section>`;
  $('#go-home').onclick = home;
  if ($('#next')) $('#next').onclick = () => runLevel('Learn', next.n);
  if ($('#again')) $('#again').onclick = () => runLevel(state.level);
  if ($('#go-play')) { $('#go-play').disabled = !wallet.get(); $('#go-play').onclick = game; }
  if (!learn) play('level-complete');
  const count = $('#count');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) count.textContent = state.earned;
  else (async () => { for (let i=0; i<=state.earned && !signal.aborted; i++) { count.textContent = i; await delay(55, signal); } })();
}

function game() {
  const signal = switchView('game-screen');
  startGame({ main, wallet, refresh, signal, audio:play, onEnd: drive => {
    if (!drive.plays) return home();
    const best = Math.max(Number(storage.getItem('bears.best')) || 0, drive.score);
    storage.setItem('bears.best', best);
    const initials = cleanInitials(storage.getItem('bears.initials'));
    if (initials) driveDone(drive, initials);
    else enterInitials(drive);
  } });
}
function enterInitials(drive) {
  switchView('initials');
  const existing = cleanInitials(storage.getItem('bears.initials')) || '';
  main.innerHTML = `<section class="sheet centered">${icon('cup','large-icon')}
  ${drive ? '<p class="drive-line">Drive score <b>' + drive.score + '</b> · Best <b>' + storage.getItem('bears.best') + '</b></p>' : ''}
  <h1>Your initials</h1><form><label for="letters">Pick 2–3 letters</label>
  <input id="letters" aria-describedby="initial-error" class="letter-boxes" maxlength="3" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${existing}">
  <p id="initial-error" role="status"></p><button class="primary">Save initials</button></form></section>`;
  const input = $('#letters');
  input.oninput = () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g,''); $('#initial-error').textContent = ''; };
  main.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const initials = cleanInitials(input.value);
    if (!initials) { $('#initial-error').textContent = 'Try another set of letters'; input.focus(); return; }
    storage.setItem('bears.initials', initials);
    if (drive) driveDone(drive, initials); else board();
  };
}
function driveDone(drive, initials) {
  const signal = switchView('summary');
  const submitted = fetchBoard(storage, { initials, score:drive.score, plays:drive.plays });
  main.innerHTML = `<section class="sheet centered">${icon('cup','large-icon')}<h1>Drive complete</h1>
    <strong class="giant">${drive.score}</strong><p>Personal best · ${storage.getItem('bears.best')}</p>
    <div class="actions"><button class="primary" id="see-board">Board →</button><button id="drive-home">Home</button></div></section>`;
  $('#drive-home').onclick = home;
  $('#see-board').onclick = () => board(submitted);
  submitted.then(() => { if (!signal.aborted) $('#status').textContent = 'Drive score saved'; });
}

async function board(pending) {
  const signal = switchView('board-screen');
  const initials = cleanInitials(storage.getItem('bears.initials'));
  main.innerHTML = `<section class="sheet board-sheet"><div class="section-head"><h1>Board</h1><span id="offline"></span></div>
  <div class="team-total">${art('football','small-ball')}<span>Team points<strong id="team"></strong></span></div><ol id="ranking"></ol>
  <div class="personal"><strong>Personal best · ${Number(storage.getItem('bears.best')) || 0}</strong><button class="text-btn" id="edit">Edit initials</button></div></section>`;
  $('#edit').onclick = () => enterInitials(null);
  function render(data) {
    $('#team').textContent = data.total;
    $('#offline').innerHTML = data.offline ? '<span aria-label="Local board" title="Local board">' + icon('cloud') + '</span>' : '';
    $('#ranking').innerHTML = '';
    for (const [i,row] of data.top.entries()) {
      const li = document.createElement('li');
      if (initials === row.initials) li.className = 'own';
      for (const value of [i+1, row.initials, row.score]) {
        const b = document.createElement('b'); b.textContent = value; li.append(b);
      }
      $('#ranking').append(li);
    }
    if (!data.top.length) $('#ranking').innerHTML = '<li class="empty-board">Finish a drive to score</li>';
  }
  render(localBoard(storage));
  const data = await (pending || fetchBoard(storage));
  if (!signal.aborted) render(data);
}
$('#home').onclick = home;
refresh();
await audioReady;
home();
