'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const roots = [
  { prefix: '/admin/', root: path.resolve(__dirname, '../../admin-v2') },
];
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }

  if (pathname === '/') {
    res.writeHead(302, { Location: '/admin/' }).end();
    return;
  }
  if (pathname === '/admin') {
    res.writeHead(301, { Location: '/admin/' }).end();
    return;
  }
  if (pathname === '/admin-v2' || pathname.startsWith('/admin-v2/')) {
    res.writeHead(301, { Location: '/admin/' }).end();
    return;
  }

  const mount = roots.find((entry) => pathname.startsWith(entry.prefix));
  if (!mount) {
    res.writeHead(404).end();
    return;
  }

  const relative = pathname.slice(mount.prefix.length) || 'index.html';
  const target = path.resolve(mount.root, relative);
  if (target !== mount.root && !target.startsWith(mount.root + path.sep)) {
    res.writeHead(403).end();
    return;
  }

  fs.readFile(target, (error, bytes) => {
    if (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(target)] || 'application/octet-stream',
      'Content-Security-Policy': contentSecurityPolicy,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    res.end(bytes);
  });
}).listen(4173, '127.0.0.1');
