import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.argv[2] || path.join(process.cwd(), 'dist', 'mock-server');
const PORT = Number(process.argv[3] || 5400);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let file;
  if (url.pathname === '/manifest.json') file = path.join(ROOT, 'manifest.json');
  else if (url.pathname.startsWith('/files/')) file = path.join(ROOT, 'files', decodeURIComponent(url.pathname.slice(7)));
  else { res.writeHead(404); res.end('not found'); return; }
  try {
    const buf = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream' });
    res.end(buf);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

server.listen(PORT, '127.0.0.1', () => console.log('mock update server on http://127.0.0.1:' + PORT + ' root=' + ROOT));
