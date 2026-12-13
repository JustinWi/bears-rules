import { RULES } from './rules.js';
import { LEVELS, startLevel, answer, afterExplanation, isSpeed, inTime, shuffle, SPEED_MS, TAP_SPEED_MS } from './levels.js';
import { firstUnlearned, ruleUnlocked, levelDone, levelUnlocked, currentLevel } from './progress.js';
import { createWallet } from './wallet.js';
import { audioReady, play, stopAudio, primeAudio } from './audio.js';
import { hasSpeech, appleSpeech, listen, warmMic } from './speech.js';
import { startGame, confetti } from './game.js';
import { cleanInitials } from './board-rules.js';
import { fetchBoard, localBoard } from './board.js';
import { SUMMARIES, skipUnlocked, explainArt } from './explain.js';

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
function savedSet(key) {
  try { return new Set(JSON.parse(storage.getItem(key) || '[]')); } catch { return new Set(); }
}
const learned = savedSet('bears.learned'), cleared = savedSet('bears.cleared');
const unlockAll = new URLSearchParams(location.search).get('unlock') === 'all';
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
function switchView(name, back = home) {
  scene.abort(); stopAudio(); scene = new AbortController();
  document.body.dataset.screen = name;
  main.dataset.state = name === 'round' ? 'playing' : 'done';
  main.className = name;
  $('#back').hidden = name === 'home';
  $('#back').onclick = back;
  $('#home').hidden = name !== 'home';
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
let awardTimer;
function award(n) {
  if (!n) return;
  wallet.add(n); refresh();
  const balance = $('#balance'), bubble = $('#award-bubble');
  const message = '+' + n + (n === 1 ? ' play' : ' plays');
  $('#status').textContent = message;
  balance.classList.remove('bump');
  bubble.hidden = true;
  void balance.offsetWidth;
  balance.classList.add('bump');
  bubble.innerHTML = art('football','small-ball') + message;
  bubble.hidden = false;
  clearTimeout(awardTimer);
  awardTimer = setTimeout(() => { bubble.hidden = true; balance.classList.remove('bump'); }, 1600);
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

function levelButton(i, current) {
  const open = levelUnlocked(i, learned, cleared, unlockAll);
  const marker = !open ? 'lock' : i === current ? 'play' : levelDone(i, learned, cleared) ? 'check' : 'play';
  return `<button class="level level-${i} ${i === current ? 'current-level' : ''}" data-level="${i}" ${open ? '' : 'disabled'}>
    <span class="level-icon">${icon(levelIcons[i])}</span><span class="level-text"><strong>${LEVELS[i]}</strong>
    <small>${descriptions[i]}</small></span>${icon(marker)}</button>`;
}

function home() {
  switchView('home'); refresh();
  const toggle = $('#mode');
  const current = mode();
  toggle.innerHTML = icon(micFailed ? 'muted' : current === 'mic' ? 'mic' : 'hand') + '<span>' + (current === 'mic' ? 'Mic' : 'Tap') + ' mode</span>';
  toggle.disabled = forceTap || !hasSpeech || micFailed;
  toggle.setAttribute('aria-label', current === 'mic' ? 'Mic mode. Switch to tap' : 'Tap mode. Switch to microphone');
  toggle.onclick = () => { preferred = current === 'mic' ? 'tap' : 'mic'; storage.setItem('bears.mode', preferred); home(); };
  const active = currentLevel(learned, cleared);
  const others = LEVELS.map((_, i) => i).filter(i => i !== active && i !== active + 1);
  main.innerHTML = `<section class="hero">
    <div class="hero-copy"><h1>BEARS <em>RULES</em></h1><p>Walnut Acres 3rd Grade Bears</p></div>
    <div class="hero-art">${markings}<div class="hero-disc"></div>${art('bear','mascot')}</div></section>
    <div class="dashboard"><section class="practice"><div class="section-head"><h2>Practice</h2><span class="rule-tally">${icon('star')} ${learned.size}/9 learned</span></div>
    <div class="levels">${levelButton(active, active)}${active + 1 < LEVELS.length ? levelButton(active + 1, active) : ''}</div>
    <button id="more" class="more" aria-controls="other-levels" aria-expanded="false">${arrow} More</button>
    <div id="other-levels" class="levels" hidden>${others.map(i => levelButton(i, active)).join('')}</div></section>
    <section class="arcade"><div class="section-head"><h2>Play</h2></div><div class="arcade-card">
    <div class="field-art" aria-hidden="true"><div class="yard yard-l">10</div><div class="yard yard-r">20</div>${markings}<div class="speed-lines"></div>${art('football','feature-ball')}</div>
    <div class="arcade-copy"><h3>Flag football</h3><p>One per snap</p><button id="play" class="play-btn ${wallet.get() ? '' : 'empty'}" aria-label="${wallet.get() ? 'Play flag football' : 'Earn a football in practice'}">
    <span>▶ &nbsp;Play</span><span>${art('football','small-ball')} ${wallet.get()}</span></button>
    ${wallet.get() ? '' : `<span class="earn-hint" role="img" aria-label="Earn footballs in practice">${icon('mic')}${icon('arrow')}${art('football','small-ball')}</span>
    <p id="earn-note" class="earn-note" role="status"></p>`}</div></div>
    <button id="board" class="board-link"><span class="cup-box">${icon('cup')}</span><strong>Board</strong>${arrow}</button></section></div>`;
  $('#more').onclick = () => {
    const list = $('#other-levels');
    list.hidden = !list.hidden;
    $('#more').setAttribute('aria-expanded', String(!list.hidden));
  };
  main.querySelectorAll('[data-level]:enabled').forEach(button => {
    const i = Number(button.dataset.level);
    button.onclick = () => i ? runLevel(LEVELS[i]) : grid();
  });
  $('#play').onclick = () => wallet.get() ? game() : nudgePractice();
  $('#board').onclick = () => board();
}

// Empty wallet: say what to do and point at the current practice level (Learn for new players).
function nudgePractice() {
  const note = $('#earn-note'), target = main.querySelector('.levels .current-level');
  if (!note || !target) return;
  note.innerHTML = `<strong>First, <mark>earn footballs</mark></strong><span>${icon('arrow','note-arrow')}Practice to earn them</span>`;
  main.querySelector('.earn-hint')?.setAttribute('hidden','');
  if (!target.querySelector('.nudge-arrow')) target.insertAdjacentHTML('afterbegin', `<span class="nudge-arrow">${icon('arrow')}</span>`);
  target.classList.remove('nudge'); void target.offsetWidth; target.classList.add('nudge');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block:'nearest', behavior: still ? 'auto' : 'smooth' });
}

