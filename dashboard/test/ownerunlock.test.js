'use strict';
// Owner unlock (CONTRACT §3, #441; Ryan 2026-12-17): owner's own password, 15 minutes, owner logins only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startAll, setupOwner, addUser, login, OWNER } = require('./helpers');
const { signedHeaders } = require('../lib/sign');
const { verifyTdcRequest } = require('../examples/hello-module/tdc-verify');

const SECRET = 'b'.repeat(64);
const reqOf = (h) => ({ method: 'GET', url: '/x', headers: h });

test('X-TDC-Sig3: verifier returns the signed time, 0 when changed, null when not sent', () => {
  const base = { method: 'GET', pathAndQuery: '/x', user: 'owner1', name: 'O', roles: ['owner'], base: '/m/numbers' };
  const h = signedHeaders(SECRET, { ...base, unlock: 1900000000 });
  assert.equal(verifyTdcRequest(SECRET, reqOf(h), Date.now(), { withUnlock: true }).unlockedUntil, 1900000000);
  assert.equal(verifyTdcRequest(SECRET, reqOf({ ...h, 'x-tdc-unlock': '1999999999' }), Date.now(), { withUnlock: true }).unlockedUntil, 0);
  const none = signedHeaders(SECRET, { ...base, roles: ['front'] });
  assert.equal(none['x-tdc-unlock'], undefined);
  assert.equal(verifyTdcRequest(SECRET, reqOf(none), Date.now(), { withUnlock: true }).unlockedUntil, null);
});

test('/auth/unlock: right password unlocks for 15 minutes; Lock resets; wrong password and non-owners refused', async (t) => {
  const ctx = await startAll();
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const hdr = async (c) => (await ctx.req('GET', '/m/hello/api/headers', { cookie: c })).json.headers;
  assert.equal((await hdr(cookie))['x-tdc-unlock'], '0', 'owners start locked');

  let r = await ctx.post('/auth/unlock', { password: 'wrong' }, { cookie });
  assert.equal(r.status, 400);
  assert.match(r.text, /wrong/i);
  r = await ctx.post('/auth/unlock', { password: OWNER.password }, { cookie });
  assert.equal(r.status, 200);
  const until = Number((await hdr(cookie))['x-tdc-unlock']);
  const now = Date.now() / 1000;
  assert.ok(until > now + 14 * 60 && until <= now + 15 * 60 + 2, 'about 15 minutes');
  assert.match((await hdr(cookie))['x-tdc-sig3'], /^[0-9a-f]{64}$/);

  // Lock owner numbers in the initials menu (DESIGN §5): offered while unlocked; hides them again.
  assert.equal((await ctx.req('GET', '/api/nav', { cookie })).json.ownerUnlocked, true);
  const rl = await ctx.post('/auth/relock', { next: '/settings' }, { cookie });
  assert.equal(rl.status, 303);
  assert.equal((await hdr(cookie))['x-tdc-unlock'], '0');
  assert.equal((await ctx.req('GET', '/api/nav', { cookie })).json.ownerUnlocked, false);
  await ctx.post('/auth/unlock', { password: OWNER.password }, { cookie });

  // A browser can't send its own.
  const spoof = (await ctx.req('GET', '/m/hello/api/headers', { cookie, headers: { 'x-tdc-unlock': '9999999999' } })).json.headers;
  assert.notEqual(spoof['x-tdc-unlock'], '9999999999', 'the Dashboard sends its own time');
  assert.ok(Number(spoof['x-tdc-unlock']) >= until, 'unlocked again');

  // Non-owner: no headers, can't unlock.
  await addUser(ctx, cookie, { username: 'fakeadmin', roles: ['admin'] });
  const ac = (await login(ctx, 'fakeadmin', 'staff-password-1')).cookie;
  assert.equal((await hdr(ac))['x-tdc-unlock'], undefined);
  assert.equal((await ctx.post('/auth/unlock', { password: 'staff-password-1' }, { cookie: ac })).status, 403);

  // Lock resets it (the owner has a PIN, so Lock keeps the session).
  await ctx.post('/lock', { next: '/' }, { cookie });
  await ctx.post('/unlock', { pin: OWNER.pin, next: '/' }, { cookie });
  assert.equal((await hdr(cookie))['x-tdc-unlock'], '0');
});
