import http from 'node:http';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../app/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.svg': 'image/svg+xml', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return res.writeHead(403).end();
    // Only advertise playable clips while recordings are being added locally.
    if (file === path.join(root, 'audio', 'manifest.json')) {
      const manifest = JSON.parse(await readFile(file, 'utf8'));
      const files = new Set(await readdir(path.dirname(file)));
      for (const [id, clip] of Object.entries(manifest.clips)) {
        if (!files.has(clip.file)) delete manifest.clips[id];
      }
      const json = JSON.stringify(manifest);
      res.writeHead(200, { 'Content-Type': types['.json'], 'Content-Length': Buffer.byteLength(json) });
      return res.end(req.method === 'HEAD' ? undefined : json);
    }
    const info = await stat(file);
    if (!info.isFile()) return res.writeHead(404).end();
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': info.size };
    let range;
    if (headers['Content-Type'].startsWith('audio/')) {
      headers['Accept-Ranges'] = 'bytes';
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!match || (!match[1] && !match[2])) return res.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end();
        const start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
        const end = match[1] && match[2] ? Math.min(info.size - 1, Number(match[2])) : info.size - 1;
        if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end();
        range = { start, end };
        headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
        headers['Content-Length'] = end - start + 1;
      }
    }
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') return res.end();
    createReadStream(file, range).on('error', () => res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
});
server.listen(Number(process.env.PORT ?? 8080), 'localhost', () => {
  console.log('Bears Rules at http://localhost:' + server.address().port);
});
