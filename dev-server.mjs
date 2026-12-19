import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import healthHandler from './api/health.js';
import roomsIndexHandler from './api/rooms/index.js';
import roomCodeHandler from './api/rooms/[code].js';
import roomJoinHandler from './api/rooms/[code]/join.js';
import roomAnswerHandler from './api/rooms/[code]/answer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

export function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      if (pathname === '/api/health') {
        req.query = Object.fromEntries(url.searchParams);
        return await healthHandler(req, res);
      }
      if (pathname === '/api/rooms') {
        req.query = Object.fromEntries(url.searchParams);
        return await roomsIndexHandler(req, res);
      }

      const joinMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/join$/);
      if (joinMatch) {
        req.query = { ...Object.fromEntries(url.searchParams), code: decodeURIComponent(joinMatch[1]) };
        return await roomJoinHandler(req, res);
      }

      const answerMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/answer$/);
      if (answerMatch) {
        req.query = { ...Object.fromEntries(url.searchParams), code: decodeURIComponent(answerMatch[1]) };
        return await roomAnswerHandler(req, res);
      }

      const roomMatch = pathname.match(/^\/api\/rooms\/([^/]+)$/);
      if (roomMatch) {
        req.query = { ...Object.fromEntries(url.searchParams), code: decodeURIComponent(roomMatch[1]) };
        return await roomCodeHandler(req, res);
      }

      // Static file serving
      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.join(__dirname, safePath);

      if (!fullPath.startsWith(__dirname)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const data = await fs.readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(data);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err?.message || 'Internal server error' }));
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`Iron Valor Trivia dev server running at http://localhost:${PORT}`);
  });
}