function grid() {
  switchView('grid');
  const first = firstUnlearned(learned);
  main.innerHTML = `<section class="sheet"><div class="section-head"><h1>Learn the rules</h1><span class="rule-tally">${icon('star')} ${learned.size}/9</span></div>
  <ol class="rule-list">${RULES.map(({n, response}) => {
    const open = ruleUnlocked(n, learned, unlockAll), done = learned.has(n);
    return `<li><button data-rule="${n}" class="${n === first ? 'next-rule' : ''}" ${open ? '' : 'disabled'}
      aria-label="${open ? 'Play' : 'Locked'} rule ${n}" aria-describedby="rule-response-${n}">
      <span class="check-ring ${done ? 'checked' : ''}">${done ? icon('check') : ''}</span>
      <span class="rule-copy"><strong>Rule ${n}</strong><small id="rule-response-${n}">${response}</small></span>
      <span class="rule-action">${icon(open ? 'play' : 'lock')}</span></button></li>`;
  }).join('')}</ol></section>`;
  main.querySelectorAll('[data-rule]:enabled').forEach(b => { b.onclick = () => runLevel('Learn', Number(b.dataset.rule)); });
}
function dots(state, feedback) {
  if (state.level === 'Learn') {
    if (state.phase === 'final' || state.phase === 'done') return '';
    const count = state.practice;
    const pips = [0,1,2].map(i => {
      if (i < count) {
        const pop = feedback === 'correct' && i === count-1;
        return `<i class="got ${pop ? 'just-filled' : ''}">${icon('check')}</i>`;
      }
      return `<i class="${!feedback && i === count ? 'current' : ''}"></i>`;
    });
    return `<div class="dots learn-dots" aria-label="${count} of 3 correct">${pips.join('')}<b>${feedback === 'correct' ? count : count+1}/3</b></div>`;
  }
  return `<div class="dots" aria-label="${state.results.filter(Boolean).length} of 9 correct">${Array.from({length:9}, (_,i) => {
    const got = state.results[i];
    return `<i class="${got === undefined ? '' : got ? 'got' : 'missed'}"></i>`;
  }).join('')}</div>`;
}
function roundLayout(state, rule, preview = false) {
  main.innerHTML = `<section class="round-card"><div class="round-head"><span>${icon(levelIcons[LEVELS.indexOf(state.level)])} ${state.level}</span><div id="pips">${preview ? '' : dots(state)}</div></div>
  <div class="round-body">${coach()}<h1>${rule.call}</h1><h2 id="response"></h2><div id="feedback"></div>
  <div id="mic-status" role="status"></div><div id="turn"></div><p id="caption"></p></div></section>`;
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
// Apple's recognizer opens inside the kid's tap, after the clip has finished, so start() runs in
// the gesture and each turn uses one mic session. iOS Chrome shows its mic banner once per tap.
function talkTap(level, clipEnd, signal, useTap, open) {
  if (signal.aborted) return { result: Promise.resolve('cancel') };
  main.dataset.state = 'mic-tap';
  $('#turn').innerHTML = `<button class="talk-btn">${icon('mic')}<span>Tap, then talk</span></button>
    <div class="mic-actions"><button class="text-btn tap-instead">Use tap</button></div>`;
  $('.tap-instead').onclick = useTap;
  bar(level, TAP_SPEED_MS, clipEnd);
  const talk = $('.talk-btn');
  return new Promise(resolve => {
    const limit = isSpeed(level) ? TAP_SPEED_MS : 15000;
    const timer = setTimeout(() => done({ result: Promise.resolve(isSpeed(level) ? 'late' : 'miss') }),
      Math.max(0, clipEnd + limit + 1 - performance.now()));
    function done(mic) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      talk.onclick = null;
      talk.remove();
      resolve(mic);
    }
    function cancel() { done({ result: Promise.resolve('cancel') }); }
    signal.addEventListener('abort', cancel, { once:true });
    talk.onclick = () => done(open());
  });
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
  const status = $('#mic-status');
  function waitForMic() {
    main.dataset.state = 'mic-wait';
    status.removeAttribute('aria-label');
    status.innerHTML = `<i class="wait-ring"></i>${icon('mic')} Wait…`;
    $('#turn .timer-bar')?.remove();
  }
  const micSession = new AbortController();
  const stop = () => micSession.abort();
  signal.addEventListener('abort', stop, { once:true });
  let manual = false;
  const useTap = () => { manual = true; stop(); };
  const open = () => listen({ rule:rule.n, level:state.level, clipEnd, signal:micSession.signal,
    onReady: at => {
      main.dataset.state = 'listening';
      status.setAttribute('aria-label','Listening');
      status.innerHTML = `<i class="record-dot"></i>${icon('mic')}<span class="sound-bars"><i></i><i></i><i></i><i></i></span> Talk!`;
      bar(state.level, SPEED_MS, at);
    },
    caption: text => { if (!signal.aborted) $('#caption').textContent = text; } });
  let mic;
  if (appleSpeech) {
    await delay(400, micSession.signal);
    mic = await talkTap(state.level, clipEnd, micSession.signal, useTap, () => { waitForMic(); return open(); });
  } else {
    waitForMic();
    $('#turn').innerHTML = '<div class="mic-actions"><button class="text-btn restart-mic">Restart mic</button><button class="text-btn tap-instead">Use tap</button></div>';
    mic = open();
    $('.restart-mic').onclick = () => { waitForMic(); mic.restart(); };
    $('.tap-instead').onclick = useTap;
  }
  const result = await mic.result;
  status.replaceChildren();
  status.removeAttribute('aria-label');
  signal.removeEventListener('abort', stop);
  if (signal.aborted || (!manual && result !== 'fallback')) return result;
  if (manual) { preferred = 'tap'; storage.setItem('bears.mode', 'tap'); }
  else micFailed = true;
  $('#caption').innerHTML = icon('muted') + ' Tap your answer';
  const fallback = tapTurn(rule, state.level, signal);
  bar(state.level, TAP_SPEED_MS, clipEnd);
  return fallback(clipEnd);
}
async function repeatsIntro(signal) {
  main.dataset.state = 'repeats';
  main.innerHTML = `<section class="round-card repeat-card"><button class="repeat-intro" aria-label="Skip intro">
    <span class="intro-pips"><i></i><i></i><i></i></span><b>x3</b></button></section>`;
  const intro = new AbortController();
  const skip = () => { intro.abort(); stopAudio(); };
  signal.addEventListener('abort', skip, { once:true });
  $('.repeat-intro').onclick = skip;
  play('now-your-turn');
  await delay(1200, intro.signal);
  signal.removeEventListener('abort', skip);
}
// What the rule means: picture, then the spoken words as bullets. Skip unlocks after a small scroll.
// Keyboard or screen reader activation of the locked button scrolls to the words, so nobody is stuck.
async function explainRule(state, rule, signal) {
  main.dataset.state = 'explain';
  main.innerHTML = `<section class="round-card explain-card"><div class="round-head"><span>${icon(levelIcons[0])} ${state.level}</span></div>
  <div class="explain-top">${coach()}<div><h1>${rule.call}</h1><h2 id="response">${rule.response}!</h2></div></div>
  <div class="explain-scroll" tabindex="0" role="region" aria-label="What it means">
    <div class="explain-art">${explainArt(rule.n)}</div>
    <span class="scroll-cue" aria-hidden="true">${icon('chev')}</span>
    <ul class="explain-points">${SUMMARIES[rule.n].map(line => `<li>${line}</li>`).join('')}</ul>
  </div>
  <div class="explain-bar"><button id="skip" class="locked" aria-disabled="true">${icon('lock')}<span>Skip</span></button></div></section>`;
  const region = $('.explain-scroll'), skip = $('#skip');
  let open = false, talking = true, finish;
  const done = new Promise(resolve => { finish = resolve; });
  const label = () => { skip.innerHTML = `<span>${talking ? 'Skip' : 'Next'}</span>${icon('arrow')}`; };
  function check() {
    if (open || !skipUnlocked(region.scrollTop, region.scrollHeight, region.clientHeight)) return;
    open = true;
    skip.removeAttribute('aria-disabled');
    skip.className = 'primary unlocked';
    region.classList.add('read');
    label();
  }
  region.addEventListener('scroll', check, { passive:true });
  skip.onclick = event => {
    if (open) return finish();
    if (event.detail === 0) {
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      region.scrollTo({ top: $('.explain-points').offsetTop - 8, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    region.classList.remove('nudge'); void region.offsetWidth; region.classList.add('nudge');
    $('#status').textContent = 'Scroll down first';
  };
  signal.addEventListener('abort', finish, { once:true });
  check();
  play('rule' + rule.n + '-explain').then(() => { talking = false; if (open && !signal.aborted) label(); });
  await done;
  signal.removeEventListener('abort', finish);
  stopAudio();
}
async function runLevel(level, chosen = 1) {
  if (!levelUnlocked(LEVELS.indexOf(level), learned, cleared, unlockAll)) return;
  if (level === 'Learn' && !ruleUnlocked(chosen, learned, unlockAll)) return;
  const signal = switchView('round', level === 'Learn' ? grid : home);
  let state = startLevel(level, chosen);
  if (mode() === 'mic') {
    roundLayout(state, RULES[state.order[0]-1], true);
    primeAudio();
    // Apple opens the mic only from each turn's tap: a warm-up session would be cut short.
    if (!appleSpeech) {
      const permitted = await warmMic(signal);
      if (signal.aborted) return;
      if (!permitted) micFailed = true;
    }
  }
  if (level === 'Learn') {
    const rule = RULES[chosen-1];
    roundLayout(state, rule, true); showHint(rule);
    await play('rule' + chosen + '-pair');
    if (signal.aborted) return;
    await repeatsIntro(signal);
  }
  while (!signal.aborted && state.phase !== 'done') {
    const n = state.order[state.index], rule = RULES[n-1];
    main.dataset.state = 'playing';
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
    $('#pips').innerHTML = dots(next, main.dataset.state);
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
      await explainRule(state, rule, signal);
      if (signal.aborted) return;
      roundLayout(state, rule, true); main.dataset.state = 'playing';
      await play('one-more-time');
      state = afterExplanation(state);
    } else if (state.phase !== 'done') await delay(400, signal);
  }
  if (!signal.aborted) finishLevel(state, chosen);
}

function finishLevel(state, chosen) {
  const learn = state.level === 'Learn';
  const signal = switchView('summary', learn ? grid : home);
  if (!learn) { cleared.add(state.level); storage.setItem('bears.cleared', JSON.stringify([...cleared])); }
  const right = state.results.filter(Boolean).length;
  const next = firstUnlearned(learned);
  main.innerHTML = `<section class="sheet celebration">${coach()}<h1>${learn ? 'Rule ' + chosen + ' learned!' : 'Level complete!'}</h1>
  <div class="stars" aria-label="${learn ? 1 : right} stars">${Array.from({length:learn ? 1 : 9},(_,i) => icon('star',learn || i < right ? 'filled' : '')).join('')}</div>
  <div class="earn-total">${art('football','small-ball')} +<strong id="count">0</strong></div>
  <div class="actions">${learn ? (next ? '<button class="primary" id="next">Next rule →</button>' : '') : '<button class="primary" id="again">Play again</button><button id="go-play">Go play</button>'}
  <button id="go-home">Home</button></div></section>`;
  $('#go-home').onclick = home;
  if ($('#next')) $('#next').onclick = () => runLevel('Learn', next);
  if ($('#again')) $('#again').onclick = () => runLevel(state.level);
  if ($('#go-play')) { $('#go-play').disabled = !wallet.get(); $('#go-play').onclick = game; }
  if (!learn) play('level-complete');
  const count = $('#count');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) count.textContent = state.earned;
  else (async () => { for (let i=0; i<=state.earned && !signal.aborted; i++) { count.textContent = i; await delay(55, signal); } })();
}

function game() {
  const signal = switchView('game-screen', () => $('#end-drive').click());
  startGame({ main, wallet, storage, refresh, signal, audio:play, onEnd: drive => {
    if (!drive.plays) return home();
    const previousBest = Number(storage.getItem('bears.best.v2')) || 0;
    const isNewBest = drive.plays > 0 && drive.score > 0 && drive.score > previousBest;
    storage.setItem('bears.best.v2', Math.max(previousBest, drive.score));
    if (isNewBest) return highScore(drive);
    const initials = cleanInitials(storage.getItem('bears.initials'));
    if (initials) driveDone(drive, initials);
    else enterInitials(drive);
  } });
}
function initialsForm(posting = false) {
  const existing = cleanInitials(storage.getItem('bears.initials')) || '';
  return `<form><label for="letters">${posting ? 'Post it for the team?' : 'Pick 2–3 letters'}</label>
  <input id="letters" aria-describedby="initial-error" class="letter-boxes" maxlength="3" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${existing}">
  <p id="initial-error" role="status"></p><button class="primary">${posting ? 'Post' : 'Save initials'}</button>
  ${posting ? '<button type="button" class="text-btn" id="not-now">Not now</button>' : ''}</form>`;
}
function bindInitials(onSave) {
  const input = $('#letters');
  input.oninput = () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g,''); $('#initial-error').textContent = ''; };
  main.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const initials = cleanInitials(input.value);
    if (!initials) { $('#initial-error').textContent = 'Try another set of letters'; input.focus(); return; }
    storage.setItem('bears.initials', initials);
    onSave(initials);
  };
}
function enterInitials(drive) {
  switchView('initials');
  main.innerHTML = `<section class="sheet centered">${icon('cup','large-icon')}
  ${drive ? '<p class="drive-line">Drive score <b>' + drive.score + '</b> · Best <b>' + storage.getItem('bears.best.v2') + '</b></p>' : ''}
  <h1>Your initials</h1>${initialsForm()}</section>`;
  bindInitials(initials => drive ? driveDone(drive, initials) : board());
}
async function highScore(drive) {
  const signal = switchView('high-score');
  main.innerHTML = `<section class="sheet record-sheet"><div class="record-banner">${icon('cup','record-cup')}
    <h1>New high score!</h1><strong class="record-score">${drive.score}</strong></div>
    <div class="post-card" hidden>${initialsForm(true)}</div></section>`;
  bindInitials(initials => board(fetchBoard(storage, { initials, score:drive.score, plays:drive.plays })));
  $('#not-now').onclick = home;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    confetti($('.record-banner'));
    await delay(1500, signal);
  }
  if (!signal.aborted) $('.post-card').hidden = false;
}
function driveDone(drive, initials) {
  const signal = switchView('summary');
  const submitted = fetchBoard(storage, { initials, score:drive.score, plays:drive.plays });
  main.innerHTML = `<section class="sheet centered">${icon('cup','large-icon')}<h1>Drive complete</h1>
    <strong class="giant">${drive.score}</strong><p>Personal best · ${storage.getItem('bears.best.v2')}</p>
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
  <div class="personal"><strong>Personal best · ${Number(storage.getItem('bears.best.v2')) || 0}</strong><button class="text-btn" id="edit">Edit initials</button></div></section>`;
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
