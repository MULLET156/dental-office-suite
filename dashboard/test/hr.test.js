'use strict';
// HR module (#559) and HR_KEY (CONTRACT §8, #556; Ryan OK 2026-12-23). Fake staff, fake keys.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startAll, setupOwner, addUser, login } = require('./helpers');
const { ModuleFiles } = require('../lib/modulefiles');
const { modulesContents, restoreModules } = require('../lib/backup');

test('HR_KEY: made once when hr is on, kept through off/on and secret renewal, carried in the backup', async (t) => {
  const ctx = await startAll({ hello: true, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const envOf = () => { try { return fs.readFileSync(path.join(ctx.modulesDir, 'hr', 'module.env'), 'utf8'); } catch { return ''; } };
  const keyOf = () => (envOf().match(/^HR_KEY=([0-9a-f]{64})$/m) || [])[1];

  const r = await ctx.post('/settings/modules/add', { id: 'hr' }, { cookie });
  assert.ok([302, 303].includes(r.status));
  const mod = ctx.app.config.data.modules.find((m) => m.id === 'hr');
  assert.ok(mod, 'HR added');
  assert.equal(mod.enabled, false, 'HR starts off');
  assert.equal(keyOf(), undefined, 'no key while off');

  await ctx.post('/settings/modules/hr/switch', { on: '1' }, { cookie });
  const k1 = keyOf();
  assert.match(k1 || '', /^[0-9a-f]{64}$/, 'key made when switched on');

  await ctx.post('/settings/modules/hr/switch', { on: '0' }, { cookie });
  assert.equal(keyOf(), k1, 'kept while off');
  await ctx.post('/settings/modules/hr/switch', { on: '1' }, { cookie });
  assert.equal(keyOf(), k1, 'not replaced on again');
  await ctx.post('/settings/modules/hr/secret', {}, { cookie });
  assert.equal(keyOf(), k1, 'not replaced when MODULE_SECRET is renewed');

  // Never on a page.
  for (const p of ['/settings/modules', '/settings/connections', '/settings/modules/hr']) {
    assert.ok(!(await ctx.req('GET', p, { cookie })).text.includes(k1), `${p} never shows it`);
  }
});

test('HR_KEY in the settings backup; restore puts it back and keeps a different key as HR_KEY_REPLACED', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdc-hr-'));
  const files = new ModuleFiles(dir);
  files.ensureHrKey([{ id: 'hr', enabled: true }]);
  const k1 = files.hrKey();
  assert.match(k1, /^[0-9a-f]{64}$/);
  const part = modulesContents(files, null);
  assert.equal(part.hrKey, k1);

  // A new server: no key yet → the backup's is put back.
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'tdc-hr2-'));
  const files2 = new ModuleFiles(dir2);
  restoreModules(part, files2, null);
  assert.equal(files2.hrKey(), k1);

  // A server that made its own key meanwhile: the backup's wins, the other is kept, never thrown away.
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'tdc-hr3-'));
  const files3 = new ModuleFiles(dir3);
  files3.ensureHrKey([{ id: 'hr', enabled: true }]);
  const other = files3.hrKey();
  restoreModules(part, files3, null);
  assert.equal(files3.hrKey(), k1);
  assert.equal(files3.read('hr').get('HR_KEY_REPLACED'), other);
});

test('HR is off for people until given in People; owners open it', async (t) => {
  const ctx = await startAll({ hello: true, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'hr' }, { cookie });
  await ctx.post('/settings/modules/hr/switch', { on: '1' }, { cookie });
  await addUser(ctx, cookie, { username: 'fakeasst', name: 'Fake Asst', roles: ['assistant'] });
  const sc = (await login(ctx, 'fakeasst', 'staff-password-1')).cookie;
  // No HR app runs in tests: 403 = "you don't have this module"; anything else = allowed (it just isn't running).
  const st = async (c) => (await ctx.req('GET', '/m/hr/', { cookie: c })).status;
  assert.equal(await st(sc), 403, 'not given yet');
  assert.notEqual(await st(cookie), 403, 'owner opens it');
  const page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /name="apps" value="hr">/, 'unticked for people until given');
  await ctx.post('/settings/staff/fakeasst', new URLSearchParams([['name', 'Fake Asst'], ['roles', 'assistant'], ['appsShown', '1'], ['apps', 'hr'], ['apps', 'hello']]), { cookie });
  assert.deepEqual(ctx.app.users.get('fakeasst').modules, ['hello', 'hr'], 'saved');
  assert.notEqual(await st(sc), 403, 'given');
});
