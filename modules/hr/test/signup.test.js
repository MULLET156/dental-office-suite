'use strict';
// Sign-up from home, end to end: HR, the drop box, and the phone's side of the sealing. Invented people only.
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const { webcrypto } = require('node:crypto'); const { start, WHO, tmp } = require('./helpers'); const { createBox } = require('../signup/server'); const G = require('../lib/signup');
const { owner, admin, staff } = WHO; const ANS = { phone: '555-0100', email: 'nia@example.com', address: '1 Sample St, Toledo OR', bm: '2', bd: '30', en0: 'Sam Sample', er0: 'Parent', ep0: '555-0101', login: 'nian' };
async function setup(fn) {
  const t = await start({ at: new Date().toISOString() }); const page = (await t.get('/settings/signup', owner)).text; const pub = page.match(/data-copy="([A-Za-z0-9_-]{50,})"/)[1]; const logs = []; const dir = tmp();
  const box = createBox({ dir, publicKey: pub, log: (o) => logs.push(JSON.stringify(o)) }); await new Promise((r) => box.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${box.address().port}`;
  const on = () => t.post('/settings/signup', owner, { url }); const pid = await t.person('Nia New', { title: 'Dental assistant' });
  const phone = async (link) => { const m = link.match(/#(.{22})\.(.{43})$/); const [, id, k] = m; return { id, k, look: async () => (await fetch(`${url}/welcome/box/${id}`)).json(), send: async (a, raw) => fetch(`${url}/welcome/box/${id}`, { method: 'POST', body: JSON.stringify({ form: raw || G.seal(k, id, 'form', a) }) }) }; };
  const link = async () => { const r = await t.post(`/person/${pid}/signup`, admin, { as: 'make' }); assert.equal(r.status, 303, r.text.slice(0, 300)); return (await t.get(`/person/${pid}/signup`, admin)).text.match(/data-copy="(http[^"]+)"/)[1]; };
  try { await fn({ t, url, on, pid, phone, link, logs, dir, box }); } finally { await new Promise((r) => { box.close(r); box.closeAllConnections(); }); await t.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
test('off until the owner turns it on; only the owner can; bad addresses refused', () => setup(async ({ t, url, on, pid }) => {
  assert.equal((await t.get(`/person/${pid}/signup`, admin)).status, 404); assert.ok(!(await t.get(`/person/${pid}`, admin)).text.includes('sign-up link')); for (const w of [admin, staff]) { assert.equal((await t.get('/settings/signup', w)).status, 404); assert.equal((await t.post('/settings/signup', w, { url })).status, 404); }
  for (const bad of ['http://example.com', 'https://a.example/x', 'https://u:p@a.example', 'javascript:x', 'ftp://x']) assert.equal((await t.post('/settings/signup', owner, { url: bad })).status, 400, bad); assert.equal(await t.app.signups(), 0);
  assert.equal((await on()).status, 303); assert.equal((await t.get(`/person/${pid}/signup`, staff)).status, 404); assert.equal((await t.get(`/person/${pid}/signup`, admin)).status, 200);
}));
test('a link, filled in on the phone, lands on the record once and is told so', () => setup(async ({ t, on, pid, phone, link, logs, dir, url }) => {
  await on(); const l = await link(); const p = await phone(l); const hello = G.open(p.k, p.id, 'hello', (await p.look()).hello); assert.deepEqual([hello.office, hello.first, hello.login], ['Sample Dental', 'Nia', 'nian']);
  assert.equal((await p.send(ANS)).status, 200); assert.equal((await p.send(ANS)).status, 409); assert.equal((await p.look()).state, 'sent'); assert.equal(await t.app.signups(), 1);
  const x = t.store().people.get(pid); assert.deepEqual([x.phone, x.email, x.want, x.birthday, x.emergency[0].name], ['555-0100', 'nia@example.com', 'nian', undefined, 'Sam Sample'].map((v, i) => (i === 3 ? x.birthday : v))); assert.ok(!x.birthday || x.birthday.d !== 30, 'February 30 isn’t kept');
  const r = await p.look(); assert.equal(r.state, 'done'); assert.ok(G.open(p.k, p.id, 'reply', r.reply).title.includes('details are in')); assert.equal((await p.send(ANS)).status, 409); assert.equal(await t.app.signups(), 0);
  const disk = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join(''); assert.ok(!disk.includes('"form"') && !disk.includes('555-0100') && !disk.includes('nia@example.com') && !disk.includes('Sam Sample') && !disk.includes(p.k)); assert.ok(!logs.join('').includes(p.id)); assert.ok(!t.logs.join('').includes(p.k));
  assert.ok((await t.get('/admin', admin)).text.includes('Nia New is asking for a login')); assert.equal(t.store().people.get(pid).login || null, null, 'never a login by itself'); await t.post(`/person/${pid}/accounts`, admin, { what: 'login', as: 'done' }); assert.ok(!(await t.get('/admin', admin)).text.includes('asking for a login'));
  assert.ok((await t.get('/history', admin)).text.includes('sign-up link')); assert.ok(!JSON.stringify(t.store().signups().list).includes(p.k), 'the key is gone once used'); void url;
}));
test('sent back when something is wrong, then accepted; stopped links are dead', () => setup(async ({ t, on, pid, phone, link }) => {
  await on(); const p = await phone(await link()); await p.send(null, 'A'.repeat(60)); await t.app.signups(); let r = await p.look(); assert.equal(r.state, 'open'); await p.send({ ...ANS, address: '123-45-6789' }); await t.app.signups(); r = await p.look(); assert.ok(G.open(p.k, p.id, 'reply', r.reply).title.includes('Social Security')); assert.equal(t.store().people.get(pid).phone || '', '');
  await p.send(ANS); await t.app.signups(); assert.equal((await p.look()).state, 'done');
  const q = await phone(await link()); const z = await phone(await link()); assert.equal((await q.send(ANS)).status, 404, 'a new link stops the old one'); await t.post(`/person/${pid}/signup`, admin, { as: 'cancel' }); assert.equal((await z.send(ANS)).status, 404);
}));
test('the box takes orders only from this HR, and says little', () => setup(async ({ on, link, phone, url }) => {
  await on(); const p = await phone(await link()); for (const [m, u] of [['GET', '/welcome/box'], ['PUT', `/welcome/box/${'a'.repeat(22)}`], ['PUT', `/welcome/box/${p.id}/reply`], ['DELETE', `/welcome/box/${p.id}`]]) assert.equal((await fetch(url + u, { method: m, headers: { 'X-HR-Time': String(Date.now()), 'X-HR-Sig': 'AAAA' }, ...(m === 'GET' ? {} : { body: '{}' }) })).status, 403, m + u);
  assert.equal((await fetch(`${url}/welcome/box/${'b'.repeat(22)}`)).status, 404); assert.equal((await fetch(`${url}/welcome/box/${p.id}`, { method: 'POST', body: 'x'.repeat(70000) })).status, 413); assert.equal((await fetch(`${url}/welcome/box/${p.id}`, { method: 'POST', body: '{"form":"<b>"}' })).status, 400); assert.equal((await fetch(`${url}/../server.js`)).status, 404);
  assert.equal((await fetch(`${url}/`)).status, 404); const h = await fetch(`${url}/welcome`); assert.equal(h.status, 200); assert.ok(h.headers.get('content-security-policy').includes("default-src 'none'")); const html = await h.text(); assert.ok(!/<script>|style=|onclick/.test(html));
}));
test('the phone’s sealing (WebCrypto) and HR’s are the same', async () => {
  const k = Buffer.alloc(32, 7).toString('base64url'); const id = 'c'.repeat(22); const e = new TextEncoder(); const base = await webcrypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), 'HKDF', false, ['deriveKey']); const key = await webcrypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: e.encode('hr-signup form') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = Buffer.alloc(12, 1); const c = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: e.encode(`form:${id}`) }, key, e.encode('{"a":"é"}')); const s = Buffer.concat([iv, Buffer.from(c)]).toString('base64url'); assert.deepEqual(G.open(k, id, 'form', s), { a: 'é' }); assert.throws(() => G.open(k, id, 'reply', s)); assert.throws(() => G.open(k, 'd'.repeat(22), 'form', s));
});
test('accounts: what to type elsewhere, marked done with the checklist', () => setup(async ({ t, pid }) => {
  await t.post(`/person/${pid}/checklist`, admin, { as: 'start' }); assert.equal((await t.get(`/person/${pid}/accounts`, staff)).status, 404); const h = (await t.get(`/person/${pid}/accounts`, admin)).text; for (const w of ['Open Dental', 'QuickBooks Payroll', 'nian']) assert.ok(h.includes(w), w);
  assert.equal((await t.post(`/person/${pid}/accounts`, admin, { what: 'od', as: 'done' })).status, 303); assert.ok(t.store().people.get(pid).checklist.done.od); assert.ok((await t.get(`/person/${pid}`, admin)).text.includes('Accounts to make (2)')); await t.post(`/person/${pid}/accounts`, admin, { what: 'od', as: 'undo' }); assert.ok(!t.store().people.get(pid).checklist.done.od); assert.equal((await t.post(`/person/${pid}/accounts`, admin, { what: 'x' })).status, 404);
}));
