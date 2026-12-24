'use strict';
// The sign-up drop box: the only part of HR that faces the internet, so it runs by itself, apart from HR and
// its records. Everything is under /welcome (https://forms.…/welcome). It serves one page and passes sealed notes between
// a new employee's phone and HR. It has no key: it can't read a name, an address or anything else.
//   node signup/server.js     HOST, PORT, DATA_DIR, and HR's public key: HR_PUBLIC_KEY, or the file
//   hr-public-key.txt that HR writes in the shared folder (DATA_DIR). It isn't a secret.
// Phone:  GET /welcome/box/<id> · POST (once)      HR, signed: PUT /box/<id> · GET /box · PUT /box/<id>/reply · DELETE /box/<id>
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const BASE = '/welcome'; const ID = /^[A-Za-z0-9_-]{22}$/; const SEALED = /^[A-Za-z0-9_-]{40,60000}$/; const MAX_BODY = 64 * 1024; const MAX_BOXES = 200; const MAX_DAYS = 30; const KEEP_DONE = 3 * 864e5;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Strict-Transport-Security': 'max-age=31536000', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" };

function createBox({ dir, publicKey, clock = () => Date.now(), log = () => {}, perMinute = 600 }) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const key = crypto.createPublicKey({ key: Buffer.from(String(publicKey), 'base64url'), format: 'der', type: 'spki' });
  const files = Object.fromEntries([[BASE, 'index.html'], [`${BASE}/`, 'index.html'], [`${BASE}/page.js`, 'page.js'], [`${BASE}/page.css`, 'page.css']].map(([u, f]) => [u, { type: TYPES[path.extname(f)], data: fs.readFileSync(path.join(__dirname, 'public', f)) }]));
  const at = (id) => path.join(dir, `${id}.json`); const read = (id) => { try { return JSON.parse(fs.readFileSync(at(id), 'utf8')); } catch { return null; } };
  const write = (id, o) => { fs.writeFileSync(`${at(id)}.tmp`, JSON.stringify(o), { mode: 0o600 }); fs.renameSync(`${at(id)}.tmp`, at(id)); }; const drop = (id) => fs.rmSync(at(id), { force: true });
  const ids = () => fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).filter((n) => ID.test(n));
  const live = (id) => { const x = ID.test(id) ? read(id) : null; if (x && x.exp <= clock()) { drop(id); return null; } return x; };
  let minute = 0; let count = 0; const busy = () => { const m = Math.floor(clock() / 60000); if (m !== minute) { minute = m; count = 0; ids().forEach(live); } count += 1; return count > perMinute; };
  /** Signed by HR in the last 5 minutes, for exactly this call. */
  const fromHr = (req, body) => { const time = String(req.headers['x-hr-time'] || ''); if (!/^\d{13}$/.test(time) || Math.abs(clock() - Number(time)) > 3e5) return false; try { return crypto.verify(null, Buffer.from(`${req.method}\n${req.url}\n${time}\n${crypto.createHash('sha256').update(body).digest('hex')}`), key, Buffer.from(String(req.headers['x-hr-sig'] || ''), 'base64url')); } catch { return false; } };
  const body = (req) => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', (d) => { n += d.length; if (n <= MAX_BODY) c.push(d); }); req.on('end', () => (n > MAX_BODY ? no(Object.assign(new Error('big'), { status: 413 })) : ok(Buffer.concat(c)))); req.on('error', no); });

  async function handle(req) {
    const get = req.method === 'GET'; if (get && files[req.url]) return [200, files[req.url].data, files[req.url].type]; if (get && req.url === `${BASE}/health`) return [200, { ok: true }];
    const m = req.url.match(/^\/welcome\/box(?:\/([A-Za-z0-9_-]{22})(\/reply)?)?$/); if (!m || busy()) return [m ? 429 : 404, { error: m ? 'busy' : 'not found' }];
    const raw = await body(req); let j = {}; if (raw.length) { try { j = JSON.parse(raw.toString('utf8')); } catch { return [400, { error: 'bad' }]; } } const id = m[1]; const none = [404, { error: 'not found' }];
    if (id && !m[2] && (get || req.method === 'POST')) {
      const x = live(id); if (!x) return none; if (get) return [200, { state: x.state, hello: x.hello, reply: x.reply || null }];
      if (x.state !== 'open') return [409, { error: 'used' }]; if (!SEALED.test(j.form || '')) return [400, { error: 'bad' }]; write(id, { ...x, state: 'sent', form: j.form, reply: null }); return [200, { ok: true }];
    }
    if (!fromHr(req, raw)) return [403, { error: 'no' }];
    if (!id) return get ? [200, { waiting: ids().map((i) => [i, live(i)]).filter(([, x]) => x && x.state === 'sent').map(([i, x]) => ({ id: i, form: x.form })) }] : none;
    if (req.method === 'PUT' && !m[2]) { if (live(id)) return [409, { error: 'used' }]; if (ids().length >= MAX_BOXES) return [429, { error: 'full' }]; const exp = Number(j.exp); if (!SEALED.test(j.hello || '') || !(exp > clock()) || exp > clock() + MAX_DAYS * 864e5) return [400, { error: 'bad' }]; write(id, { state: 'open', hello: j.hello, exp }); return [200, { ok: true }]; }
    if (req.method === 'PUT') { const x = live(id); if (!x || x.state !== 'sent') return none; if (!SEALED.test(j.reply || '')) return [400, { error: 'bad' }]; const y = { state: j.again ? 'open' : 'done', hello: x.hello, reply: j.reply, exp: j.again ? x.exp : Math.min(x.exp, clock() + KEEP_DONE) }; write(id, y); return [200, { ok: true }]; } // the form itself is gone now
    if (req.method === 'DELETE') { drop(id); return [200, { ok: true }]; } return none;
  }
  const server = http.createServer((req, res) => {
    res.on('finish', () => log({ time: new Date().toISOString(), method: req.method, path: req.url.split('?')[0].replace(/\/box\/[^/]*/, '/box/:id').slice(0, 60), status: res.statusCode }));
    handle(req).catch((e) => [e.status || 500, { error: 'failed' }]).then(([status, data, type]) => { const out = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data)); res.writeHead(status, { ...HEAD, 'Content-Type': type || 'application/json', 'Content-Length': out.length }); res.end(out); });
  });
  server.requestTimeout = 20000; server.headersTimeout = 10000; server.maxConnections = 200; return server;
}
module.exports = { createBox };
if (require.main === module) {
  const { PORT = 3112, HOST = '127.0.0.1', DATA_DIR = path.join(__dirname, 'data') } = process.env; const file = path.join(DATA_DIR, 'hr-public-key.txt'); let said = false;
  const key = () => { try { const k = process.env.HR_PUBLIC_KEY || fs.readFileSync(file, 'utf8').trim(); return /^[A-Za-z0-9_-]{50,80}$/.test(k) ? k : null; } catch { return null; } };
  const begin = () => { const k = key(); if (!k) { if (!said) console.log('Waiting for HR to write its public key.'); said = true; setTimeout(begin, 10000); return; } createBox({ dir: path.join(DATA_DIR, 'boxes'), publicKey: k, log: (o) => console.log(JSON.stringify(o)) }).listen(Number(PORT), HOST, () => console.log(`Sign-up page on http://${HOST}:${PORT}${BASE}`)); }; begin();
}
