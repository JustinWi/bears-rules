import { MAX_PLAYS_PER_DRIVE } from './board-rules.js';
import { newDrive, afterOffense, afterDefense, yardsToGo, WIDTH, START, GOAL, TD_POINTS } from './drive.js';
import { newDefense, chase, breakFree, rivalPose } from './defense.js';
import { newPull, stepPull, tryPull, pullTimeLeft, PULL_MS } from './flagpull.js';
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

export function confetti(container) {
  for (let i = 0; i < 24; i++) {
    const bit = document.createElement('i');
    bit.className = 'confetti';
    bit.style.left = (i * 37 % 100) + '%';
    bit.style.animationDelay = i % 5 * 0.09 + 's';
    bit.style.background = ['#f57635','#fff0cb','#122b49'][i % 3];
    container.append(bit);
  }
}

export function startGame({ main, wallet, storage, refresh, audio, signal, onEnd }) {
  main.dataset.state = 'playing';
  main.innerHTML = `<section class="game"><div class="game-head"><h1>Flag football</h1>
    <strong id="drive-total"></strong><button id="end-drive" class="text-btn">End drive</button></div>
    <div class="field"><canvas tabindex="0" aria-label="Football field. Drag to run, or use arrow keys. Tap a receiver or press 1 or 2 to pass."></canvas>
    <div id="game-tip" class="game-tip"></div><div id="overlay" class="game-overlay"></div>
    <div id="confirm" class="game-overlay" role="alertdialog" aria-modal="true" aria-labelledby="leave-title" hidden></div></div></section>`;
  const canvas = main.querySelector('canvas'), ctx = canvas.getContext('2d');
  const overlay = main.querySelector('#overlay'), tip = main.querySelector('#game-tip');
  const totalLabel = main.querySelector('#drive-total');
  const confirm = main.querySelector('#confirm');
  const keys = new Set();
  const qb = { x: 16, y: START };
  const runner = { x: 16, y: START };
  const defenders = Array.from({ length: 4 }, () => ({ x: 0, y: 0 }));
  const receivers = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const aim = { x: 0, y: 0, active: false };
  let drive = newDrive(), snap = START, phase, carrier = qb, playCall, elapsed, flight, target;
  let frame = 0, lastTime = 0, autoEndLeft = 0, ended = false, paid = false, opener;
  let scaleX = 1, scaleY = 1;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  const section = main.querySelector('.game');
  const hint = fieldTutorial(canvas.parentElement, storage);
  let defense, possessions = 0, runStart, challenge, pulledTime;
  // Reflecting y is its own inverse, for both rendering and pointer input.
  const viewY = y => defense ? HEIGHT - y : y;
  const screenY = y => viewY(y) * scaleY;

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
  function finish(type) {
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
    if (type === 'down' && !motion.matches) {
      const flag = document.createElement('i');
      flag.className = 'pulled-flag';
      flag.style.left = carrier.x * scaleX + 'px';
      flag.style.top = screenY(carrier.y) + 'px';
      canvas.parentElement.append(flag);
      flag.addEventListener('animationend', () => flag.remove(), { once:true });
    }
    if (touchdown) {
      audio('touchdown');
      if (!motion.matches) confetti(overlay);
    }
    if (!more && !touchdown && !defense) autoEndLeft = 1600;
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
    if (dx || dy) moveTo(actor, actor.x + dx, viewY(viewY(actor.y) + dy), RUN_SPEED, dt);
    else if (aim.active) moveTo(actor, aim.x, aim.y, RUN_SPEED, dt);
  }

  function escapeGrab() {
    breakFree(defense);
    setPhase('defense');
    tip.textContent = 'Catch him!';
  }

  function updateDefense(dt) {
    if (phase === 'grab') {
      if (challenge.outcome === 'pulled') {
        pulledTime += dt * 1000;
        if (pulledTime >= 600) finish('stopped');
      } else if (stepPull(challenge, dt * 1000) === 'escape') escapeGrab();
      return;
    }
    defense.time += dt;
    if (!defense.stun) {
      steer(defense.bear, dt);
      defense.bear.x = Math.max(.5, Math.min(WIDTH - .5, defense.bear.x));
      defense.bear.y = Math.max(.5, Math.min(HEIGHT - .5, defense.bear.y));
    }
    const outcome = chase(defense, possessions, dt);
    if (outcome === 'grab') {
      hint.complete('defense');
      setPhase('grab');
      hint.show('grab');
      challenge = newPull(drive.score, { tutorial:hint.action === 'grab' });
      pulledTime = 0;
      aim.active = false;
      keys.clear();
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
    const x = actor.x * scaleX, y = screenY(actor.y);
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
  function drawDefense() {
    const { rival, bear } = defense;
    const x = rival.x * scaleX, y = screenY(rival.y);
    const { angle, flags } = rivalPose({ ...defense, rival:{ x:rival.x, y:viewY(rival.y) } }, false, playerRadius() * 1.3, scaleX, scaleY);
    ctx.save();
    if (defense.stun && !motion.matches) ctx.translate(3 * Math.sin(defense.time * 40), 0);
    player(bear, true);
    ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle * .4); ctx.translate(-x, -y);
    player(rival, false, '', playerRadius() * 1.3, false);
    ctx.restore();
    for (const flag of flags) {
      ctx.strokeStyle = '#f6d45e'; ctx.lineWidth = Math.max(5, playerRadius() * .55);
      ctx.beginPath(); ctx.moveTo(flag.rootX, flag.rootY); ctx.lineTo(flag.x, flag.y); ctx.stroke();
    }
    if (hint.action === 'defense') hint.position(bear.x * scaleX, screenY(bear.y), x, y);
    football(x + 4, y);
    if (phase === 'grab') drawPull();
  }
  function football(x, y) {
    ctx.fillStyle = '#7a402c'; ctx.strokeStyle = '#f7dbb2'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(x,y,7,4,-.6,0,2*Math.PI); ctx.fill(); ctx.stroke();
  }
  function pullLayout() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const width = w * .92, height = Math.min(h * .84, width * 1.55);
    const left = (w-width)/2, top = (h-height)/2;
    const vertical = height * .144, r = Math.min(vertical, width * .156);
    const length = r * challenge.difficulty.flagScale;
    const x = w/2 + challenge.x * (width/2 - 1.48*r);
    const y = top + height * .56;
    const flags = [-1,1].map((dir,i) => {
      const rootX = x + dir * .70*r, rootY = y + .46*vertical;
      const hidden = i === challenge.hidden;
      return { rootX, rootY, x:rootX + dir * (hidden ? -.4 : .52)*length,
        y:rootY + (hidden ? .55 : 1.10)*length };
    });
    return { w,h,width,height,left,top,r,vertical,x,y,flags };
  }
  // arcTo, not ctx.roundRect: roundRect needs Safari 16 and the iPads we support run iOS 15.
  // The radius clamp matches how roundRect shrinks radii on a short box (the shot clock nears 0).
  function box(x,y,w,h,r,color) {
    r = Math.max(0, Math.min(r, w/2, h/2));
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x+r,y);
    ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r);
    ctx.closePath(); ctx.fill();
  }
  function ribbon(flag, width, color, dx = 0, dy = 0) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(flag.rootX+dx,flag.rootY+dy); ctx.lineTo(flag.x+dx,flag.y+dy); ctx.stroke();
  }
  function closeUpRunner(x,y,r,vertical) {
    ctx.save(); ctx.translate(0,y); ctx.scale(1,vertical/r); ctx.translate(0,-y);
    ctx.fillStyle = '#173c34'; ctx.beginPath(); ctx.ellipse(x,y+1.9*r,1.35*r,.22*r,0,0,2*Math.PI); ctx.fill();
    // Front-facing runner: cleats, shoulder pads, belt, face mask and helmet stripe.
    for (const dir of [-1,1]) {
      const leg = x + dir*.43*r;
      box(leg-.23*r,y+.38*r,.46*r,1.34*r,.18*r,'#172e42');
      box(leg-.31*r,y+1.55*r,.62*r,.36*r,.14*r,'#f3ddba');
    }
    box(x-.83*r,y-.85*r,1.66*r,1.53*r,.35*r,'#ad463b');
    box(x-1.05*r,y-.9*r,2.10*r,.61*r,.28*r,'#e46a51');
    disc(x-.94*r,y-.18*r,.23*r,'#d89d74');
    ctx.save(); ctx.translate(x+.79*r,y-.36*r); ctx.scale(r*.078,r*.078);
    football(0,0);
    ctx.restore();
    disc(x+.91*r,y-.16*r,.22*r,'#d89d74');
    box(x-.73*r,y+.33*r,1.46*r,.18*r,.05*r,'#193246');
    box(x-.14*r,y-.62*r,.28*r,.66*r,.05*r,'#f9e6bb');
    disc(x,y-1.5*r,.76*r,'#172f43');
    disc(x,y-1.54*r,.70*r,'#db6752');
    box(x-.10*r,y-2.22*r,.20*r,.58*r,.08*r,'#ffe6b9');
    box(x-.60*r,y-1.65*r,1.20*r,.70*r,.29*r,'#e6b187');
    for (const dir of [-1,1]) disc(x+dir*.27*r,y-1.43*r,.075*r,'#172f43');
    box(x-.63*r,y-1.19*r,1.26*r,.12*r,.05*r,'#253849');
    ctx.restore();
  }
  function drawPull() {
    const { w,h,width,height,left,top,r,vertical,x,y,flags } = pullLayout();
    ctx.save();
    ctx.fillStyle = '#0c192ddd'; ctx.fillRect(0,0,w,h);
    box(left,top,width,height,18,'#f8e4ba');
    box(left+4,top+4,width-8,height-8,15,'#214b46');
    box(left+12,top+12,width-24,height-24,10,'#346657');
    for (let i=1; i<6; i++) {
      ctx.fillStyle = '#ffffff18'; ctx.fillRect(left+12,top+height*i/6,width-24,2);
    }
    const clockWidth = width * .6, clockX = w/2 - clockWidth/2, clockY = top+height*.085;
    const dialX = clockX-17, dialY = clockY+5;
    disc(dialX,dialY,9,'#ffe392');
    ctx.strokeStyle = '#142f38'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(dialX,dialY-6); ctx.lineTo(dialX,dialY); ctx.lineTo(dialX+4,dialY+2); ctx.stroke();
    box(clockX-3,clockY-3,clockWidth+6,17,8,'#142f38');
    box(clockX,clockY,clockWidth * pullTimeLeft(challenge)/PULL_MS,11,5,'#ffe392');
    const thick = Math.max(9,.27*r*challenge.difficulty.flagScale);
    if (challenge.hidden !== -1) ribbon(flags[challenge.hidden],thick,'#7f8c62');
    closeUpRunner(x,y,r,vertical);
    flags.forEach((flag,i) => {
      if (i === challenge.hidden) return;
      const taken = i === challenge.side;
      // The hand holds the detached ribbon in the reduced-motion pose immediately.
      const t = taken ? (motion.matches ? 1 : Math.min(1,pulledTime/360)) : 0;
      const dx = (i ? 1 : -1)*.18*r*t, dy = .82*r*t;
      ribbon(flag,thick+4,'#243d3b',dx,dy);
      ribbon(flag,thick,'#ffe135',dx,dy);
      if (taken) {
        disc(flag.rootX+dx,flag.rootY+dy,.24*r,'#aa704a');
        for (let j=0;j<3;j++) disc(flag.rootX+dx+(j-1)*.13*r,flag.rootY+dy-.15*r,.09*r,'#dfab77');
      }
    });
    if (hint.action === 'grab') hint.position(flags[0].x, flags[0].y, flags[0].x, flags[0].y+.65*r);
    ctx.restore();
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    scaleX = w / WIDTH; scaleY = h / HEIGHT;
    ctx.fillStyle = '#35694e'; ctx.fillRect(0,0,w,h);
    const zoneTop = Math.min(screenY(0), screenY(GOAL));
    ctx.fillStyle = '#234c3d'; ctx.fillRect(0,zoneTop,w,GOAL*scaleY);
    ctx.textAlign = 'center'; ctx.fillStyle = '#cfdec1'; ctx.font = 'italic 900 ' + Math.min(34, GOAL*scaleY*.65) + 'px sans-serif';
    ctx.fillText('B E A R S', w/2,zoneTop + GOAL*scaleY*.7);
    for (let i = 0; i <= 9; i++) {
      const yard = GOAL + i*5, y = screenY(yard);
      if (i % 2 === 0) { ctx.fillStyle = '#ffffff09'; ctx.fillRect(0,y,w,screenY(yard+5)-y); }
      ctx.fillStyle = '#e6eed299'; ctx.fillRect(0,y,w,i ? 1.5 : 3);
      if (i && i%2 === 0) {
        ctx.font = 'bold 14px monospace'; ctx.fillText(i*5,w*.09,y-4); ctx.fillText(i*5,w*.91,y-4);
      }
      for (let j=1;j<5;j++) {
        ctx.fillRect(w*.35,screenY(yard+j),5,1); ctx.fillRect(w*.65,screenY(yard+j),5,1);
      }
    }
    ctx.fillStyle = '#f1e6c8'; ctx.fillRect(0,0,3,h); ctx.fillRect(w-3,0,3,h);
    const line = screenY(drive.los);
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
    if (ended || document.hidden || section.dataset.confirm) return;
    const ms = lastTime ? time - lastTime : 0;
    if (phase === 'result') {
      autoEndLeft -= ms;
      if (autoEndLeft <= 0) return endDrive();
    } else update(phase === 'grab' ? ms/1000 : Math.min(.05, ms/1000));
    lastTime = time;
    draw(); schedule();
  }
  function schedule() {
    if (!ended && !document.hidden && !section.dataset.confirm && !frame && (phase !== 'result' || autoEndLeft > 0) && phase !== 'choose') frame = requestAnimationFrame(loop);
  }

  function pull(index) {
    if (challenge.outcome) return;
    const outcome = tryPull(challenge, index);
    if (outcome === 'pulled') hint.complete('grab');
    else if (outcome === 'escape') escapeGrab();
    draw();
  }
  function tapFlag() {
    const { flags } = pullLayout();
    const distances = flags.map(f => {
      const dx = f.x-f.rootX, dy = f.y-f.rootY;
      const px = aim.x*scaleX-f.rootX, py = screenY(aim.y)-f.rootY;
      const t = Math.max(0, Math.min(1, (px*dx+py*dy)/(dx*dx+dy*dy)));
      return Math.hypot(px-t*dx, py-t*dy);
    });
    const index = distances[0] <= distances[1] ? 0 : 1;
    pull(distances[index] <= 30 ? index : -1);
  }
  function dismissDragHint() {
    if (hint.action === 'run' || hint.action === 'defense') hint.hide();
  }
  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    aim.x = (event.clientX - bounds.left) / scaleX; aim.y = viewY((event.clientY - bounds.top) / scaleY);
  }
  canvas.addEventListener('pointerdown', event => {
    if (section.dataset.confirm) return;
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
  canvas.addEventListener('pointermove', event => { if (!section.dataset.confirm && aim.active) point(event); }, { signal });
  canvas.addEventListener('lostpointercapture', () => { aim.active = false; }, { signal });
  window.addEventListener('keydown', event => {
    if (section.dataset.confirm) {
      if (event.key === 'Escape') { event.preventDefault(); keepPlaying(); }
      if (event.key === 'Tab') {
        event.preventDefault();
        const keep = confirm.querySelector('[data-confirm="keep"]');
        (document.activeElement === keep ? confirm.querySelector('[data-confirm="end"]') : keep).focus();
      }
      return;
    }
    if (phase === 'grab') challenge.started = true;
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
    if (!button || section.dataset.confirm) return;
    if (button.hasAttribute('data-end')) askLeave();
    else if (button.hasAttribute('data-next') && phase === 'result') {
      if (drive.side === 'defense') return startDefense();
      paid = payForPlay();
      if (paid) choose();
    }
    else begin(button.dataset.play);
  }, { signal });
  function askLeave() {
    if (ended || section.dataset.confirm) return;
    opener = document.activeElement;
    section.dataset.confirm = 'leave';
    cancelAnimationFrame(frame); frame = lastTime = 0;
    aim.active = false; keys.clear();
    confirm.innerHTML = `<div class="play-panel"><h2 id="leave-title">End game?</h2><div class="leave-actions">
      <button class="primary" data-confirm="keep">Keep playing</button><button class="text-btn" data-confirm="end">End game</button></div></div>`;
    confirm.hidden = false;
    confirm.querySelector('[data-confirm="keep"]').focus();
  }
  function keepPlaying() {
    delete section.dataset.confirm;
    confirm.hidden = true;
    opener?.focus();
    schedule();
  }
  confirm.addEventListener('click', event => {
    const decision = event.target.closest('button')?.dataset.confirm;
    if (!section.dataset.confirm) return;
    if (decision === 'keep') keepPlaying();
    if (decision === 'end') endDrive();
  }, { signal });
  main.querySelector('#end-drive').onclick = askLeave;
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => {
    ended = true; observer.disconnect(); cancelAnimationFrame(frame);
  }, { once: true });
  choose(); resize();
}
