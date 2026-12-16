'use strict';
// Settings → Updates (CONTRACT §10): update.json / version.json for each part.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, addUser, login } = require('./helpers');

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('Updates page: Dashboard, gateway and modules; owner switches auto-update, updates and rolls back', async (t) => {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live', selfUpdate: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'daysheet' }, { cookie });
  fs.mkdirSync(path.join(ctx.modulesDir, 'gateway'), { recursive: true });
  fs.writeFileSync(path.join(ctx.modulesDir, 'gateway', 'version.json'), JSON.stringify({ running: '0.18.0', previous: '0.17.0', lastCheck: '2026-11-30T11:00:00Z', result: 'updated:0.18.0' }));
  let page = await ctx.req('GET', '/settings/modules', { cookie });
  assert.equal(page.status, 200);
  assert.match(page.text, /Dental Dashboard/);
  assert.match(page.text, /Updated to v0\.18\.0/);
  assert.match(page.text, /Roll back to v0\.17\.0/);
  assert.match(page.text, /Updater not reporting/, 'the daysheet has no version.json yet');

  await ctx.post('/settings/updates/daysheet/auto', { autoUpdate: '0' }, { cookie });
  assert.equal(json(path.join(ctx.modulesDir, 'daysheet', 'update.json')).autoUpdate, false);
  await ctx.post('/settings/updates/gateway/roll-back', {}, { cookie });
  assert.equal(json(path.join(ctx.modulesDir, 'gateway', 'update.json')).request, 'roll-back');
  await ctx.post('/settings/updates/dashboard/update-now', {}, { cookie });
  assert.equal(json(path.join(ctx.selfUpdateDir, 'update.json')).request, 'update-now');
  page = await ctx.req('GET', '/settings/modules', { cookie });
  assert.match(page.text, /Going back/);
  assert.match(page.text, /Updating/);
  const hist = (await ctx.req('GET', '/settings/history', { cookie })).text;
  assert.match(hist, /Automatic updates off for Dental Daysheet/);
  assert.equal((await ctx.post('/settings/updates/nope/update-now', {}, { cookie })).status, 303);
  assert.match((await ctx.req('GET', '/settings/modules', { cookie })).text, /be updated from here/);
});

test('admins see Modules and updates but only an owner can update', async (t) => {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live', selfUpdate: true });
  t.after(() => ctx.close());
  const owner = await setupOwner(ctx);
  await addUser(ctx, owner, { username: 'adm', roles: ['admin'] });
  const { cookie } = await login(ctx, 'adm', 'staff-password-1');
  const page = await ctx.req('GET', '/settings/modules', { cookie });
  assert.equal(page.status, 200);
  assert.match(page.text, /Only an owner can update/);
  assert.doesNotMatch(page.text, /Update now<\/button>/);
  await ctx.post('/settings/updates/dashboard/update-now', {}, { cookie });
  assert.equal(fs.existsSync(path.join(ctx.selfUpdateDir, 'update.json')), false);
});

test('a Dashboard not started by the updater (Hostinger, laptops) explains instead', async (t) => {
  const ctx = await startAll({ hello: false });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  assert.match((await ctx.req('GET', '/settings/modules', { cookie })).text, /updates when its code is deployed/);
});

test('Modules and updates (Ryan, 2026-12-14): one slim row per part with Update now and the on/off switch; /settings/updates lands there', async (t) => {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live', selfUpdate: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'daysheet' }, { cookie });
  const page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /<ul class="tdc-prows"/);
  const dash = page.slice(page.indexOf('data-part="dashboard"'));
  assert.match(dash.slice(0, dash.indexOf('</li>')), /action="\/settings\/updates\/dashboard\/update-now"/);
  const ds = page.slice(page.indexOf('data-part="daysheet"'));
  const main = ds.slice(0, ds.indexOf('<details class="tdc-prow-more">'));
  assert.match(main, /action="\/settings\/modules\/daysheet\/switch"/, 'the switch is on the row');
  assert.match(ds.slice(0, ds.indexOf('</li>')), /<summary aria-label="More about [^"]+">Details<\/summary>[\s\S]*?Gateway key/, 'keys and address behind Details');
  const old = await ctx.req('GET', '/settings/updates', { cookie });
  assert.equal(old.status, 303);
  assert.equal(old.headers.location, '/settings/modules#update-all');
  // The Settings page is called Modules and updates.
  assert.match(page, /Modules and updates/);
});

test('updater results in plain words: started, GitHub busy, skipped (Ryan, 2026-12-15)', async (t) => {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live' });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const say = async (result) => {
    fs.mkdirSync(path.join(ctx.modulesDir, 'gateway'), { recursive: true });
    fs.writeFileSync(path.join(ctx.modulesDir, 'gateway', 'version.json'), JSON.stringify({ running: '0.18.0', lastCheck: '2026-12-15T18:26:26Z', result }));
    return (await ctx.req('GET', '/settings/modules', { cookie })).text;
  };
  let page = await say('started');
  assert.match(page, /<span class="tdc-badge-ok">Running<\/span>/);
  assert.doesNotMatch(page, />started</);
  page = await say('failed:GitHub answered 403 for the latest release');
  assert.match(page, /<span class="tdc-badge-warn">GitHub was busy; checks again tonight<\/span>/);
  page = await say('failed:no network');
  assert.match(page, /<span class="tdc-badge-warn">Update check failed<\/span>/);
  page = await say('skipped:0.19.0 (it failed before)');
  assert.match(page, /<span class="tdc-badge-warn">Skipped v0\.19\.0 \(it failed before\)<\/span>/);
});

test('the speech service is listed right under the gateway, before the modules (Ryan, 2026-12-16)', async (t) => {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live', selfUpdate: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'daysheet' }, { cookie });
  fs.mkdirSync(path.join(ctx.modulesDir, 'speech'), { recursive: true });
  const page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  const at = (id) => page.indexOf(`data-part="${id}"`);
  assert.ok(at('gateway') > 0 && at('speech') > 0 && at('daysheet') > 0);
  assert.ok(at('dashboard') < at('gateway') && at('gateway') < at('speech') && at('speech') < at('daysheet'), 'Dashboard, Gateway, Speech service, then modules');
});
