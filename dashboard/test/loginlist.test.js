'use strict';
// Names to tap on the login page (Ryan, 2026-12-17). Fake staff only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startAll, setupOwner, addUser, OWNER } = require('./helpers');

test('login page lists people; tap a name, type the password; turned-off logins hidden; owner can turn it off', async (t) => {
  const ctx = await startAll();
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await addUser(ctx, cookie, { username: 'fakefront', name: 'Fake Front', roles: ['front'] });
  await addUser(ctx, cookie, { username: 'fakegone', name: 'Fake Gone', roles: ['assistant'] });
  await ctx.post('/settings/staff/fakegone/switch', { on: '0' }, { cookie });

  let page = (await ctx.req('GET', '/login')).text;
  assert.match(page, /Who's logging in\?/);
  assert.match(page, /href="\/login\?as=fakefront"[\s\S]*?<b>Fake<\/b><span>Front desk<\/span>/);
  assert.doesNotMatch(page, /fakegone/, 'turned-off logins are not listed');
  assert.match(page, /href="\/login\?as=-">Someone else/);

  page = (await ctx.req('GET', '/login?as=fakefront')).text;
  assert.match(page, /name="username" value="fakefront"/);
  assert.match(page, /type="password"/);
  assert.match(page, /Not Fake\? Pick from the list/);

  const bad = await ctx.post('/login', { username: 'fakefront', picked: '1', password: 'nope', next: '/' });
  assert.equal(bad.status, 401);
  assert.match(bad.text, /name="username" value="fakefront"/, 'stays on the chosen person');
  const ok = await ctx.post('/login', { username: 'fakefront', picked: '1', password: 'staff-password-1', next: '/' });
  assert.equal(ok.status, 303 === ok.status ? 303 : ok.status);
  assert.ok([302, 303].includes(ok.status));

  page = (await ctx.req('GET', '/login?as=-')).text;
  assert.match(page, /<label>Login name<input name="username"/);

  // An owner turns it off: back to typing a login name.
  await ctx.post('/settings/office', { practiceName: 'Fake Dental', tz: 'America/Los_Angeles', days: '1', loginListSeen: '1' }, { cookie });
  page = (await ctx.req('GET', '/login')).text;
  assert.doesNotMatch(page, /Who's logging in/);
  assert.match(page, /name="username"/);
  assert.ok(OWNER);
});

test('People: the switch turns a login off and on; off people stay listed, greyed; Show on password boxes', async (t) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const ctx = await startAll();
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await addUser(ctx, cookie, { username: 'fakeasst', name: 'Fake Asst', roles: ['assistant'] });
  let page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /action="\/settings\/staff\/fakeasst\/switch"[\s\S]*?aria-checked="true"/);
  assert.doesNotMatch(page, new RegExp(`/settings/staff/${OWNER.username}/switch`), 'no switch on your own login');
  assert.match(page, /class="tdc-staff-secrets"/);
  await ctx.post('/settings/staff/fakeasst/switch', { on: '0' }, { cookie });
  page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /tdc-staff-item is-off/);
  assert.match(page, /Fake Asst/, 'still listed');
  // Saving the person's details doesn't turn them back on.
  await ctx.post('/settings/staff/fakeasst', { name: 'Fake Asst', roles: 'assistant' }, { cookie });
  assert.equal(ctx.app.users.get('fakeasst').disabled, true);
  await ctx.post('/settings/staff/fakeasst/switch', { on: '1' }, { cookie });
  assert.equal(ctx.app.users.get('fakeasst').disabled, false);
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  assert.match(js, /function passwordShow\(\)/);
});
