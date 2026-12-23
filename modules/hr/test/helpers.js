'use strict';
// Calls the module the way the Dashboard does (signed, CONTRACT §3). Invented people only.
const http = require('node:http'); const crypto = require('node:crypto'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { tdcSignature } = require('../lib/tdc-verify');
const { createApp } = require('../lib/app'); const { createStore } = require('../lib/store');
const SECRET = crypto.randomBytes(32).toString('hex');
const WHO = {
  owner: { user: 'olive', name: 'Olive Owner', roles: 'owner,doctor', unlock: true },
  lockedOwner: { user: 'olive', name: 'Olive Owner', roles: 'owner,doctor', unlock: false },
  admin: { user: 'mona', name: 'Mona Manager', roles: 'admin' },
  staff: { user: 'andy', name: 'Andy Assistant', roles: 'assistant' },
  other: { user: 'hana', name: 'Hana Hygienist', roles: 'hygienist' },
};
async function start() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-test-')); const store = createStore({ dir }); const logs = [];
  const app = createApp({ secret: SECRET, practice: 'Sample Dental', store, log: (l) => logs.push(l) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r)); const { port } = app.server.address();
  function call(method, url, who, body, { type, sign = true } = {}) {
    return new Promise((resolve, reject) => {
      const time = String(Date.now()); const h = {};
      if (sign) {
        Object.assign(h, { 'X-TDC-User': who.user, 'X-TDC-Name': who.name, 'X-TDC-Roles': who.roles, 'X-TDC-Base': '/m/hr', 'X-TDC-Time': time, 'X-TDC-Sig': tdcSignature(SECRET, time, method, url, who.user, who.roles, '/m/hr') });
        if (who.roles.includes('owner')) { const u = String(who.unlock ? Math.floor(Date.now() / 1000) + 900 : 0); h['X-TDC-Unlock'] = u; h['X-TDC-Sig3'] = crypto.createHmac('sha256', SECRET).update(['unlock', time, who.user, u].join('\n')).digest('hex'); }
      }
      const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(new URLSearchParams(body).toString());
      if (data) { h['Content-Type'] = type || 'application/x-www-form-urlencoded'; h['Content-Length'] = data.length; }
      const rq = http.request({ host: '127.0.0.1', port, method, path: url, headers: h, agent: false }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => { const text = Buffer.concat(c).toString(); let json = null; try { json = JSON.parse(text); } catch { /* html */ } resolve({ status: res.statusCode, text, json, loc: res.headers.location, headers: res.headers }); }); });
      rq.on('error', reject); if (data) rq.write(data); rq.end();
    });
  }
  const get = (u, who) => call('GET', u, who); const post = (u, who, b = {}) => call('POST', u, who, b);
  /** Opens HR once as each person, so they're on the People list. */
  async function everyone() { for (const w of [WHO.owner, WHO.admin, WHO.staff, WHO.other]) await get('/', w); }
  const person = (user) => store.people().find((x) => x.user === user);
  async function begin(who, form, personId, extra = {}) { const r = await post('/new', who, { form, person: personId || '', ...extra }); if (r.status !== 303) throw new Error(`${form}: ${r.status} ${(r.text.match(/tdc-msg-error[^]*?<div>([^<]*)/) || [])[1]}`); return r.loc.split('/').pop(); }
  const rev = (id) => String(store.doc(id).rev);
  const sign = (who, id, fields = {}, typed) => post(`/doc/${id}/sign`, who, { rev: rev(id), consent: 'yes', typed: typed || who.name, ...fields });
  return { dir, store, logs, call, get, post, everyone, person, begin, rev, sign, close: () => new Promise((r) => { app.close(() => { fs.rmSync(dir, { recursive: true, force: true }); r(); }); }) };
}
module.exports = { start, WHO, SECRET };
