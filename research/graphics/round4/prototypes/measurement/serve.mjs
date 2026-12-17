/*
 * serve.mjs — SIMON-GRAPHICS-004 measurement server (zero dependencies).
 *
 * Serves research/graphics/ over 127.0.0.1 and adds /slow?ms=N — a resource
 * that answers after N ms. The measurement page loads ONE slow image so the
 * browser's `load` event (and thus --dump-dom) fires only AFTER the real-time
 * measurement program finishes. This keeps captures in REAL time (headless
 * --virtual-time-budget would distort every clock under test).
 *
 * Usage: node research/graphics/round4/prototypes/measurement/serve.mjs [port]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..'); // research/graphics
const port = Number(process.argv[2]) || 8348;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.simon': 'text/plain; charset=utf-8',
};

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/slow') {
    const ms = Math.min(Math.max(Number(url.searchParams.get('ms')) || 1000, 0), 60000);
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(PNG_1PX);
    }, ms);
    return;
  }
  const filePath = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => {
  console.log('simon graphics round4 measurement server: http://127.0.0.1:' + port + '/round4/prototypes/measurement/measure.html');
});
