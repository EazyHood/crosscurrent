import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('./docs/', import.meta.url));
const port = Number(process.env.PORT || 8429);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
};
createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) throw new Error();
    const url = new URL(req.url, 'http://localhost/');
    const local = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const full = resolve(root, local);
    if (!full.startsWith(resolve(root) + sep) || !types[extname(full)]) throw new Error();
    const data = await readFile(full);
    res.writeHead(200, {
      'Content-Type': types[extname(full)],
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'GET' ? data : undefined);
  } catch {
    res.writeHead(404);
    res.end('Page not found');
  }
}).listen(port, '127.0.0.1', () => console.log('Crosscurrent · http://127.0.0.1:' + port));
