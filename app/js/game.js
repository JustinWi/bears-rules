import { MAX_POINTS_PER_PLAY, MAX_PLAYS_PER_DRIVE } from './board-rules.js';

const START = 46, GOAL = 6, WIDTH = 32, HEIGHT = 54, RUN_SPEED = 8.4;
const routes = {
  Run: '<path d="M10 28V18l12-8V3m-5 5 5-5 4 5"/>',
  Quick: '<path stroke-dasharray="3 3" d="m7 28 12-13"/><path d="m14 17 7-4-2-8m-4 4 4-4 5 3"/>',
  Deep: '<path stroke-dasharray="3 3" d="M6 28Q0 6 24 5"/><path d="m18 2 7 3-3 7"/>',
};

export function playPoints(y, touchdown) {
  return touchdown ? MAX_POINTS_PER_PLAY : Math.max(0, Math.min(40, Math.floor(START - y)));
}

function moveTo(actor, x, y, speed, dt) {
  const dx = x - actor.x, dy = y - actor.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.001) return;
  const amount = Math.min(1, speed * dt / distance);
  actor.x += dx * amount;
  actor.y += dy * amount;
}

export function startGame({ main, wallet, refresh, audio, signal, onEnd }) {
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
  let score = 0, plays = 0, phase, carrier = qb, playCall, elapsed, flight, target;
  let frame = 0, lastTime = 0, summaryTimer, ended = false, paid = false;
  let scaleX = 1, scaleY = 1;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function arrange() {
    Object.assign(qb, { x: 16, y: START });
    Object.assign(runner, qb);
    const positions = [[7, 34], [25, 31], [11, 20], [23, 12]];
    defenders.forEach((d, i) => { [d.x, d.y] = positions[i]; });
    receivers.forEach((r, i) => { r.x = i ? 23 : 9; r.y = START - 2; });
    carrier = qb;
    aim.active = false;
    keys.clear();
    elapsed = 0;
  }
  function choose() {
    phase = 'choose';
    arrange();
    totalLabel.textContent = score + ' PTS';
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
    plays++;
    refresh();
    return true;
  }
  function begin(name) {
    if (phase !== 'choose' || !Object.hasOwn(routes, name)) return;
    if (!paid && !payForPlay()) return;
    paid = false;
    playCall = name;
    phase = name === 'Run' ? 'run' : 'pass';
    if (name === 'Run') {
      carrier = runner;
      qb.x -= 1.8;
      qb.y -= 0.5;
    }
    overlay.hidden = true;
    tip.textContent = phase === 'run' ? 'Drag to run' : 'Tap a receiver';
    canvas.focus({ preventScroll: true });
    schedule();
  }
  function endDrive() {
    if (ended) return;
    if (['run', 'pass', 'flight'].includes(phase)) {
      score += phase === 'run' ? playPoints(carrier.y, false) : 0;
    }
    ended = true;
    clearTimeout(summaryTimer);
    cancelAnimationFrame(frame);
    onEnd({ score, plays });
  }

  function finish(reason) {
    const touchdown = reason === 'Touchdown!';
    const points = ['Incomplete', 'Sack!'].includes(reason) ? 0 : playPoints(carrier.y, touchdown);
    phase = 'result';
    score += points;
    totalLabel.textContent = score + ' PTS';
    tip.textContent = '';
    overlay.hidden = false;
    const more = wallet.get() > 0 && plays < MAX_PLAYS_PER_DRIVE;
    const coach = touchdown ? '<div class="coach"><svg class="coach-head" aria-hidden="true"><use href="#bear"/></svg><span class="waves"><i></i><i></i><i></i></span></div>' : '';
    overlay.innerHTML = `<div class="play-panel score-pop">${coach}<h2>${reason}</h2><b class="points">+${points}</b>
      <p>Drive total · ${score}</p><div class="actions">${more ? '<button data-next class="primary">Next play →</button>' : ''}
      <button data-end>End drive</button></div></div>`;
    if (reason === 'Flag pulled!' && !reduced) {
      const flag = document.createElement('i');
      flag.className = 'pulled-flag';
      flag.style.left = carrier.x / WIDTH * 100 + '%';
      flag.style.top = carrier.y / HEIGHT * 100 + '%';
      canvas.parentElement.append(flag);
      flag.addEventListener('animationend', () => flag.remove(), { once: true });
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
    if (!more) summaryTimer = setTimeout(endDrive, touchdown ? 2300 : 1400);
  }

  function throwTo(index) {
    if (phase !== 'pass') return;
    target = receivers[index];
    flight = { elapsed: 0, duration: 0.25 + Math.hypot(target.x - qb.x, target.y - qb.y) / 24 };
    phase = 'flight';
    tip.textContent = '';
  }
  function isCovered(actor, radius) {
    for (const defender of defenders) {
      if (Math.hypot(defender.x - actor.x, defender.y - actor.y) <= radius) return true;
    }
    return false;
  }
  function update(dt) {
    elapsed += dt;
    if (phase === 'pass' || phase === 'flight') {
      const deep = playCall === 'Deep';
      for (let i = 0; i < receivers.length; i++) {
        const r = receivers[i];
        const destination = deep ? (i ? 29 : 4) : (i ? 25 : 6);
        moveTo(r, destination, START - (deep ? 30 : 13) + i * 2, deep ? 8.4 : 6.6, dt);
      }
    }
    const chaseSpeed = 6.8 + 1.9 * (1 - Math.exp(-(plays - 1) / 8));
    for (const d of defenders) moveTo(d, phase === 'flight' ? target.x : carrier.x, phase === 'flight' ? target.y : carrier.y, chaseSpeed, dt);

    if (phase === 'flight') {
      flight.elapsed += dt;
      if (flight.elapsed < flight.duration) return;
      if (isCovered(target, 1.05)) return finish('Incomplete');
      carrier = target;
      phase = 'run';
      tip.textContent = 'Caught! Drag to run';
      aim.active = false;
    }
    if (phase === 'pass') {
      if (elapsed >= 4 || isCovered(qb, 1)) finish('Sack!');
      return;
    }
    const dx = Number(keys.has('arrowright') || keys.has('d')) - Number(keys.has('arrowleft') || keys.has('a'));
    const dy = Number(keys.has('arrowdown') || keys.has('s')) - Number(keys.has('arrowup') || keys.has('w'));
    if (dx || dy) moveTo(carrier, carrier.x + dx, carrier.y + dy, RUN_SPEED, dt);
    else if (aim.active) moveTo(carrier, aim.x, aim.y, RUN_SPEED, dt);
    if (carrier.x <= 0.6 || carrier.x >= WIDTH - 0.6 || carrier.y > HEIGHT - 0.6) return finish('Always stay in!');
    if (carrier.y <= GOAL) return finish('Touchdown!');
    if (isCovered(carrier, 1.15)) finish('Flag pulled!');
  }

  function disc(x,y,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
  }
  function player(actor, bear, numbered) {
    const x = actor.x * scaleX, y = actor.y * scaleY;
    const r = Math.max(7, Math.min(scaleX, scaleY) * 0.95);
    ctx.fillStyle = '#17382766'; ctx.beginPath(); ctx.ellipse(x, y+r*.8, r*1.2, r*.45, 0, 0, Math.PI*2); ctx.fill();
    if (bear) {
      disc(x-r*.75,y-r*.7,r*.43,'#302e31'); disc(x+r*.75,y-r*.7,r*.43,'#302e31');
    }
    disc(x,y,r*1.08,'#182e3c'); disc(x,y,r*.9,bear ? '#ac724a' : '#b94d44');
    ctx.fillStyle = bear ? '#1b3656' : '#dfdbce'; ctx.fillRect(x-r*.85,y+r*.18,r*1.7,r*.56);
    ctx.fillStyle = bear ? '#ff872e' : '#f2c8a1'; ctx.fillRect(x-r*1.1,y+r*.3,r*.37,r*.9);
    ctx.fillRect(x+r*.75,y+r*.3,r*.37,r*.9);
    if (numbered) {
      ctx.strokeStyle = '#fff3bd'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x,y,r*1.6,0,Math.PI*2); ctx.stroke();
      ctx.fillStyle = 'white'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.fillText(numbered,x,y-r*1.9);
    }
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
    for (const d of defenders) player(d, false, '');
    player(qb, true, '');
    if (playCall === 'Run' && phase !== 'choose') player(runner, true, '');
    else for (let i = 0; i < receivers.length; i++) player(receivers[i], true, phase === 'pass' ? String(i+1) : '');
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
    ctx.fillStyle = '#7a402c'; ctx.strokeStyle = '#f7dbb2'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(bx,by,7,4,-.6,0,2*Math.PI); ctx.fill(); ctx.stroke();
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
    if (!ended && !document.hidden && !frame && ['run','pass','flight'].includes(phase)) frame = requestAnimationFrame(loop);
  }

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    aim.x = (event.clientX - bounds.left) / scaleX; aim.y = (event.clientY - bounds.top) / scaleY;
  }
  canvas.addEventListener('pointerdown', event => {
    point(event);
    if (phase === 'pass') {
      const distances = receivers.map(r => Math.hypot((aim.x-r.x)*scaleX,(aim.y-r.y)*scaleY));
      const index = distances[0] < distances[1] ? 0 : 1;
      if (distances[index] <= Math.max(32, 2*scaleY)) throwTo(index);
    } else if (phase === 'run') {
      aim.active = true; canvas.setPointerCapture(event.pointerId);
    }
  }, { signal });
  canvas.addEventListener('pointermove', event => { if (aim.active) point(event); }, { signal });
  canvas.addEventListener('lostpointercapture', () => { aim.active = false; }, { signal });
  window.addEventListener('keydown', event => {
    if (!['run','pass','flight'].includes(phase)) return;
    const key = event.key.toLowerCase();
    if (['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','1','2'].includes(key)) {
      event.preventDefault(); keys.add(key);
      if (key === '1' || key === '2') throwTo(Number(key)-1);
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
