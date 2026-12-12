import { MAX_PLAYS_PER_DRIVE } from './board-rules.js';
import { newDrive, afterOffense, afterDefense, yardsToGo, WIDTH, START, GOAL, TD_POINTS } from './drive.js';
import { newDefense, chase, twist, breakFree, rivalPose } from './defense.js';
import { fieldTutorial } from './tutorial.js';

const HEIGHT = 54, RUN_SPEED = 8.4;
const routes = {
  Run: '<path d="M10 28V18l12-8V3m-5 5 5-5 4 5"/>',
  Quick: '<path stroke-dasharray="3 3" d="m7 28 12-13"/><path d="m14 17 7-4-2-8m-4 4 4-4 5 3"/>',
  Deep: '<path stroke-dasharray="3 3" d="M6 28Q0 6 24 5"/><path d="m18 2 7 3-3 7"/>',
};

function moveTo(actor, x, y, speed, dt) {
  const dx = x - actor.x, dy = y - actor.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.001) return;
  const amount = Math.min(1, speed * dt / distance);
  actor.x += dx * amount;
  actor.y += dy * amount;
}

export function startGame({ main, wallet, storage, refresh, audio, signal, onEnd }) {
  main.dataset.state = 'playing';
  main.innerHTML = `<section class="game"><div class="game-head"><h1>Flag football</h1>
    <strong id="drive-total"></strong><button id="end-drive" class="text-btn">End drive</button></div>
    <div class="field"><canvas tabindex="0" aria-label="Football field. Drag to run, or use arrow keys. Tap a receiver or press 1 or 2 to pass."></canvas>
    <div id="game-tip" class="game-tip"></div><div id="overlay" class="game-overlay"></div></div></section>`;
  const canvas = main.querySelector('canvas'), ctx = canvas.getContext('2d');
  const overlay = main.querySelector('#overlay'), tip = main.querySelector('#game-tip');
  const totalLabel = main.querySelector('#drive-total');
  const keys = new Set();
  const qb = { x: 16, y: START };
  const runner = { x: 16, y: START };
  const defenders = Array.from({ length: 4 }, () => ({ x: 0, y: 0 }));
  const receivers = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const aim = { x: 0, y: 0, active: false };
  let drive = newDrive(), snap = START, phase, carrier = qb, playCall, elapsed, flight, target;
  let frame = 0, lastTime = 0, summaryTimer, ended = false, paid = false;
  let scaleX = 1, scaleY = 1;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const section = main.querySelector('.game');
  const hint = fieldTutorial(canvas.parentElement, storage);
  let defense, possessions = 0, runStart;

  function setPhase(next) {
    phase = next;
    section.dataset.phase = next;
    hint.hide();
  }
  function beginRun() {
    setPhase('run');
    runStart = { x:carrier.x, y:carrier.y };
    hint.show('run');
    tip.textContent = 'Drag to run';
  }
  function arrange() {
    snap = drive.los;
    defense = null;
    Object.assign(qb, { x:16, y:snap });
    Object.assign(runner, qb);
    const positions = [[7,12], [25,15], [11,26], [23,34]];
    defenders.forEach((d, i) => {
      const [x, depth] = positions[i];
      d.x = x;
      d.y = snap - Math.max(2.5, depth * (snap - GOAL) / (START - GOAL));
    });
    receivers.forEach((r, i) => { r.x = i ? 23 : 9; r.y = snap - 2; });
    carrier = qb;
    aim.active = false;
    keys.clear();
    elapsed = 0;
  }
  function choose() {
    setPhase('choose');
    arrange();
    totalLabel.textContent = drive.score + ' PTS';
    tip.textContent = '';
    overlay.hidden = false;
    overlay.innerHTML = `<div class="play-panel"><h2>Pick a play</h2><div class="play-cards">${Object.entries(routes).map(([name, route]) =>
      `<button data-play="${name}"><svg viewBox="0 0 32 32"><circle cx="7" cy="28" r="2"/>${route}</svg>${name}</button>`).join('')}</div></div>`;
    draw();
  }
  function payForPlay() {
    if (!wallet.spend()) {
      endDrive();
      return false;
    }
    drive.plays++;
    refresh();
    return true;
  }
  function begin(name) {
    if (phase !== 'choose' || !Object.hasOwn(routes, name)) return;
    if (!paid && !payForPlay()) return;
    paid = false;
    playCall = name;
    if (name === 'Run') {
      carrier = runner;
      qb.x -= 1.8;
      qb.y -= 0.5;
      beginRun();
    } else {
      setPhase('pass');
      hint.show('pass');
      tip.textContent = 'Tap a receiver';
    }
    overlay.hidden = true;
    canvas.focus({ preventScroll: true });
    schedule();
  }
  function endDrive() {
    if (ended) return;
    ended = true;
    clearTimeout(summaryTimer);
    cancelAnimationFrame(frame);
    onEnd({ score:drive.score, plays:drive.plays });
  }

  function startDefense() {
    defense = newDefense();
    possessions++;
    snap = START;
    aim.active = false;
    keys.clear();
    setPhase('defense');
    hint.show('defense');
    tip.textContent = 'Catch him!';
    audio('their-ball');
    overlay.hidden = true;
    canvas.focus({ preventScroll:true });
    lastTime = 0;
    draw(); schedule();
  }

  const reasons = { down:'Flag pulled!', out:'Always stay in!', incomplete:'Incomplete', sack:'Sack!',
    touchdown:'Touchdown!', stopped:'Stopped!', scored:'They scored!' };
  function finish(type, pulled) {
    cancelAnimationFrame(frame); frame = 0;
    const touchdown = type === 'touchdown';
    drive = defense ? afterDefense(drive, { type }) : afterOffense(drive, { type, y:carrier.y });
    setPhase('result');
    totalLabel.textContent = drive.score + ' PTS';
    tip.textContent = '';
    overlay.hidden = false;
    const more = wallet.get() > 0 && drive.plays < MAX_PLAYS_PER_DRIVE;
    const coach = touchdown ? '<div class="coach"><svg class="coach-head" aria-hidden="true"><use href="#bear"/></svg><span class="waves"><i></i><i></i><i></i></span></div>' : '';
    let points = '';
    if (touchdown) points = '+' + TD_POINTS;
    if (type === 'scored') points = '-' + TD_POINTS;
    if (type === 'out' || type === 'down') points = drive.gained ? '+' + drive.gained + ' yds' : 'No gain';
    const next = touchdown ? 'Next →' : more ? 'Next play →' : '';
    overlay.innerHTML = `<div class="play-panel score-pop">${coach}<h2>${reasons[type]}</h2>
      ${points ? `<b class="points ${type === 'scored' ? 'loss' : ''}">${points}</b>` : ''}
      ${!defense && !touchdown ? `<p>${yardsToGo(drive.los)} to go</p>` : ''}
      <div class="actions">${next ? `<button data-next class="primary">${next}</button>` : ''}
      <button data-end>End drive</button></div></div>`;
    if (defense) audio(type === 'stopped' ? 'stopped' : 'they-scored');
    if ((type === 'down' || pulled) && !reduced) {
      const flag = document.createElement('i');
      flag.className = 'pulled-flag' + (defense ? ' rival-flag' : '');
      flag.style.left = (pulled?.x ?? carrier.x * scaleX) + 'px';
      flag.style.top = (pulled?.y ?? carrier.y * scaleY) + 'px';
      canvas.parentElement.append(flag);
      flag.addEventListener('animationend', () => flag.remove(), { once:true });
    }
    if (touchdown) {
      audio('touchdown');
      if (!reduced) {
        for (let i = 0; i < 24; i++) {
          const bit = document.createElement('i');
          bit.className = 'confetti';
          bit.style.left = (i * 37 % 100) + '%';
          bit.style.animationDelay = i % 5 * 0.09 + 's';
          bit.style.background = ['#f57635','#fff0cb','#122b49'][i % 3];
          overlay.append(bit);
        }
      }
    }
    if (!more && !touchdown && !defense) summaryTimer = setTimeout(endDrive, 1600);
  }

  function throwTo(index) {
    if (phase !== 'pass') return;
    target = receivers[index];
    flight = { elapsed: 0, duration: 0.25 + Math.hypot(target.x - qb.x, target.y - qb.y) / 24 };
    hint.complete('pass');
    setPhase('flight');
    tip.textContent = '';
  }
  function isCovered(actor, radius) {
    for (const defender of defenders) {
      if (Math.hypot(defender.x - actor.x, defender.y - actor.y) <= radius) return true;
    }
    return false;
  }
  function steer(actor, dt) {
    const dx = Number(keys.has('arrowright') || keys.has('d')) - Number(keys.has('arrowleft') || keys.has('a'));
    const dy = Number(keys.has('arrowdown') || keys.has('s')) - Number(keys.has('arrowup') || keys.has('w'));
    if (dx || dy) moveTo(actor, actor.x + dx, actor.y + dy, RUN_SPEED, dt);
    else if (aim.active) moveTo(actor, aim.x, aim.y, RUN_SPEED, dt);
  }

  function escapeGrab() {
    breakFree(defense);
    setPhase('defense');
    tip.textContent = 'Catch him!';
  }

  function updateDefense(dt) {
    defense.time += dt;
    if (phase === 'grab') {
      defense.grabTime += dt;
      defense.twistIn -= dt;
      if (defense.grabTime >= 2.5) escapeGrab();
      else if (defense.twistIn <= 0) twist(defense);
      return;
    }
    if (!defense.stun) {
      steer(defense.bear, dt);
      defense.bear.x = Math.max(.5, Math.min(WIDTH - .5, defense.bear.x));
      defense.bear.y = Math.max(.5, Math.min(HEIGHT - .5, defense.bear.y));
    }
    const outcome = chase(defense, possessions, dt);
    if (outcome === 'grab') {
      hint.complete('defense');
      setPhase('grab');
      defense.bear.x = defense.rival.x;
      defense.bear.y = defense.rival.y + 1.1;
      defense.grabTime = defense.misses = 0;
      twist(defense);
      hint.show('grab');
      aim.active = false;
      tip.textContent = 'Grab a flag!';
    } else if (outcome) finish(outcome);
  }

  function update(dt) {
    if (hint.action === 'run' || hint.action === 'defense') return;
    if (defense) return updateDefense(dt);
    if (hint.action === 'pass') dt *= .35;
    elapsed += dt;
    if (playCall === 'Run') {
      for (const r of receivers) moveTo(r, r.x, snap - 6, 4, dt);
    }
    if (phase === 'pass' || phase === 'flight') {
      const deep = playCall === 'Deep';
      for (let i = 0; i < receivers.length; i++) {
        const r = receivers[i];
        const destination = deep ? (i ? 29 : 4) : (i ? 25 : 6);
        moveTo(r, destination, Math.max(1, snap - (deep ? 30 : 13) + i * 2), deep ? 8.4 : 6.6, dt);
      }
    }
    const chaseSpeed = 6.8 + 1.9 * (1 - Math.exp(-(drive.plays - 1) / 8));
    for (const d of defenders) moveTo(d, phase === 'flight' ? target.x : carrier.x, phase === 'flight' ? target.y : carrier.y, chaseSpeed, dt);

    if (phase === 'flight') {
      flight.elapsed += dt;
      if (flight.elapsed < flight.duration) return;
      if (isCovered(target, 1.05)) return finish('incomplete');
      carrier = target;
      if (carrier.y <= GOAL) return finish('touchdown');
      beginRun();
      aim.active = false;
      return;
    }
    if (phase === 'pass') {
      if (elapsed >= 4 || isCovered(qb, 1)) finish('sack');
      return;
    }
    steer(carrier, dt);
    if (Math.hypot(carrier.x - runStart.x, carrier.y - runStart.y) >= 2) hint.complete('run');
    if (carrier.x <= 0.6 || carrier.x >= WIDTH - 0.6 || carrier.y > HEIGHT - 0.6) return finish('out');
    if (carrier.y <= GOAL) return finish('touchdown');
    if (isCovered(carrier, 1.15)) finish('down');
  }

  function disc(x,y,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
  }
  function playerRadius() {
    return Math.max(7, Math.min(scaleX, scaleY) * .95);
  }
  function player(actor, bear, numbered, r = playerRadius(), beltFlags = true) {
    const x = actor.x * scaleX, y = actor.y * scaleY;
    ctx.fillStyle = '#17382766'; ctx.beginPath(); ctx.ellipse(x, y+r*.8, r*1.2, r*.45, 0, 0, Math.PI*2); ctx.fill();
    if (bear) {
      disc(x-r*.75,y-r*.7,r*.43,'#302e31'); disc(x+r*.75,y-r*.7,r*.43,'#302e31');
    }
    disc(x,y,r*1.08,'#182e3c'); disc(x,y,r*.9,bear ? '#ac724a' : '#b94d44');
    ctx.fillStyle = bear ? '#1b3656' : '#dfdbce'; ctx.fillRect(x-r*.85,y+r*.18,r*1.7,r*.56);
    if (beltFlags) {
      ctx.fillStyle = bear ? '#ff872e' : '#f2c8a1';
      ctx.fillRect(x-r*1.1,y+r*.3,r*.37,r*.9);
      ctx.fillRect(x+r*.75,y+r*.3,r*.37,r*.9);
    }
    if (numbered) {
      ctx.strokeStyle = '#fff3bd'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x,y,r*1.6,0,Math.PI*2); ctx.stroke();
      ctx.fillStyle = 'white'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.fillText(numbered,x,y-r*1.9);
    }
  }
  function pose() {
    return rivalPose(defense, phase === 'grab', playerRadius() * 1.3, scaleX, scaleY);
  }
  function drawDefense() {
    const { rival, bear } = defense;
    const x = rival.x * scaleX, y = rival.y * scaleY;
    const { angle, flags } = pose();
    ctx.save();
    if (defense.stun && !reduced) ctx.translate(3 * Math.sin(defense.time * 40), 0);
    player(bear, true);
    ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle * .4); ctx.translate(-x, -y);
    player(rival, false, '', playerRadius() * 1.3, false);
    ctx.restore();
    for (const flag of flags) {
      if (!flag.visible || defense.pulled === flag.side) continue;
      ctx.strokeStyle = '#ffe135'; ctx.lineWidth = Math.max(5, playerRadius() * .55);
      ctx.beginPath(); ctx.moveTo(flag.rootX, flag.rootY); ctx.lineTo(flag.x, flag.y); ctx.stroke();
    }
    if (hint.action === 'defense') hint.position(bear.x * scaleX, bear.y * scaleY, x, y);
    if (hint.action === 'grab') {
      const flag = flags.find(f => f.visible);
      hint.position(flag.x, flag.y);
    }
    football(x + 4, y);
  }
  function football(x, y) {
    ctx.fillStyle = '#7a402c'; ctx.strokeStyle = '#f7dbb2'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(x,y,7,4,-.6,0,2*Math.PI); ctx.fill(); ctx.stroke();
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    scaleX = w / WIDTH; scaleY = h / HEIGHT;
    ctx.fillStyle = '#35694e'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#234c3d'; ctx.fillRect(0,0,w,GOAL*scaleY);
    ctx.textAlign = 'center'; ctx.fillStyle = '#cfdec1'; ctx.font = 'italic 900 ' + Math.min(34, GOAL*scaleY*.65) + 'px sans-serif';
    ctx.fillText('B E A R S', w/2,GOAL*scaleY*.7);
    for (let i = 0; i <= 9; i++) {
      const y = (GOAL + i*5)*scaleY;
      if (i % 2 === 0) { ctx.fillStyle = '#ffffff09'; ctx.fillRect(0,y,w,5*scaleY); }
      ctx.fillStyle = '#e6eed299'; ctx.fillRect(0,y,w,i ? 1.5 : 3);
      if (i && i%2 === 0) {
        ctx.font = 'bold 14px monospace'; ctx.fillText(i*5,w*.09,y-4); ctx.fillText(i*5,w*.91,y-4);
      }
      for (let j=1;j<5;j++) {
        ctx.fillRect(w*.35,y+j*scaleY,5,1); ctx.fillRect(w*.65,y+j*scaleY,5,1);
      }
    }
    ctx.fillStyle = '#f1e6c8'; ctx.fillRect(0,0,3,h); ctx.fillRect(w-3,0,3,h);
    const line = drive.los * scaleY;
    ctx.fillStyle = '#ffe135'; ctx.fillRect(0,line-1.5,w,3); ctx.fillRect(0,line-10,28,20);
    ctx.fillStyle = '#152d48'; ctx.font = 'bold 14px monospace'; ctx.fillText(yardsToGo(drive.los),14,line+5);
    if (defense) return drawDefense();
    if (hint.action === 'run') hint.position(carrier.x*scaleX, carrier.y*scaleY, carrier.x*scaleX, Math.max(1,carrier.y-8)*scaleY);
    if (hint.action === 'pass') hint.position(receivers[0].x*scaleX, receivers[0].y*scaleY);
    for (const d of defenders) player(d, false, '');
    player(qb, true, '');
    if (playCall === 'Run' && phase !== 'choose') player(runner, true, '');
    for (let i = 0; i < receivers.length; i++) player(receivers[i], true, phase === 'pass' ? String(i+1) : '');
    let bx = carrier.x * scaleX + 5, by = carrier.y * scaleY;
    if (playCall === 'Run' && phase === 'run' && elapsed < .25) {
      const t = elapsed / .25;
      bx = (qb.x + (runner.x - qb.x) * t) * scaleX;
      by = (qb.y + (runner.y - qb.y) * t) * scaleY;
    }
    if (phase === 'flight') {
      const t = flight.elapsed / flight.duration;
      bx = (qb.x + (target.x-qb.x)*t)*scaleX;
      by = (qb.y + (target.y-qb.y)*t)*scaleY - Math.sin(t*Math.PI)*28;
    }
    football(bx, by);
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth*dpr); canvas.height = Math.round(canvas.clientHeight*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0); draw();
  }
  function loop(time) {
    frame = 0;
    if (ended || document.hidden) return;
    update(lastTime ? Math.min(.05, (time-lastTime)/1000) : 0);
    lastTime = time;
    draw(); schedule();
  }
  function schedule() {
    if (!ended && !document.hidden && !frame && phase !== 'result' && phase !== 'choose') frame = requestAnimationFrame(loop);
  }

  function pull(index) {
    const flag = pose().flags[index];
    if (flag?.visible) {
      defense.pulled = flag.side;
      hint.complete('grab');
      finish('stopped', flag);
      draw();
    } else {
      defense.misses++;
      if (defense.misses >= 2) escapeGrab();
      else twist(defense);
      draw();
    }
  }
  function tapFlag() {
    const flags = pose().flags;
    const distances = flags.map(flag => Math.hypot(flag.x - aim.x*scaleX, flag.y - aim.y*scaleY));
    const index = distances[0] <= distances[1] ? 0 : 1;
    pull(distances[index] <= Math.max(22, .9 * Math.min(scaleX, scaleY)) ? index : -1);
  }
  function dismissDragHint() {
    if (hint.action === 'run' || hint.action === 'defense') hint.hide();
  }
  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    aim.x = (event.clientX - bounds.left) / scaleX; aim.y = (event.clientY - bounds.top) / scaleY;
  }
  canvas.addEventListener('pointerdown', event => {
    point(event);
    dismissDragHint();
    if (phase === 'grab') return tapFlag();
    if (phase === 'pass') {
      const distances = receivers.map(r => Math.hypot((aim.x-r.x)*scaleX,(aim.y-r.y)*scaleY));
      const index = distances[0] < distances[1] ? 0 : 1;
      if (distances[index] <= Math.max(32, 2*scaleY)) throwTo(index);
    } else if (phase === 'run' || phase === 'defense') {
      aim.active = true; canvas.setPointerCapture(event.pointerId);
    }
  }, { signal });
  canvas.addEventListener('pointermove', event => { if (aim.active) point(event); }, { signal });
  canvas.addEventListener('lostpointercapture', () => { aim.active = false; }, { signal });
  window.addEventListener('keydown', event => {
    if (phase === 'choose' || phase === 'result') return;
    dismissDragHint();
    const key = event.key.toLowerCase();
    if (['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','1','2'].includes(key)) {
      event.preventDefault(); keys.add(key);
      if ((key === '1' || key === '2') && !event.repeat) {
        if (phase === 'grab') pull(Number(key)-1);
        else throwTo(Number(key)-1);
      }
    }
  }, { signal });
  window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()), { signal });
  window.addEventListener('blur', () => { keys.clear(); aim.active = false; }, { signal });
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame); frame = 0; lastTime = 0; schedule();
  }, { signal });
  overlay.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-end')) endDrive();
    else if (button.hasAttribute('data-next') && phase === 'result') {
      if (drive.side === 'defense') return startDefense();
      paid = payForPlay();
      if (paid) choose();
    }
    else begin(button.dataset.play);
  }, { signal });
  main.querySelector('#end-drive').onclick = endDrive;
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => {
    ended = true; observer.disconnect(); cancelAnimationFrame(frame); clearTimeout(summaryTimer);
  }, { once: true });
  choose(); resize();
}
