# Bears Rules: build spec

A phone-first web game that teaches the Walnut Acres 3rd Grade Bears flag football team their 9 call-and-response rules. Kids hear the call ("Rule number 1"), say the response ("Stop the run") into the mic, earn footballs, and spend them in a flag football mini-game under Play with a shared high-score board by initials.

Players are 8-9 years old on a parent's phone or tablet. Big buttons, almost no text, show don't tell (icons, color, motion). Snappy pacing.

## Repo facts (already in place, do not change unless this spec says so)
- `app/audio/manifest.json` and placeholder mp3 clips (placeholder TTS voice). Clip ids: `rule{1..9}-call`, `rule{1..9}-pair` (call + response), `rule{1..9}-explain` (~10 s), and prompts `now-your-turn`, `your-turn`, `nice`, `try-again`, `one-more-time`, `too-slow`, `level-complete`, `touchdown`, `their-ball`, `stopped`, `they-scored`. The app reads the manifest and plays `audio/<clip.file>`; it never hard-codes file names. Do not edit or regenerate the mp3s or `scripts/gen-audio.mjs`.
- `.github/workflows/pages.yml` runs `npm test` then publishes the `app/` folder to GitHub Pages at `https://justinwi.github.io/bears-rules/`. So every URL in the app is relative (no leading `/`).
- `package.json`: `"test": "node --test \"test/*.test.mjs\""`. No npm dependencies, no build step, no bundler, no framework. Browser code is plain ES modules loaded by `<script type="module">`. Node 22.
- No network in your sandbox and no browser: you cannot run a browser or wrangler. Write node tests for all pure logic; say CHECK NOT RUN for any visual check.

## The rules (exact text; rule 7's call is "Rule 7", not "Rule number 7")
| # | call | response |
|---|---|---|
| 1 | Rule number 1 | Stop the run |
| 2 | Rule number 2 | Not past you |
| 3 | Rule number 3 | Watch the belly |
| 4 | Rule number 4 | Don't stop till you score |
| 5 | Rule number 5 | Together we thrive |
| 6 | Rule number 6 | You run or you sit |
| 7 | Rule 7 | Always stay in |
| 8 | Rule number 8 | Learn to be great |
| 9 | Rule number 9 | That ball is mine |

Put these in `app/js/rules.js` (export `RULES = [{ n, call, response }]`).

## Files to create
- `app/index.html`, `app/css/style.css`, `app/config.js`
- `app/js/rules.js`, `matcher.js`, `levels.js`, `wallet.js`, `board-rules.js`, `board.js`, `audio.js`, `speech.js`, `app.js`, `game.js`, `drive.js`, `progress.js`, `defense.js`, `tutorial.js`, `explain.js` (split further if a file passes ~500 lines)
- `worker/src/index.js`, `worker/src/handler.js`, `worker/schema.sql`, `worker/wrangler.toml`
- `test/matcher.test.mjs`, `test/levels.test.mjs`, `test/board-rules.test.mjs`, `test/worker.test.mjs`, `test/wallet.test.mjs`, `test/progress.test.mjs`, `test/drive.test.mjs`, `test/game.test.mjs`, `test/explain.test.mjs`
- `scripts/serve.mjs`: zero-dependency static server for `app/` on `http://localhost:<PORT or 8080>`, correct content types for .html .js .css .json .mp3 .svg .png.
- `README.md` (see the end).

Pure logic modules (`rules`, `matcher`, `levels`, `progress`, `drive`, `wallet`, `board-rules`, `explain`) must not touch `window`/`document` at import time so node tests can import them.

## Speech matcher (`app/js/matcher.js`), the heart of it
Device speech-to-text is imperfect and these are kids. Accept the right answer said a bit wrong ("round it to the closest syllables"), reject wrong answers.

