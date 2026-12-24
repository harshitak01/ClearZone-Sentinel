/** Loopback-only development server. Hosted requests use app/api/workspace/route.ts. */
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { workspace } from '../lib/workspace.ts';

const port = Number(process.env.PORT || 5173);
const root = resolve('public');
mkdirSync('.sites-runtime', { recursive: true });
const db = new DatabaseSync(
  process.env.CLEARZONE_TEST === '1' ? ':memory:' : '.sites-runtime/reports.sqlite',
);
if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='hazards'").get()) {
  db.exec(readFileSync('drizzle/0000_pretty_ben_urich.sql', 'utf8'));
}
// Provide the subset of the D1 interface used by the shared report handlers.
const DB = {
  prepare(sql) {
    const statement = db.prepare(sql);
    let params = [];
    return {
      bind(...args) {
        params = args;
        return this;
      },
      first: () => statement.get(...params),
      all: () => ({ results: statement.all(...params) }),
      run: () => ({ meta: statement.run(...params) }),
    };
  },
};
const sessions = new Map();
const accounts = new Map([
  ['resident', 'Road user'],
  ['officer', 'Field officer'],
  ['admin', 'Administrator'],
]);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.geojson': 'application/geo+json',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.zip': 'application/zip',
};
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  const send = (status, body, type = 'text/plain; charset=utf-8') => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(body);
  };
  const host = req.headers.host;
  if (!['localhost:' + port, '127.0.0.1:' + port].includes(host)) return send(403, 'Local access only');
  const origin = 'http://' + host;
  try {
    const url = new URL(req.url, origin);
    const session = req.headers.cookie?.match(/(?:^|; *)cz_session=([^;]+)/)?.[1];
    const user = sessions.get(session) || null;
    const method = req.method;
    if (method === 'POST' && req.headers.origin !== origin) return send(403, 'Invalid origin');
    if (method === 'POST' && url.pathname === '/local/account') {
      const role = url.searchParams.get('role');
      if (!accounts.has(role) && role !== 'logout') return send(400, 'Invalid account');
      sessions.delete(session);
      const key = crypto.randomUUID();
      if (role !== 'logout')
        sessions.set(key, {
          userId: role,
          displayName: accounts.get(role),
          email: role + '@local.test',
        });
      res.setHeader(
        'Set-Cookie',
        'cz_session=' +
          key +
          '; Path=/; HttpOnly; SameSite=Strict' +
          (role === 'logout' ? '; Max-Age=0' : ''),
      );
      return send(200, 'OK');
    }
    if (url.pathname === '/api/workspace') {
      const handler = workspace(
        { DB, ADMIN_EMAIL: 'admin@local.test' },
        async () => user,
        () => '#local-login',
        () => '#local-logout',
      );
      if (method === 'GET') {
        const result = await handler.GET();
        return send(
          result.status,
          JSON.stringify({ ...(await result.json()), local: true }),
          'application/json',
        );
      }
      if (method !== 'POST') return send(405, 'GET or POST required');
      const chunks = [];
      let size = 0;
      for await (const bytes of req) {
        size += bytes.length;
        if (size > 1800000)
          return send(413, JSON.stringify({ error: 'Upload too large' }), 'application/json');
        chunks.push(bytes);
      }
      const result = await handler.POST(
        new Request(url, { headers: req.headers, method, body: Buffer.concat(chunks) }),
      );
      return send(result.status, await result.text(), 'application/json');
    }
    if (!['GET', 'HEAD'].includes(method)) return send(405, 'Method not allowed');
    const path = resolve(
      root,
      url.pathname === '/' ? 'workspace.html' : '.' + decodeURIComponent(url.pathname),
    );
    if (!path.startsWith(root + sep)) return send(404, 'Not found');
    const content = await readFile(path);
    return send(200, content, types[extname(path)] || 'application/octet-stream');
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EISDIR') return send(404, 'Not found');
    console.error(e);
    send(500, JSON.stringify({ error: 'Local server error' }), 'application/json');
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log('ClearZone Sentinel running at http://127.0.0.1:' + port),
);
