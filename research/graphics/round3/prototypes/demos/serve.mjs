/*
 * serve.mjs — SIMON-GRAPHICS-003 tiny zero-dependency static server.
 *
 * The round3 demos run from file:// EXCEPT the bounded-worker demo, which
 * needs a real origin for module workers. This dev server (127.0.0.1 only,
 * path-traversal refused) serves research/graphics/ so both round3 and the
 * read-only round2 reuse resolve over one origin.
 *
 * Usage: node research/graphics/round3/prototypes/demos/serve.mjs [port]
 * Then:  http://127.0.0.1:8347/round3/prototypes/demos/round3-01-playground.html
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..'); // research/graphics
const port = Number(process.argv[2]) || 8347;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.simon': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const filePath = path.normalize(path.join(root, urlPath));
  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('not found: ' + urlPath);
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => {
  console.log('simon graphics round3 dev server: http://127.0.0.1:' + port + '/round3/prototypes/demos/');
});
