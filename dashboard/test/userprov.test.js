'use strict';
// "This is a provider" in Settings → People (Ryan, 2026-12-16) and CONTRACT §3 X-TDC-Prov / X-TDC-Sig2 (#210).
// Fake staff and fake providers only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, OWNER } = require('./helpers');
const { signedHeaders, verify } = require('../lib/sign');
const { verifyTdcRequest } = require('../examples/hello-module/tdc-verify');

const SECRET = 'a'.repeat(64);
const reqOf = (h, url = '/x') => ({ method: 'GET', url, headers: h });

test('X-TDC-Sig2 signs prov; both verifiers return it, and only when it is signed', () => {
  const h = signedHeaders(SECRET, { method: 'GET', pathAndQuery: '/x', user: 'fakedoc', name: 'Fake Doc', roles: ['doctor'], base: '/m/notes', prov: '7' });
  assert.equal(h['x-tdc-prov'], '7');
  assert.deepEqual(verify(SECRET, reqOf(h), Date.now(), { withProv: true }), { prov: '7' });
  assert.equal(verifyTdcRequest(SECRET, reqOf(h), Date.now(), { withProv: true }).prov, '7');
  assert.equal(verify(SECRET, reqOf(h)), true, 'X-TDC-Sig is unchanged');
  const forged = { ...h, 'x-tdc-prov': '8' };
  assert.equal(verifyTdcRequest(SECRET, reqOf(forged), Date.now(), { withProv: true }).prov, '', 'a changed prov is no provider');
  const noSig2 = { ...h }; delete noSig2['x-tdc-sig2'];
  assert.equal(verifyTdcRequest(SECRET, reqOf(noSig2), Date.now(), { withProv: true }).prov, '');
  const none = signedHeaders(SECRET, { method: 'GET', pathAndQuery: '/x', user: 'fakefront', name: 'Fake', roles: ['front'], base: '/m/notes' });
  assert.equal(none['x-tdc-prov'], '');
  assert.equal(verifyTdcRequest(SECRET, reqOf(none), Date.now(), { withProv: true }).prov, '');
});

test('People: tick This is a provider, pick one; modules get it; untick removes it', async (t) => {
  const ctx = await startAll({ shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  fs.mkdirSync(path.join(ctx.modulesDir, 'gateway'), { recursive: true });
  fs.writeFileSync(path.join(ctx.modulesDir, 'gateway', 'providers.json'), JSON.stringify({ updatedAt: '2026-12-16T05:00:00Z', providers: [
    { provNum: 1, abbr: 'DOC1', name: 'Dr. Example', hidden: false }, { provNum: 2, abbr: 'HYG1', name: 'Hygienist Example', hidden: false }] }));
  let page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /This is a provider/);
  assert.match(page, /<option value="1">DOC1 · Dr\. Example<\/option>/);

  const save = (fields) => ctx.post(`/settings/staff/${OWNER.username}`, { name: OWNER.name, roles: 'owner', ...fields }, { cookie });
  const after = async (fields) => { const r = await save(fields); return (await ctx.req('GET', r.headers.location, { cookie })).text; };
  assert.match(await after({ isProv: '1', prov: '' }), /Pick which provider/);
  assert.match(await after({ isProv: '1', prov: '99' }), /Pick which provider/, 'only a provider from the list');
  await save({ isProv: '1', prov: '1' });
  page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /Provider DOC1/);
  let hd = (await ctx.req('GET', '/m/hello/api/headers', { cookie, headers: { 'x-tdc-prov': '2' } })).json.headers;
  assert.equal(hd['x-tdc-prov'], '1', 'from the Dashboard, never the browser');
  assert.match(hd['x-tdc-sig2'], /^[0-9a-f]{64}$/);

  // One login per provider (CONTRACT §3).
  await ctx.post('/settings/staff/add', { name: 'Fake Second', username: 'fakesecond', roles: 'doctor', password: 'x', isProv: '1', prov: '1' }, { cookie })
    .then((r) => ctx.req('GET', r.headers.location, { cookie })).then((p) => assert.match(p.text, /already linked to Olive Owner/));

  await save({ prov: '1' }); // box unticked
  hd = (await ctx.req('GET', '/m/hello/api/headers', { cookie })).json.headers;
  assert.equal(hd['x-tdc-prov'], '');
});

test('People: apps they can open — saved per person; rail, Go to, tiles and /m/<id>/ follow it; owners keep all', async (t) => {
  const { addUser, login } = require('./helpers');
  const ctx = await startAll({ shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await addUser(ctx, cookie, { username: 'fakefront', name: 'Fake Front', roles: ['front'] });
  const sc = (await login(ctx, 'fakefront', 'staff-password-1')).cookie;
  // Before any choice: roles decide (hello allows everyone).
  assert.equal((await ctx.req('GET', '/m/hello/', { cookie: sc })).status, 200);
  let page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /Apps they can open/);
  assert.match(page, /name="apps" value="hello" checked/);
  // Untick hello for Fake Front.
  await ctx.post('/settings/staff/fakefront', { name: 'Fake Front', roles: 'front', appsShown: '1' }, { cookie });
  const r = await ctx.req('GET', '/m/hello/', { cookie: sc });
  assert.equal(r.status, 403);
  const nav = (await ctx.req('GET', '/api/nav', { cookie: sc })).json;
  assert.ok(!nav.modules.some((m) => m.id === 'hello'), 'not in the rail or Go to');
  page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /0 of \d+ apps/);
  // Tick it again.
  await ctx.post('/settings/staff/fakefront', { name: 'Fake Front', roles: 'front', appsShown: '1', apps: 'hello' }, { cookie });
  assert.equal((await ctx.req('GET', '/m/hello/', { cookie: sc })).status, 200);
  // An owner can't be narrowed.
  await ctx.post(`/settings/staff/${OWNER.username}`, { name: OWNER.name, roles: 'owner', appsShown: '1' }, { cookie });
  assert.equal((await ctx.req('GET', '/m/hello/', { cookie })).status, 200);
});
