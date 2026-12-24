'use strict';
// Calls the module the way the Dashboard does (signed, CONTRACT §3). Invented people only.
const http = require('node:http'); const crypto = require('node:crypto'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { tdcSignature } = require('../lib/tdc-verify'); const { createApp } = require('../lib/app'); const { createStore } = require('../lib/store'); const { createArchive } = require('../lib/archive');
const SECRET = crypto.randomBytes(32).toString('hex'); const KEY = crypto.randomBytes(32).toString('hex');
const WHO = {
  owner: { user: 'olive', name: 'Olive Owner', roles: 'owner,doctor', unlock: true }, lockedOwner: { user: 'olive', name: 'Olive Owner', roles: 'owner,doctor', unlock: false }, admin: { user: 'mona', name: 'Mona Manager', roles: 'admin' },
  staff: { user: 'andy', name: 'Andy Assistant', roles: 'assistant' }, other: { user: 'hana', name: 'Hana Hygienist', roles: 'hygienist' },
};
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(500)]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hr-test-'));

/** at: the time HR believes it is (default noon Pacific on 2026-06-15). */
async function start({ at = '2026-06-15T19:00:00Z', noStore = null, copies = false, claude, suite } = {}) {
  const dir = tmp(); const out = copies ? tmp() : null; let store = noStore ? null : createStore({ dir, key: KEY }); const logs = []; const now = { at };
  const app = createApp({ secret: SECRET, store: () => store, problem: () => noStore, practice: () => 'Sample Dental', archive: createArchive(out), ...(claude ? { claude } : {}), ...(suite ? { suite } : {}), log: (l) => logs.push(JSON.stringify(l)), clock: () => new Date(now.at) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r)); const { port } = app.server.address();
  function call(method, url, who, body, { type, sign = true } = {}) {
    return new Promise((resolve, reject) => {
      const time = String(Date.now()); const h = sign ? { 'X-TDC-User': who.user, 'X-TDC-Name': who.name, 'X-TDC-Roles': who.roles, 'X-TDC-Base': '/m/hr', 'X-TDC-Time': time, 'X-TDC-Sig': tdcSignature(SECRET, time, method, url, who.user, who.roles, '/m/hr') } : {};
      if (sign && who.unlock !== undefined) { const u = String(who.unlock ? Math.floor(Date.now() / 1000) + 900 : 0); h['X-TDC-Unlock'] = u; h['X-TDC-Sig3'] = crypto.createHmac('sha256', SECRET).update(['unlock', time, who.user, u].join('\n')).digest('hex'); }
      const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(new URLSearchParams(body).toString());
      if (data) { h['Content-Type'] = type || 'application/x-www-form-urlencoded'; h['Content-Length'] = data.length; }
      const rq = http.request({ host: '127.0.0.1', port, method, path: url, headers: h, agent: false }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => { const raw = Buffer.concat(c); const text = raw.toString(); let json = null; try { json = JSON.parse(text); } catch { /* html */ } resolve({ status: res.statusCode, text, raw, json, loc: res.headers.location, headers: res.headers }); }); });
      rq.on('error', reject); if (data) rq.write(data); rq.end();
    });
  }
  const get = (u, who, o) => call('GET', u, who, undefined, o); const post = async (u, who, b = {}, o) => { // a page that answers a sent form must also open by itself, or the browser's Back button breaks
    const r = await call('POST', u, who, b, o); const here = /<body[^>]* data-hr-here="[^"]*?((?:\/m\/hr)?)(\/[^"]*)"/.exec(r.text || ''); if (here && [200, 400].includes(r.status)) { const at = here[2].replace(/^\/m\/hr/, '') || '/'; const again = await call('GET', at, who); if (again.status !== 200) throw new Error(`Back from ${u.replace(/[a-f0-9]{20}/g, ':id')} goes to ${at.replace(/[a-f0-9]{20}/g, ':id')}: ${again.status}`); } return r; }; const idOf = (r) => { if (r.status !== 303) throw new Error(`${r.status} ${(r.text.match(/hr-err[^>]*><div>([^<]*)/) || [])[1]}`); return r.loc.split('?')[0].split('/').pop(); };
  const person = async (name, more = {}) => idOf(await post('/person/new', WHO.owner, { name, status: 'active', ...more }));
  const license = async (who, pid, b) => idOf(await post(`/person/${pid}/license`, who, { kind: 'cpr', ...b }));
  const begin = async (who, form, pid, more = {}) => idOf(await post('/new', who, { form, person: pid || '', ...more })); const doc = (id) => store.forms.doc(id);
  const sign = (who, id, fields = {}, typed) => post(`/doc/${id}/sign`, who, { rev: doc(id).rev, consent: 'yes', typed: typed || who.name, ...fields });
  return { app, dir, out, begin, doc, sign, sweep: () => app.sweep(), laws: () => app.laws(), logs, now, call, get, post, person, license, store: () => store, reopen() { store = createStore({ dir, key: KEY }); },
    close: () => new Promise((r) => { app.close(() => { for (const d of [dir, out]) if (d) fs.rmSync(d, { recursive: true, force: true }); r(); }); }) };
}
module.exports = { start, WHO, SECRET, KEY, JPG, tmp };
