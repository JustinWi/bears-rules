# Bears Rules

A phone-first flag football game for the Walnut Acres 3rd Grade Bears. Listen to the coach, answer the team's nine rules, and earn footballs for flag football.

## How to play

- **Practice** highlights your current level and shows the next unlock. **More** opens the rest. Finish each level to open the next one. For testing, `?unlock=all` opens every level and rule.
- **Learn** is an ordered checklist. Hear the call and response, then watch for **x3**. Fill three check circles, hear the explanation, and answer once without the hint. Each correct answer earns a football. The final answer also earns a star and two bonus footballs. With an empty wallet, **Play** says “First, earn footballs” and points at the current practice level.
- **Easy** calls the nine rules in order. **Mix** shuffles them. **Speed** and **Speed Mix** give you three seconds. Tap timing starts after the call. Mic timing starts when the mic is ready, with 700 ms for speech recognition. Get all nine on the first try for three bonus footballs.
- **Mic mode** warms up before the coach speaks. Wait for the red dot and **Talk!**. **Restart mic** retries and **Use tap** offers three choices. In Safari, and in any browser on iPhone or iPad, tap **Tap, then talk** after each call; a mic that hears nothing twice switches to tap. The clubhouse toggle saves your preferred mode. An unavailable microphone switches the session to tap. Open `?mode=tap` to force tap controls.
- **Play** spends one football per offensive snap. Choose Run, Quick, or Deep. Drag or use arrows/WASD to steer. Tap a receiver or press 1 or 2 to throw. The yellow line marks the snap, with yards remaining on its tag. Gains move the ball forward, and a touchdown scores seven.
- After a touchdown, **Next** starts free defense. The rival runs down the screen toward your bear. Catch him to open a five-second close-up. Tap a yellow flag or press 1 (left) or 2 (right). The first grab shows a hand and waits for input. As your score rises, flags shrink and the rival jukes and hides them. A rival touchdown costs seven points, down to zero.
- **End drive** or **Back** pauses for confirmation. A new personal best earns a trophy, then you can post with initials or choose **Not now**. Other drives use the saved initials or ask for them. **Board** shows the team total and ten best drives by initials. **Edit initials** changes yours.

The “what does it mean” level is planned for later.

## Run locally

Use Node 22. The app uses browser ES modules and runs directly from `app/`.

```sh
npm run serve
```

Open `http://localhost:8080`. Set `PORT` to choose another port. Microphone practice requires a browser with speech recognition, microphone permission, and HTTPS or localhost. Device speech recognition may use the browser vendor's speech service. The game discards transcripts after each turn.

## Tests

```sh
npm test
```

The Node test suite covers speech matching, round sequencing, timing, awards, wallet persistence, drive scores, board validation, local rankings, and the worker HTTP interface.

## Deploy

The Pages workflow tests and publishes `app/` on pushes to `main` that change the app, tests, or Pages workflow. The site is available at <https://justinwi.github.io/bears-rules/>.

The shared board is live at <https://bears-rules-board.customerdevlabs.workers.dev/board> (Cloudflare Worker `bears-rules-board` and D1 database `bears-rules`, free tier). To redeploy it after a change, run the commands below. To set it up from scratch on another account, create the Cloudflare D1 database with `npx wrangler d1 create bears-rules` in `worker/`. Copy its database ID into `worker/wrangler.toml`. You can set a private hash salt using `npx wrangler secret put IP_SALT` in the worker directory. From the repository root, initialize the remote database and deploy the worker.

```sh
cd worker && npx wrangler d1 execute bears-rules --remote --file schema.sql && npx wrangler deploy
```

Set `BOARD_URL` in `app/config.js` to the deployed worker URL and push the change. With an empty URL or a failed request, the device keeps its own board and displays a crossed-cloud icon. Every completed, named drive contributes to the local total. Season two counts drives from timestamp `1797051000000` onward. The client submits version 2 and keeps its board and personal best under new storage keys. The shared board accepts up to six score attempts per IP per ten minutes and stores a salted, truncated IP hash for rate limiting. The client stores initials, scores, settings, practice and tutorial progress, and footballs in local storage.

