// What each rule means: a picture and the spoken words as bullets.
// Pure module (no window/document) so node tests can check it.

// Each rule's `ruleN-explain` clip says: "<response>! " + bullets joined by spaces.
export const SUMMARIES = {
  1: ['Running is the easiest way to score, so we stop it first.',
      'See the ball, say the ball: see a handoff, yell RUN!',
      'Then get in front and grab both flags!'],
  2: ['When you cover a receiver, never let them get behind you, or the ball flies over your head.',
      'Keep them in front, so you can still pull their flag!'],
  3: ['Jukers fake you out with their head, their feet, and their arms.',
      "But the belly goes where they're really going.",
      "Watch the belly, and you won't get juked!"],
  4: ['Somebody grabbed your shirt or belt?',
      'If your flag is still on, keep running until the whistle or you score!',
      "Don't slow down near the end zone!"],
  5: ['We never put each other down.',
      'We lift each other up!',
      'When we cheer for each other, we get better, and we have way more fun, together!'],
  6: ['We run onto the field, off the field, to practice and from practice.',
      "If we're not running, we're sitting.",
      "Hurt and can't run? Then you sit out."],
  7: ["Never run out of bounds. That's like pulling your own flag!",
      'Near the sideline? Spin back inside, and keep running till you score!'],
  8: ['Nobody is born great. Great players learn.',
      'The only way to fail is to not learn from a mistake.',
      "We might lose, but if we're learning, we never fail!"],
  9: ["When the ball is in the air, it doesn't matter who threw it. That ball is mine!",
      'High or low, in front or behind, get hungry and attack the ball!'],
};

export const SKIP_SCROLL = 40;

// Skip unlocks after a small scroll. If the box cannot scroll that far, reaching its end counts.
export function skipUnlocked(scrollTop, scrollHeight, clientHeight, threshold = SKIP_SCROLL) {
  const room = Math.max(0, scrollHeight - clientHeight - 2);
  return scrollTop >= Math.min(threshold, room);
}

const INK = '#152d48', CREAM = '#fff7dd', ORANGE = '#f57936', GOLD = '#ffd23f', RED = '#c9463d', GREY = '#dfe3e6';

