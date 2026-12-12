#!/usr/bin/env node
// Generates placeholder voice clips for every entry in app/audio/manifest.json with OpenAI TTS.
// Real recordings replace these by file drop (see README "Swapping in real recordings").
//
//   node scripts/gen-audio.mjs --env-file <path to a .env holding OPENAI_API_KEY> [--force] [--only id,id]
//        [--voice cedar] [--model gpt-4o-mini-tts]
//
// Skips clips whose file already exists unless --force. Trims leading/trailing silence with ffmpeg so the
// call/response timing stays snappy. The key is read from the file at run time and never written anywhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const audioDir = path.join(root, 'app', 'audio');
const manifest = JSON.parse(fs.readFileSync(path.join(audioDir, 'manifest.json'), 'utf8'));

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const envFile = opt('env-file');
const force = args.includes('--force');
const only = opt('only') ? new Set(opt('only').split(',')) : null;
const voice = opt('voice', 'cedar');
const model = opt('model', 'gpt-4o-mini-tts');
if (!envFile) { console.error('need --env-file'); process.exit(3); }
const line = fs.readFileSync(envFile, 'utf8').split(/\r?\n/).find(l => /^\s*OPENAI_API_KEY\s*=/.test(l));
const key = line && line.replace(/^\s*OPENAI_API_KEY\s*=\s*/, '').replace(/^["']|["']$/g, '').trim();
if (!key) { console.error('OPENAI_API_KEY not found in env file'); process.exit(3); }

const STYLE = {
  call: 'You are a warm, energetic youth flag football coach calling out to your team of 8-year-olds. Short, punchy, confident, like a chant on the sideline. Say it crisply with no pause before or after.',
  pair: 'You are a warm, energetic youth flag football coach leading a team chant with 8-year-olds. Call the first part, a short beat, then the answer with rhythm and punch, like a call-and-response cheer. Snappy.',
  explain: 'You are a warm, upbeat youth flag football coach explaining a team rule to 8-year-olds. Friendly, clear, energetic, encouraging. Brisk pace, about ten seconds. Emphasize the rule name at the start.',
  prompt: 'You are a warm, energetic youth flag football coach cheering on an 8-year-old player. Short, upbeat, encouraging.',
};
const kindOf = id => id.endsWith('-call') ? 'call' : id.endsWith('-pair') ? 'pair' : id.endsWith('-explain') ? 'explain' : 'prompt';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bears-tts-'));
let made = 0;
for (const [id, clip] of Object.entries(manifest.clips)) {
  if (only && !only.has(id)) continue;
  const out = path.join(audioDir, clip.file);
  if (fs.existsSync(out) && !force) continue;
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, voice, input: clip.text, instructions: STYLE[kindOf(id)], response_format: 'wav' }),
  });
  if (!res.ok) { console.error(`${id}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`); process.exit(2); }
  const raw = path.join(tmp, id + '.wav');
  fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
  // Trim silence at both ends (keep ~60 ms), mono 64 kbps mp3.
  const trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse';
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', trim, '-ac', '1', '-b:a', '64k', out], { encoding: 'utf8' });
  if (r.status !== 0) { console.error(`${id}: ffmpeg failed ${r.stderr}`); process.exit(2); }
  made++;
  console.log(`made ${clip.file}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`done: ${made} clip(s) generated`);
