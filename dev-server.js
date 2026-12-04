/*
 * Local preview server (for testing only; never deployed).
 *   npm install, then:  node dev-server.js  ->  http://localhost:5502
 * Serves the site and runs POST /api/submit through api/submit.js, the same
 * code Vercel runs. To really send the email, set GMAIL_USER and
 * GMAIL_APP_PASSWORD in the terminal first; without them the form shows its
 * error message.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const submit = require('./api/submit');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 5502;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

// Give the request the helpers Vercel adds (req.body, res.status, res.json).
function handleSubmit(req, res) {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 20000) req.destroy(); });
  req.on('end', () => {
    try { req.body = JSON.parse(body); } catch (e) { req.body = body; }
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); return res; };
    Promise.resolve(submit(req, res)).catch((e) => { console.error(e); res.statusCode = 500; res.end(); });
  });
}

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/api/submit') return handleSubmit(req, res);
  if (/^\/(api|data|node_modules)\//.test(url) || url.endsWith('.php')) { res.writeHead(403); return res.end('Forbidden'); }
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(PORT, () => console.log('Preview: http://localhost:' + PORT));