function field(extra = '') {
  return `<rect width="320" height="180" fill="#46795a"/>
  <path d="M40 0v180M100 0v180M160 0v180M220 0v180M280 0v180" stroke="#fff1c7" stroke-opacity=".35" stroke-width="2"/>${extra}`;
}
// Feet at (x, y). Bears wear orange with gold flags; the other team wears grey with red flags.
function player(x, y, { team = 'us', s = 1, arms = '', flags = true, flip = false } = {}) {
  const jersey = team === 'us' ? ORANGE : GREY, flag = team === 'us' ? GOLD : RED;
  return `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M-6 -14 L-11 0 M6 -14 L12 -1" stroke-width="5" fill="none"/>
  ${arms ? `<path d="${arms}" stroke-width="4.5" fill="none"/>` : ''}
  <rect x="-12" y="-38" width="24" height="26" rx="8" fill="${jersey}" stroke-width="2.5"/>
  ${flags ? `<path d="M-13 -17 l-3 12 M13 -17 l3 12" stroke="${flag}" stroke-width="5"/>` : ''}
  <circle cy="-49" r="10" fill="${CREAM}" stroke-width="2.5"/></g>`;
}
function ball(x, y, r = -20, s = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><ellipse rx="11" ry="7" fill="#aa673f" stroke="${INK}" stroke-width="2"/>
  <path d="M-4 0h8M-2 -2.5v5M2 -2.5v5" stroke="${CREAM}" stroke-width="1.5"/></g>`;
}
function bubble(x, y, text, w = 64) {
  return `<g transform="translate(${x} ${y})"><path d="M${-w/2} -17h${w}v30h${-w/2 + 10}l-12 10v-10h${-w/2 + 2}z" fill="${CREAM}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
  <text y="5" text-anchor="middle" fill="${INK}" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="17">${text}</text></g>`;
}
const arrow = (d, color = CREAM, dash = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''} marker-end="url(#ex-head-${color === ORANGE ? 'o' : 'c'})"/>`;
const cross = (x, y) => `<path d="M${x-11} ${y-11}l22 22m0-22l-22 22" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>`;
const star = (x, y, s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-12l3.5 7.5 8 1-6 5.5 1.5 8L0 6l-7 4 1.5-8-6-5.5 8-1z" fill="${GOLD}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
const endZone = `<rect x="276" width="44" height="180" fill="#2f5f45"/><path d="M276 0v180" stroke="${CREAM}" stroke-width="4"/>`;
const defs = `<defs>
  <marker id="ex-head-c" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${CREAM}"/></marker>
  <marker id="ex-head-o" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${ORANGE}"/></marker></defs>`;

const SCENES = {
  // See the handoff, yell RUN, get in front, grab both flags.
  1: field() + player(58, 140, { team:'them', arms:'M8 -30 L22 -26' })
     + player(110, 146, { team:'them', arms:'M-8 -30 L-2 -22 M8 -30 L4 -22' }) + ball(100, 122, -10)
     + arrow('M210 140 Q170 150 142 140', ORANGE, '7 7')
     + player(236, 146, { flip:true, s:1.15, arms:'M8 -30 L26 -14 M-8 -30 L14 -12' })
     + bubble(262, 52, 'RUN!', 70),
  // Stay deeper than the receiver: never let them get behind you.
  2: field(endZone) + player(96, 150, { team:'them', arms:'M8 -30 L18 -38' })
     + arrow('M128 120 H178', CREAM)
     + player(222, 150, { flip:true, s:1.15, arms:'M8 -30 L20 -22 M-8 -30 L10 -20' })
     + `<g opacity=".55">${player(300, 112, { team:'them', s:.8 })}</g>` + cross(300, 82)
     + ball(180, 34, -25) + arrow('M96 64 Q170 4 240 30', CREAM, '3 8'),
  // Head and arms fake one way; the belly goes the real way.
  3: field() + arrow('M138 44 H70', CREAM, '6 8') + arrow('M126 150 H70', CREAM, '6 8')
     + player(160, 160, { team:'them', s:2, arms:'M-8 -30 L-22 -18 M8 -30 L18 -16' })
     + `<circle cx="160" cy="110" r="22" fill="none" stroke="${GOLD}" stroke-width="4"/>`
     + arrow('M186 110 H264', ORANGE),
  // Shirt grabbed, flag still on: keep running into the end zone.
  4: field(endZone) + player(96, 150, { team:'them', arms:'M8 -30 L40 -32' })
     + `<path d="M104 120h-34M98 132h-26" stroke="${CREAM}" stroke-width="3" stroke-linecap="round" opacity=".7"/>`
     + player(150, 150, { arms:'M8 -30 L16 -24' }) + ball(166, 122, -15)
     + `<circle cx="166" cy="140" r="13" fill="none" stroke="${CREAM}" stroke-width="3" stroke-dasharray="4 4"/>`
     + arrow('M184 104 H262', ORANGE),
  // Lift each other up.
  5: field() + player(90, 156, { arms:'M-8 -30 L-18 -58 M8 -30 L30 -62' })
     + player(160, 160, { s:1.15, arms:'M-8 -30 L-24 -64 M8 -30 L24 -64' })
     + player(230, 156, { flip:true, arms:'M-8 -30 L-18 -58 M8 -30 L30 -62' })
     + star(124, 70, .9) + star(196, 70, .9) + star(160, 28, 1.2),
  // Run on the field, or sit on the bench.
  6: field(`<rect x="196" width="124" height="180" fill="#c9b48e"/><path d="M196 0v180" stroke="${CREAM}" stroke-width="4"/>`)
     + `<path d="M40 128h-26M46 116h-24" stroke="${CREAM}" stroke-width="3" stroke-linecap="round" opacity=".7"/>`
     + player(80, 150, { s:1.15, arms:'M-8 -30 L-20 -18 M8 -30 L20 -40' }) + arrow('M112 120 H168', ORANGE)
     + `<rect x="222" y="124" width="82" height="10" rx="3" fill="#ae5734" stroke="${INK}" stroke-width="2.5"/>
        <path d="M232 134v20M294 134v20" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`
     + `<g transform="translate(262 124)" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-4 -2 H10 L12 22 M4 -2 H18 L20 22" stroke-width="5" fill="none"/>
        <rect x="-12" y="-28" width="24" height="26" rx="8" fill="${ORANGE}" stroke-width="2.5"/>
        <circle cy="-39" r="10" fill="${CREAM}" stroke-width="2.5"/></g>`,
  // Near the sideline, spin back inside.
  7: field(`<rect x="250" width="70" height="180" fill="#c9b48e"/><path d="M250 0v180" stroke="${CREAM}" stroke-width="7"/>`)
     + `<g opacity=".55">${player(290, 150, { s:.9 })}</g>` + cross(290, 96)
     + player(212, 150, { s:1.1, arms:'M8 -30 L16 -24' }) + ball(230, 120, -15)
     + arrow('M232 84 C250 50 214 30 196 46 C182 58 150 62 120 60', ORANGE),
  // Learn from mistakes, step by step, to great.
  8: field() + `<g fill="${CREAM}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
        <rect x="40" y="140" width="80" height="40"/><rect x="120" y="108" width="80" height="72"/><rect x="200" y="76" width="80" height="104"/></g>`
     + player(160, 108, { arms:'M-8 -30 L-14 -16 M8 -30 L20 -46' }) + arrow('M92 126 Q112 104 128 96', ORANGE)
     + star(240, 40, 1.6) + `<path d="M216 28l-10-8M264 28l10-8M240 12v-10" stroke="${GOLD}" stroke-width="3.5" stroke-linecap="round"/>`,
  // Ball in the air: attack it, it's yours.
  9: field() + arrow('M30 150 Q90 20 162 36', CREAM, '3 8') + ball(176, 40, 25, 1.2)
     + player(176, 150, { s:1.2, arms:'M-8 -30 L-10 -64 M8 -30 L10 -64' })
     + player(110, 160, { team:'them', s:.95, arms:'M8 -30 L18 -44' })
     + bubble(254, 74, 'MINE!', 78),
};

export function explainArt(n) {
  return `<svg class="explain-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${defs}${SCENES[n]}</svg>`;
}