Exports:
- `normalize(text)`: lowercase; curly quotes to straight; drop apostrophes (don't -> dont); other punctuation to spaces; digits to words (1 -> one, 2 -> two, ..., 9 -> nine; "2" in "learn 2 be great" becomes "two"); collapse spaces.
- `responseScore(heard, ruleN)`: number 0..1, how close `heard` is to rule N's response.
- `bestRule(heard)`: `{ n, score }` the rule whose response scores highest.
- `isMatch(heard, ruleN)`: true when `responseScore >= ACCEPT` and rule N is `bestRule(heard).n` (closest-rule check, so "stop the run" never counts for rule 2).
- `isMatchAny(alternatives, ruleN)`: true if any alternative string matches (the recognizer returns up to 5).
- Export the threshold as `ACCEPT` so it can be tuned.

Method (you choose the details, tests decide): strip a leading call if present ("rule number one", "rule one", "rule seven", "rule number 7", "rule #1"); compare word tokens using a phonetic key per word (a small Metaphone/Soundex-style encoder you write) plus letter-level edit similarity; slide a window over the transcript so extra words before/after ("um stop the run yeah", "always stay in bounds") still match; penalize missing words so a fragment ("stop", "always", "the run") fails.

`test/matcher.test.mjs` must pass with all of these:
- Accept (rule: phrases)
  - 1: "stop the run", "Stop the run!", "stop the ron", "stop the rum", "stopped the run", "stop da run", "stop to run", "stop a run", "rule number one stop the run", "Rule number 1, stop the run", "um stop the run"
  - 2: "not past you", "not pass you", "not passed you", "knot passed you", "nah past you", "not past chu", "not fast you"
  - 3: "watch the belly", "watch the bell", "wash the belly", "watch a belly", "watch the bailey", "what's the belly", "watch the jelly"
  - 4: "don't stop till you score", "dont stop til you score", "don't stop until you score", "don't stop to you score", "don't stop till you sore", "don't stop till you scored", "do not stop till you score", "don't stop till we score"
  - 5: "together we thrive", "together we drive", "together we five", "to gather we thrive", "together with thrive", "together we strive"
  - 6: "you run or you sit", "you run or you set", "you ran or you sit", "u run or u sit", "you run are you sit", "your run or your sit", "you run or you sat"
  - 7: "always stay in", "always stay inn", "all ways stay in", "always stayin", "always stay in bounds", "rule seven always stay in", "always stay end"
  - 8: "learn to be great", "learned to be great", "learn to be grape", "learn 2 be great", "learning to be great", "learn to be gray", "learn to be grade"
  - 9: "that ball is mine", "the ball is mine", "that balls mine", "that bowl is mine", "that ball's mine", "dat ball is mine", "that ball is mind"
- Reject
  - every rule's exact response for every other rule (all 72 cross pairs)
  - for every rule: "", "   ", "um", "hello", "I like pizza", "banana", "what", "I don't know", and the call alone ("rule number one" / "rule seven" etc.)
  - fragments: rule 1 "stop", rule 1 "the run", rule 7 "always", rule 4 "don't", rule 9 "mine", rule 3 "the belly"
- `isMatchAny(["stop the rum", "stop the run"], 1)` true; `isMatchAny(["hello", "banana"], 1)` false; `isMatchAny([], 1)` false.
- Every accept phrase also: `bestRule(phrase).n` equals its rule.

## Levels (`app/js/levels.js` pure sequencing, UI in `app.js`)
Practice highlights the first unfinished level (the last level after all are done). The next row previews the next unlock. More reveals remaining levels in order. Learn opens first. Learning all nine rules opens Easy. Finishing each subsequent level at any score opens its successor (`bears.cleared`). Play and its football button fit in the first viewport on phones and on the two-column desktop dashboard.

The five levels are
1. Learn (one rule at a time)
2. Easy: rules 1 to 9 in order
3. Mix: all 9, random order
4. Speed: in order, answer fast
5. Speed Mix: random order, answer fast

Not in scope: a "what does it mean" level (later). Do not add a placeholder button for it.

### Learn level
The checklist has nine rows with the rule number, response and play or lock icon. Completed rows show an orange check. The first unlearned rule is highlighted, and completed rows can be replayed. The star tally shows progress. Next rule opens the first unfinished rule. Picking rule N runs:
1. Play `ruleN-pair` while showing the call and the response big on screen.
2. Play `now-your-turn` with a tappable 1.2-second x3 preview. The three large practice pips show the current repeat and count (1/3 to 3/3). A correct answer fills its pip orange with a check.
3. Round: play `ruleN-call` (call text shown, response text shown as a faded hint), then listen. Match -> big animated checkmark, `nice`, +1 football. Miss -> `try-again`, replay `ruleN-pair`, then repeat the round. Repeat rounds until 3 correct (a 3-pip progress row fills).
4. Play `ruleN-explain` (about 10 s) on an explain card: bear + call + response on top, then a scroll box holding a simple SVG picture of the rule (`explainArt(n)` in `app/js/explain.js`, one per rule) and, below the fold, the spoken words as 2-3 bullets (`SUMMARIES[n]`; `response + '! ' + bullets.join(' ')` must equal the manifest `ruleN-explain` text). A bouncing arrow under the picture points down. The Skip button starts locked (grey, lock icon, `aria-disabled`) and unlocks once the box is scrolled `SKIP_SCROLL` (40) px, or to the bottom if it scrolls less (`skipUnlocked`); then it reads "Skip" while the coach talks and "Next" after. Clicking it locked with a mouse/touch bounces the arrow and says "Scroll down first"; pressing it locked from the keyboard or a screen reader scrolls to the bullets (which unlocks it), so nobody is trapped. Reduced motion: no bounce, instant scroll.
5. Play `one-more-time`, then one more round with the response hint hidden. Match -> rule learned (star, +2 bonus footballs), then offer next rule (big arrow) or home. Miss -> `try-again`, replay pair, retry this final round.
Learned rules persist in localStorage.

### Easy / Mix / Speed / Speed Mix
- Order: Easy and Speed are 1..9; Mix and Speed Mix are a random permutation of 1..9 (`levels.js` exports `orderFor(level, rng)`; tests pass a seeded rng and check it is a permutation).
- Each rule: play `ruleN-call` with only the call text shown, then listen. Match -> checkmark, `nice`, +1 football, next rule. Miss -> `try-again`, one more try. Second miss -> play `ruleN-pair` (teach it), no football, next rule.
- Progress: 9 dots across the top (green = got it, gray = missed, white = to come).
- End screen: stars for the count right, footballs earned this level (animated count-up), `level-complete` clip; +3 bonus footballs when all 9 were right on the first try. Buttons: play again, home, go play (mini-game).
- Speed shows a three-second bar. Speech start or the first result must arrive within 3700 ms of the later of clip end and mic readiness. Without a ready event, use clip end. Tap gets 3000 ms from clip end and shows choices during the call. Late answers play `too-slow` and follow the usual retry rules.
- Keep it snappy: about 400 ms between feedback and the next call.

`test/levels.test.mjs`: order permutations, learn-level state machine (3 correct -> explain -> one more -> learned; a miss does not count; a miss in the final round retries it), easy-level miss/retry/teach logic, `inTime` boundaries for speech and tap, football awards (+1 per correct, +2 learn bonus, +3 perfect bonus) as pure functions or a pure reducer.

## Speech and fallback (`app/js/speech.js`)
- `const SR = window.SpeechRecognition || window.webkitSpeechRecognition`. Settings: `lang = 'en-US'`, `interimResults = true`, `maxAlternatives = 5`, `continuous = false`.
- Start listening right after the call clip ends. Check every interim and final result's alternatives with `isMatchAny`; succeed on the first match and stop recognition right away (do not wait for the final result). A non-matching final result, `no-speech`, or 6 s with no match = miss.
- Warm up recognition once before the first clip and close it on readiness or after 1.5 s. After each call, show a gray mic and “Wait…” until recognition starts. Then show “Talk!”, a red recording dot, waves and live captions. The six-second expiry restarts at readiness.
- “Restart mic” and “Use tap” share a secondary control row. Permission denial, device or network failure, or two failed starts switch the session to tap.
- Apple's recognizer (Safari and every iOS browser, including Chrome) goes deaf after an audio clip or after a session is cut short (WebKit bug 321436). So on Apple: no warm-up, and 400 ms after the call ends the turn shows “Tap, then talk” (state `mic-tap`) plus “Use tap”. The tap opens the turn's only recognizer inside the gesture. A match lets the session end by itself, and `stop()` runs only after 1.2 s; the next clip waits until the session has ended. No “Restart mic” and no automatic restarts. In speed levels the talk tap must come within the tap time. Two sessions in a row that open but return no transcript, or 20 s with no start, switch the session to tap.
- Tap mode (also selectable with a mic/hand toggle on the home screen, saved in localStorage; default is mic when `SR` exists, tap when it does not): during the kid's turn show 3 big buttons, the right response plus 2 other rules' responses, shuffled. Tap right -> success; tap wrong -> miss. Footballs are earned the same way.
- No kid is ever stuck: every wait has a timeout and a visible way forward.

## Audio (`app/js/audio.js`)
- Load `audio/manifest.json` once. `play(id)` returns a promise that resolves when the clip ends.
- Use one shared `HTMLAudioElement`, first played inside the tap that starts a level (iOS Safari only lets audio play after a user gesture; reusing the element keeps later clips playable).
- Never hang: resolve on `ended`, on `error`, or after (clip duration + 1 s, or 15 s if unknown), whichever comes first. A missing file must not stop the game.
- While a clip plays, show a "coach talking" animation (sound waves by the bear) so the kid knows to listen, not talk.

## Footballs (`app/js/wallet.js`)
- With an empty wallet, Play opens no popup. A note under Play says "First, earn footballs" ("earn footballs" highlighted) and "Practice to earn them" with an arrow toward Practice (left on two columns, up on phones). The current level button (Learn for new players) gets a yellow ring, a pulsing glow and a bobbing arrow, and scrolls into view if needed. Reduced motion keeps the ring, glow and arrow still.
- localStorage key `bears.footballs` (integer >= 0). `createWallet(storage)` takes a Storage-like object (tests pass an in-memory one): `get()`, `add(n)`, `spend()` (returns false at 0).
- The football count is always visible in a corner (football icon + number). When earned, a small football flies to the counter, the pill bumps, and a bubble and live announcement show the number of plays earned. Reduced motion uses fades.

## Mini-game under Play

- Spend one football for each offensive snap. Drag or use arrows/WASD to run. Quick and Deep send two receivers upfield. Tap a receiver or press 1 or 2 within four game seconds to throw. On a run the receivers jog four yards and hold.
- Start 40 yards from goal. The yellow line and tag mark the snap and remaining yards. A down or sideline advances the next spot by the gain. Incompletes and sacks keep the spot. Only a touchdown scores, worth seven points with confetti and the `touchdown` clip.
- Next after a touchdown starts free defense at the 40. Defense faces the other way, with the rival running down toward the bear and end zone. Contact freezes the field behind a five-second close-up. Tap a flag or press 1 (left) or 2 (right). At seven points or below, both large flags stay visible and three misses allow escape. By 42 points, the rival jukes every 0.6 s, briefly hides smaller flags and escapes after two misses. The first pull always uses easy settings and its clock waits for input. A pull or sideline stop preserves the score. A rival touchdown costs seven, with a floor of zero.
- Defense cues use `their-ball` at the snap, `stopped` for a stop and `they-scored` for a rival touchdown. Play continues if the recordings are missing.
- A ghost hand demonstrates steering, throwing, chasing and grabbing. First-time run and defense wait for input. First-time pass runs at 0.35 speed until the throw. Each completed gesture is saved under `bears.tip.<action>`. Reduced motion uses a static hand.
- Next play spends one football. End drive and Back pause for “End game?” with Keep playing or End game. Automatic endings skip the prompt. A new positive personal best celebrates for 1.5 s before offering to post with saved or new initials. Not now goes home. Reduced motion reveals the form immediately. Other played drives keep their usual initials and score summary. Only offensive snaps count toward the 50-play limit. The game exposes `data-phase` and pauses while hidden.

## Leaderboard
### Shared rules (`app/js/board-rules.js`, imported by the browser and by the worker)
- `cleanInitials(s)`: uppercase, letters only; valid when `/^[A-Z]{2,3}$/` and not in `BLOCKED`; returns the cleaned string or null.
- `BLOCKED`: a short list of bad 3-letter combos (e.g. ASS, FUK, FUC, FCK, FUX, SEX, KKK, NIG, FAG, CUM, TIT, DIK, DIC, COK, PUS, POO, PEE, WTF, STD, GAY, JEW, NAZ, HOE, SUK, SUC, VAG, XXX, KYS, DIE) plus 2-letter: "FU", "BS". Checked after cleaning.
- `validSubmission({ initials, score, plays, v })`: requires `v === SCORE_VERSION` (2), otherwise returns “Update the game.” The point limit per play is seven. Initials valid; `plays` integer 1..`MAX_PLAYS_PER_DRIVE` (50); `score` integer 0..`plays * MAX_POINTS_PER_PLAY`. Returns `{ ok, error }`.

### Worker (`worker/`), deployed by the maintainer, not by you
Cloudflare Worker + D1. `worker/src/handler.js` exports `async function handle(request, env, store, now = Date.now())` where `store` is an interface so tests can use an in-memory store; `worker/src/index.js` builds a D1-backed store from `env.DB` and calls `handle`. Store interface: `countHits(ipHash, sinceMs)`, `addHit(ipHash, ms)`, `pruneHits(beforeMs)`, `addScore(initials, score, plays, ms)`, `top(limit, since)` (best score per initials, descending, ties by earlier time), `total(since)` (sum of qualifying scores). Both include rows from `ts >= SEASON_START_MS` (1797051000000). The cutoff applies before ranking.
- `GET /board` -> `{ top: [{ initials, score }] (10), total }`.
- `POST /score` JSON `{ initials, score, plays, v: 2 }` -> order: method/path check, CORS origin check, per-IP rate limit, body size <= 1 KB and JSON parse, `validSubmission`. Then save and return the same shape as GET /board. Errors: 400 `{ error }`, 403 bad origin, 413 too large, 429 rate limited.
- Rate limit: IP from `CF-Connecting-IP`; store only `sha256(IP_SALT + ip)` hex first 16 chars (`env.IP_SALT`, default "bears"); at most 6 POSTs per IP per 10 minutes. Prune hits older than 1 day on each POST.
- CORS: allow origins `https://justinwi.github.io`, `http://localhost:<any port>`, `http://127.0.0.1:<any port>`; handle `OPTIONS` preflight; `Access-Control-Allow-Methods: GET, POST, OPTIONS`; `Access-Control-Allow-Headers: Content-Type`. GET is allowed from any origin (read-only, public); POST only from the allowed list (403 otherwise). No cookies.
- `worker/schema.sql`: tables `scores(id INTEGER PRIMARY KEY, initials TEXT NOT NULL, score INTEGER NOT NULL, plays INTEGER NOT NULL, ts INTEGER NOT NULL)` and `hits(ip TEXT NOT NULL, ts INTEGER NOT NULL)` with indexes on `scores(score)`, `hits(ip, ts)`.
- `worker/wrangler.toml`: `name = "bears-rules-board"`, `main = "src/index.js"`, `compatibility_date = "2026-11-01"`, one `[[d1_databases]]` with `binding = "DB"`, `database_name = "bears-rules"`, `database_id = "REPLACE_WITH_D1_ID"`. The worker imports `../../app/js/board-rules.js` (wrangler bundles relative imports).
- `test/worker.test.mjs` with an in-memory store: valid POST saves and returns board; bad initials 400; blocked initials 400; score over plays*7 400; non-integer 400; 7th POST from one IP in 10 min 429 while another IP still works; 11 minutes later allowed again; POST from `https://evil.example` 403; OPTIONS preflight headers; GET /board top is best-per-initials sorted desc, limited to 10, and total is the sum; body over 1 KB 413.

### Client (`app/js/board.js`, `app/config.js`)
- `BOARD_URL` in `app/config.js` points to the deployed Worker. An empty URL selects the local board.
- Board screen: team total big at top (a football + "Team points"), then the top 10 (rank, initials, score) with the kid's own initials highlighted, then the kid's personal best.
- If `BOARD_URL` is empty or a request fails: keep a local-only board in `bears.board.v2` (same shape) and a personal best in `bears.best.v2`, show it, and show a small offline cloud icon. Never block the game on the board.
- Stores nothing but initials, scores, footballs, practice and tutorial progress, settings in localStorage. No cookies, no names, no analytics.

## Look and feel
- Phone and tablet first (390x844 portrait up to 1280x720 landscape). Big touch targets (64 px for play calls, at least 56 px for rule rows and 48 px for Back), at most 3-4 words on any button, mostly icons.
- Bears theme with original art only (inline SVG or CSS): a friendly cartoon bear mascot head; navy (#13294b-ish), orange (#f26a21-ish), bear brown, field green. No NFL or Madden names, logos, fonts or likeness; no team "C" logo.
- Title on home: "Bears Rules" with the mascot; small subtitle "Walnut Acres 3rd Grade Bears".
- Motion: checkmark pop, listening pulse, football fly, confetti. Under `prefers-reduced-motion: reduce`, replace motion with simple fades/static states.
- Screens: home (levels, Play, Board, mic/tap toggle, football count), earn sheet, Learn checklist, round screen, level end, mini-game, high score, board, initials entry.
- Back returns to the checklist from Learn rounds and summaries, opens the leave confirmation during a football game, and returns home elsewhere.
- Accessible names on icon buttons (`aria-label`), visible focus rings, readable contrast.
- The round exposes `data-state` on `<main>` (`playing`, `repeats`, `mic-tap`, `mic-wait`, `listening`, `tap`, `correct`, `miss`, `explain`, `done`). `?unlock=all` opens every rule and level while preserving progress. `?mode=tap` forces tap mode.

## README.md
What it is, how to play, run locally (`npm run serve`), tests (`npm test`), deploy (Pages on push to main; worker: `cd worker && npx wrangler d1 execute bears-rules --remote --file schema.sql && npx wrangler deploy`, then set `BOARD_URL` in `app/config.js`), and a section "Swapping in real recordings": every clip is a named file in `app/audio/` listed in `app/audio/manifest.json`; record the same words, save with the same file name (or point `file` at the new name, e.g. `.m4a`), commit; the explainers are ~10 s, calls should be short and crisp with no silence before or after; regenerate placeholders with `node scripts/gen-audio.mjs --env-file <.env with OPENAI_API_KEY> [--force] [--only id]`. Also list the clip ids and their words (from the manifest). Say the "what does it mean" level is planned for later.

## Done when
`npm test` passes; every file above exists; `git status --porcelain` lists only spec paths. Final message: what you built, any SPEC MISMATCH, and CHECK NOT RUN for browser/visual checks.
