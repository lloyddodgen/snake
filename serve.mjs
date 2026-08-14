// Minimal static server so `npm start` works with zero dependencies.
//
// Why this exists: browsers refuse to load ES modules over file:// (the origin
// is null, so the module fetch fails CORS). Opening index.html by double-click
// gives you a dead canvas. Serving over http fixes it.
//
//   node serve.mjs           serve on 4173
//   node serve.mjs --open    serve and open a browser

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const startPort = Number(process.env.PORT || 4173);
const shouldOpen = process.argv.includes('--open');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

async function handler(req, res) {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const relative = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  const file = path.join(root, relative);

  // Never serve anything outside the project directory.
  if (!file.startsWith(root)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  try {
    const body = await fs.readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
  }
}

function openBrowser(url) {
  const [command, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).unref();
}

// A stale server from an earlier run shouldn't stop you playing.
function listen(port, attemptsLeft) {
  const server = http.createServer(handler);

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
      listen(port + 1, attemptsLeft - 1);
      return;
    }
    console.error(`Could not start the server: ${error.message}`);
    process.exit(1);
  });

  server.listen(port, () => {
    const url = `http://localhost:${port}`;
    console.log(`\n  Snake is running at ${url}`);
    console.log('  Press Ctrl+C to stop.\n');
    if (shouldOpen) openBrowser(url);
  });
}

listen(startPort, 10);
