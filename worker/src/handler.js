import { cleanInitials, validSubmission } from '../../app/js/board-rules.js';

export const SEASON_START_MS = 1797051000000;
export const WINDOW_MS = 600_000;
export const LIMIT = 6;
const MAX_BYTES = 1024;

async function readScore(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) return { status: 413 };
  const reader = request.body?.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, text = '';
  try {
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_BYTES) {
          await reader.cancel();
          return { status: 413 };
        }
        text += decoder.decode(value, { stream: true });
      }
    }
    return { body: JSON.parse(text + decoder.decode()) };
  } catch {
    return { status: 400 };
  } finally {
    reader?.releaseLock();
  }
}

async function hashIp(salt, ip) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
  return Array.from(new Uint8Array(hash, 0, 8), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function handle(request, env, store, now = Date.now()) {
  const path = new URL(request.url).pathname;
  const { method } = request;
  const origin = request.headers.get('Origin') || '';
  const allowed = origin === 'https://justinwi.github.io' || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(origin);
  const headers = {
    Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store',
  };
  if (path === '/board') headers['Access-Control-Allow-Origin'] = '*';
  else if (allowed) headers['Access-Control-Allow-Origin'] = origin;
  const reply = (body, status = 200) => Response.json(body, { status, headers });
  const error = (status, message) => reply({ error: message }, status);
  if (path !== '/board' && path !== '/score') return error(404, 'Unknown path');
  if (method !== 'OPTIONS' && method !== (path === '/board' ? 'GET' : 'POST')) return error(405, 'Unsupported method');
  if (path === '/score' && !allowed) return error(403, 'Origin not allowed');
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers });

  if (method === 'POST') {
    const ip = await hashIp(env.IP_SALT ?? 'bears', request.headers.get('CF-Connecting-IP') ?? '');
    await store.pruneHits(now - 86_400_000);
    if (await store.countHits(ip, now - WINDOW_MS) >= LIMIT || await store.addHit(ip, now) === false) {
      return error(429, 'Try again later');
    }
    const { body, status } = await readScore(request);
    if (status) return error(status, status === 413 ? 'Body too large' : 'Invalid JSON');
    const check = validSubmission(body);
    if (!check.ok) return error(400, check.error);
    await store.addScore(cleanInitials(body.initials), body.score, body.plays, now);
  }
  const [top, total] = await Promise.all([store.top(10, SEASON_START_MS), store.total(SEASON_START_MS)]);
  return reply({ top, total });
}
