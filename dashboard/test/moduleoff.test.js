'use strict';
// #74: a link to a suite module that's switched off or not added gets a plain page, not "Not found".
const test = require('node:test');
const assert = require('node:assert/strict');
const { startAll, setupOwner, login, addUser } = require('./helpers');

const nav = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', accept: 'text/html' };

test('switched-off or not-added module: friendly page with Back; unknown id still 404', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);

  // Not added yet.
  let r = await ctx.req('GET', '/m/lab/case/12', { cookie, headers: { ...nav, referer: `${ctx.origin}/m/daysheet/?day=1` } });
  assert.equal(r.status, 404);
  assert.match(r.text, /Lab Tracker isn(&#39;|')t set up yet/);
  assert.match(r.text, /href="\/settings\/modules"/, 'an owner gets the link');
  assert.match(r.text, /href="\/m\/daysheet\/\?day=1">Go back/);

  // Added, then switched off.
  await ctx.post('/settings/modules/add', { id: 'lab' }, { cookie });
  await ctx.post('/settings/modules/lab/switch', { on: '0' }, { cookie });
  r = await ctx.req('GET', '/m/lab/case/12', { cookie, headers: nav });
  assert.match(r.text, /Lab Tracker is switched off/);
  assert.match(r.text, /Go to the home page/, 'no referer: home');

  // Staff: no Settings link; a foreign referer is never used.
  await addUser(ctx, cookie, { username: 'sam', name: 'Sam', password: 'correct horse battery 1', roles: ['front'] });
  const { cookie: staff } = await login(ctx, 'sam', 'correct horse battery 1');
  r = await ctx.req('GET', '/m/lab/case/12', { cookie: staff, headers: { ...nav, referer: 'https://evil.example/x' } });
  assert.match(r.text, /An owner or admin can turn it on/);
  assert.ok(!r.text.includes('href="/settings/modules"'));
  assert.ok(!r.text.includes('evil.example'));

  // Not a page load, or an unknown id: unchanged.
  r = await ctx.req('GET', '/m/lab/api/x', { cookie, headers: { accept: 'application/json' } });
  assert.equal(r.status, 404); assert.doesNotMatch(r.text, /switched off/);
  r = await ctx.req('GET', '/m/nosuch/x', { cookie, headers: nav });
  assert.match(r.text, /There is no module with that name/);
});