## Swapping in real recordings

Each clip is a named file in `app/audio/`, listed in `app/audio/manifest.json`. Record the same words, save with the same filename, and commit the recording. To use another format, change the entry's `file` value to the new filename, such as `rule1-call.m4a`, and commit both files. Keep `text` in sync with what the coach says. Aim for about ten seconds per explanation. Calls should be short and crisp, with silence trimmed from both ends.

To regenerate the placeholder voice, use a local environment file containing `OPENAI_API_KEY`. The generator needs ffmpeg and network access. Existing clips are skipped unless you pass `--force`. Use `--only` to select a clip.

```sh
node scripts/gen-audio.mjs --env-file <.env with OPENAI_API_KEY> [--force] [--only id]
```

| Clip ID | Words |
| --- | --- |
| `rule1-call` | Rule number one! |
| `rule2-call` | Rule number two! |
| `rule3-call` | Rule number three! |
| `rule4-call` | Rule number four! |
| `rule5-call` | Rule number five! |
| `rule6-call` | Rule number six! |
| `rule7-call` | Rule seven! |
| `rule8-call` | Rule number eight! |
| `rule9-call` | Rule number nine! |
| `rule1-pair` | Rule number one! Stop the run! |
| `rule2-pair` | Rule number two! Not past you! |
| `rule3-pair` | Rule number three! Watch the belly! |
| `rule4-pair` | Rule number four! Don't stop till you score! |
| `rule5-pair` | Rule number five! Together we thrive! |
| `rule6-pair` | Rule number six! You run or you sit! |
| `rule7-pair` | Rule seven! Always stay in! |
| `rule8-pair` | Rule number eight! Learn to be great! |
| `rule9-pair` | Rule number nine! That ball is mine! |
| `rule1-explain` | Stop the run! Running is the easiest way to score, so we stop it first. See the ball, say the ball: see a handoff, yell RUN! Then get in front and grab both flags! |
| `rule2-explain` | Not past you! When you cover a receiver, never let them get behind you, or the ball flies over your head. Keep them in front, so you can still pull their flag! |
| `rule3-explain` | Watch the belly! Jukers fake you out with their head, their feet, and their arms. But the belly goes where they're really going. Watch the belly, and you won't get juked! |
| `rule4-explain` | Don't stop till you score! Somebody grabbed your shirt or belt? If your flag is still on, keep running until the whistle or you score! Don't slow down near the end zone! |
| `rule5-explain` | Together we thrive! We never put each other down. We lift each other up! When we cheer for each other, we get better, and we have way more fun, together! |
| `rule6-explain` | You run or you sit! We run onto the field, off the field, to practice and from practice. If we're not running, we're sitting. Hurt and can't run? Then you sit out. |
| `rule7-explain` | Always stay in! Never run out of bounds. That's like pulling your own flag! Near the sideline? Spin back inside, and keep running till you score! |
| `rule8-explain` | Learn to be great! Nobody is born great. Great players learn. The only way to fail is to not learn from a mistake. We might lose, but if we're learning, we never fail! |
| `rule9-explain` | That ball is mine! When the ball is in the air, it doesn't matter who threw it. That ball is mine! High or low, in front or behind, get hungry and attack the ball! |
| `now-your-turn` | Now it's your turn! |
| `your-turn` | Your turn! |
| `nice` | Nice! |
| `try-again` | Try again! |
| `one-more-time` | One more time! |
| `too-slow` | Too slow! Faster next time! |
| `level-complete` | Level complete! Great job, Bears! |
| `touchdown` | Touchdown! |
| `their-ball` | Their ball! Go get that flag! |
| `stopped` | Great stop! |
| `they-scored` | Oh no, they scored! Let's get it back! |
