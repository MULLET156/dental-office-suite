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
  await ctx.post('/settings/staff/fakegone', { name: 'Fake Gone', roles: 'assistant', disabled: '1' }, { cookie });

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
