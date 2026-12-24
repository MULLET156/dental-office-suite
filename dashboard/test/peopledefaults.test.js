'use strict';
// Starting password, first-login change, archive, PRN/Temp (Ryan 2026-12-23). Fake staff only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startAll, setupOwner, OWNER } = require('./helpers');

test('starting password: owner sets it; new people use it once, then must pick their own', async (t) => {
  const ctx = await startAll();
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  // Without a starting password, a password must be typed.
  let r = await ctx.post('/settings/staff/add', { name: 'Fake One', username: 'fakeone', roles: 'assistant' }, { cookie });
  assert.equal(ctx.app.users.get('fakeone'), null);
  await ctx.post('/settings/staff/starting', { password: 'Welcome-Fake-1' }, { cookie });
  assert.match(ctx.app.config.data.startingPasswordHash, /^scrypt\$/, 'only a hash is kept');
  assert.ok(!JSON.stringify(ctx.app.config.data).includes('Welcome-Fake-1'));
  r = await ctx.post('/settings/staff/add', { name: 'Fake One', username: 'fakeone', roles: 'assistant', kind: 'prn' }, { cookie });
  const u = ctx.app.users.get('fakeone');
  assert.ok(u && u.mustChange, 'added with the starting password');
  assert.equal(u.kind, 'prn');

  // First login: everything sends them to pick a password.
  const li = await ctx.post('/login', { username: 'fakeone', password: 'Welcome-Fake-1', next: '/' });
  const c1 = li.headers['set-cookie'].map((x) => x.split(';')[0]).join('; ');
  let g = await ctx.req('GET', '/', { cookie: c1, headers: { 'sec-fetch-mode': 'navigate', accept: 'text/html' } });
  assert.equal(g.status, 302);
  assert.equal(g.headers.location, '/account/first');
  assert.equal((await ctx.req('GET', '/api/nav', { cookie: c1 })).status, 403);
  assert.match((await ctx.req('GET', '/account/first', { cookie: c1 })).text, /Pick your own now/);
  // Not the starting password again, and both the same.
  await ctx.post('/account/first', { password: 'Welcome-Fake-1', password2: 'Welcome-Fake-1' }, { cookie: c1 });
  assert.equal(ctx.app.users.get('fakeone').mustChange, true);
  await ctx.post('/account/first', { password: 'mine-1', password2: 'mine-2' }, { cookie: c1 });
  assert.equal(ctx.app.users.get('fakeone').mustChange, true);
  await ctx.post('/account/first', { password: 'my-own-pass', password2: 'my-own-pass' }, { cookie: c1 });
  assert.equal(ctx.app.users.get('fakeone').mustChange, false);
  assert.equal((await ctx.req('GET', '/api/nav', { cookie: c1 })).status, 200);
  // A typed password works as before (no forced change).
  await ctx.post('/settings/staff/add', { name: 'Fake Two', username: 'faketwo', roles: 'front', password: 'typed-pass' }, { cookie });
  assert.equal(ctx.app.users.get('faketwo').mustChange, false);
  // The login list shows PRN.
  assert.match((await ctx.req('GET', '/login')).text, /<b>Fake<\/b><span>Assistant · PRN<\/span>/);
});

test('archive: no login, off the login page, in Archived; restore brings them back; Works saved', async (t) => {
  const ctx = await startAll();
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/staff/add', { name: 'Fake Temp', username: 'faketemp', roles: 'assistant', password: 'temp-pass' }, { cookie });
  await ctx.post('/settings/staff/faketemp', { name: 'Fake Temp', roles: 'assistant', kindShown: '1', kind: 'temp' }, { cookie });
  assert.equal(ctx.app.users.get('faketemp').kind, 'temp');
  let page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /tdc-badge">Temp</);

  await ctx.post('/settings/staff/faketemp/archive', {}, { cookie });
  assert.equal(ctx.app.users.get('faketemp').archived, true);
  assert.doesNotMatch((await ctx.req('GET', '/login')).text, /faketemp/);
  assert.equal((await ctx.post('/login', { username: 'faketemp', password: 'temp-pass', next: '/' })).status, 401);
  page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /Archived \(1\)/);
  assert.match(page, /action="\/settings\/staff\/faketemp\/restore"/);
  // Can't archive yourself.
  await ctx.post(`/settings/staff/${OWNER.username}/archive`, {}, { cookie });
  assert.ok(!ctx.app.users.get(OWNER.username).archived);

  await ctx.post('/settings/staff/faketemp/restore', {}, { cookie });
  assert.equal(ctx.app.users.get('faketemp').archived, false);
  assert.ok([302, 303].includes((await ctx.post('/login', { username: 'faketemp', password: 'temp-pass', next: '/' })).status));
});
