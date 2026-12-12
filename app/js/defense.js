import { START, GOAL, WIDTH } from './drive.js';

export function newDefense() {
  return {
    rival: { x:16, y:START }, bear: { x:16, y:20 }, time:0,
    twist:0, twistIn:0, grabTime:0, misses:0, burst:0, stun:0, juke:0, jukeDirection:1,
  };
}

export function twist(state) {
  state.twist = (Math.random() * 2 - 1) * 1.4;
  state.twistIn = .3 + Math.random() * .3;
}

export function breakFree(state) {
  state.burst = .8;
  state.stun = .7;
  state.misses = 0;
}

// Coordinates are in CSS pixels, shared by the renderer, tutorial and hit testing.
export function rivalPose(state, grabbing, radius, sx, sy) {
  const wave = Math.sin(state.time * (grabbing ? 10 : 7));
  const angle = grabbing ? state.twist + .24 * wave : .12 * wave;
  const x = state.rival.x * sx, y = state.rival.y * sy;
  const flags = [-1, 1].map(side => {
    const depth = side * Math.sin(angle);
    const hip = side * radius * (1.05 - .24 * Math.abs(Math.sin(angle)));
    const swing = Math.sin(state.time * 10 + side * 1.8);
    const rootX = x + hip, rootY = y + radius * (.24 + depth * .44);
    return { side, rootX, rootY, x:rootX + radius * (side * .42 + .22 * swing),
      y:rootY + radius * .93, visible:!grabbing || depth > -.65 };
  });
  return { angle, flags };
}

export function chase(state, possession, dt) {
  const { rival, bear } = state;
  const dx = rival.x - bear.x, dy = rival.y - bear.y;
  if (Math.hypot(dx, dy) <= 1.4 && state.stun <= 0) return 'grab';
  if (Math.hypot(dx, dy) < 4 && state.juke <= 0) {
    state.juke = 1.4;
    state.jukeDirection = Math.sign(dx) || (Math.random() < .5 ? -1 : 1);
  }
  const speed = 6.4 + .9 * (1 - Math.exp(-(possession - 1) / 5));
  rival.y -= dt * speed * (state.burst > 0 ? 1.5 : 1);
  rival.x += dt * (2.8 * Math.cos(state.time * 1.45) + (state.juke > 1 ? 5 * state.jukeDirection : 0));
  state.juke -= dt;
  state.stun = Math.max(0, state.stun - dt);
  state.burst = Math.max(0, state.burst - dt);
  if (rival.x <= .6 || rival.x >= WIDTH - .6) return 'stopped';
  if (rival.y <= GOAL) return 'scored';
  return null;
}
