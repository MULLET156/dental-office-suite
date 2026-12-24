'use strict';
// Invite links (#580) and people.json for HR (#578); Ryan OK 2026-12-23. Fake staff and records only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, OWNER } = require('./helpers');

const REF = 'a1b2c3d4e5f6a7b8c9d0';

test('invite: make a link (from HR\'s button), join with it once, login waits for approval, lands in HR', async (t) => {
  const ctx = await startAll({ hello: true, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'hr' }, { cookie });
  await ctx.post('/settings/modules/hr/switch', { on: '1' }, { cookie });

  // people.json for HR, with the invite path.
  const pj = () => JSON.parse(fs.readFileSync(path.join(ctx.modulesDir, 'hr', 'people.json'), 'utf8'));
  assert.equal(pj().invite, '/settings/staff/invite');
  assert.deepEqual(pj().people.map((p) => p.login), [OWNER.username]);
  assert.ok(!JSON.stringify(pj()).includes('scrypt'), 'no hashes');

  // HR's Invite button posts name + ref; the form; then the link.
  const form = await ctx.post('/settings/staff/invite', { name: 'Fake New Person', ref: REF }, { cookie });
  assert.match(form.text, /value="Fake New Person"/);
  assert.match(form.text, new RegExp(`name="ref" value="${REF}"`));
  assert.doesNotMatch(form.text, /value="owner"|value="admin"/, 'never owner or admin');
  const made = await ctx.post('/settings/staff/invite/make', { name: 'Fake New Person', ref: REF, roles: 'assistant', kind: 'prn' }, { cookie });
  const link = (made.text.match(/https:\/\/[^"]+\/join\/([A-Za-z0-9_-]+)/) || [])[1];
  assert.ok(link, 'link shown');
  assert.match(made.text, /href="mailto:/);
  assert.match(made.text, /href="sms:/);
  assert.match(made.text, /<svg/);
  assert.ok(!JSON.stringify(ctx.app.config.data).includes(link), 'only the hash is kept');
  // Owner/admin smuggled in: dropped.
  const bad = await ctx.post('/settings/staff/invite/make', { name: 'X', roles: 'owner' }, { cookie });
  assert.equal(bad.status, 400);

  // The new person (no login).
  assert.match((await ctx.req('GET', `/join/${link}`)).text, /Welcome, Fake/);
  let j = await ctx.post(`/join/${link}`, { username: 'fakenew', password: 'a', password2: 'b' });
  assert.equal(j.status, 400);
  j = await ctx.post(`/join/${link}`, { username: 'fakenew', password: 'new-pass', password2: 'new-pass' });
  assert.match(j.text, /works once the owner or office manager switches it on/);
  const u = ctx.app.users.get('fakenew');
  assert.ok(u.pending && u.disabled, 'off until approved');
  assert.deepEqual(u.roles, ['assistant']);
  assert.equal(u.kind, 'prn');
  assert.equal(u.ref, REF);
  assert.equal((await ctx.req('GET', `/join/${link}`)).status, 404, 'works once');
  assert.equal((await ctx.post('/login', { username: 'fakenew', password: 'new-pass', next: '/' })).status, 401, 'no login before approval');
  const p = pj().people.find((x) => x.login === 'fakenew');
  assert.deepEqual([p.ref, p.on, p.asking, p.works], [REF, false, true, 'prn']);
  assert.match((await ctx.req('GET', '/settings/staff', { cookie })).text, /Asks for a login/);

  // Approve with the switch: they log in and land in HR's welcome.
  await ctx.post('/settings/staff/fakenew/switch', { on: '1' }, { cookie });
  assert.ok(!ctx.app.users.get('fakenew').pending);
  const li = await ctx.post('/login', { username: 'fakenew', password: 'new-pass', next: '/' });
  assert.equal(li.headers.location, '/m/hr/welcome');
  assert.equal(pj().people.find((x) => x.login === 'fakenew').on, true);
});

test('invite: cancel stops the link; a bad link is a plain "doesn\'t work" page', async (t) => {
  const ctx = await startAll();
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const made = await ctx.post('/settings/staff/invite/make', { name: 'Fake Later', roles: 'front' }, { cookie });
  const link = made.text.match(/\/join\/([A-Za-z0-9_-]+)/)[1];
  const id = ctx.app.config.data.invites[0].id;
  assert.match((await ctx.req('GET', '/settings/staff', { cookie })).text, /Invite links[\s\S]*Fake Later/);
  await ctx.post(`/settings/staff/invite/${id}/cancel`, {}, { cookie });
  const g = await ctx.req('GET', `/join/${link}`);
  assert.equal(g.status, 404);
  assert.match(g.text, /doesn't work any more/);
  assert.equal((await ctx.req('GET', '/join/not-a-real-link-at-all-xx')).status, 404);
});

test('add-person (HR\'s Make a login): form filled in, nothing made until Save, ref kept; hr gets the AI key by default (#596)', async (t) => {
  const ctx = await startAll({ shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'hr' }, { cookie });
  await ctx.post('/settings/modules/hr/switch', { on: '1' }, { cookie });
  const pj = JSON.parse(fs.readFileSync(path.join(ctx.modulesDir, 'hr', 'people.json'), 'utf8'));
  assert.equal(pj.add, '/settings/staff/add-person');
  const page = await ctx.post('/settings/staff/add-person', { name: 'Fake Signup', login: 'Fake Signup!', ref: REF }, { cookie });
  assert.equal(page.status, 200);
  assert.match(page.text, /value="fakesignup"/);
  assert.match(page.text, new RegExp(`name="ref" value="${REF}"`));
  assert.ok(!ctx.app.users.get('fakesignup'), 'nothing made yet');
  await ctx.post('/settings/staff/add', new URLSearchParams([['name', 'Fake Signup'], ['username', 'fakesignup'], ['roles', 'front'], ['password', 'pw-123456'], ['ref', REF]]), { cookie });
  assert.equal(ctx.app.users.get('fakesignup').ref, REF);
  const { DEFAULT_USES } = require('../lib/connections');
  assert.deepEqual(DEFAULT_USES.hr, ['ai']);
});
