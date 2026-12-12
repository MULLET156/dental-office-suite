'use strict';
// Voice Charting → Treatment Planner (`voice` → `planner`, Ryan 2026-12-12): what the office
// saved under the old id moves over once, at start.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { renameModules } = require('../lib/rename');

function fakeConfig(data) { return { data, saved: 0, save() { this.saved++; } }; }
function fakeUsers(list) { return { list: () => list, update(u, ch) { Object.assign(list.find((x) => x.username === u), ch); } }; }

test('voice → planner: module entry, order, tile roles, hidden tiles, people\'s homes and the settings folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rename-'));
  fs.mkdirSync(path.join(dir, 'voice'));
  fs.writeFileSync(path.join(dir, 'voice', 'module.env'), 'MODULE_SECRET=x\n');
  const config = fakeConfig({
    modules: [{ id: 'daysheet', name: 'Dental Daysheet' }, { id: 'voice', name: 'Voice Charting', baseUrl: 'http://127.0.0.1:3103', enabled: true }],
    moduleOrder: ['daysheet', 'voice', 'finder'],
    tileRoles: { 'voice/drafts': ['doctor'], 'daysheet/today': ['front'] },
    hiddenTiles: ['voice/unsigned'],
  });
  const users = fakeUsers([{ username: 'a', home: { order: ['voice/drafts', 'daysheet/today'], hidden: ['voice/unsigned'] } }, { username: 'b', home: null }]);
  const logs = [];
  assert.deepEqual(renameModules({ config, users, modulesDir: dir, log: (l) => logs.push(l) }), ['voice→planner']);
  assert.deepEqual(config.data.modules[1], { id: 'planner', name: 'Treatment Planner', baseUrl: 'http://127.0.0.1:3103', enabled: true });
  assert.deepEqual(config.data.moduleOrder, ['daysheet', 'planner', 'finder']);
  assert.deepEqual(config.data.tileRoles, { 'daysheet/today': ['front'], 'planner/drafts': ['doctor'] });
  assert.deepEqual(config.data.hiddenTiles, ['planner/unsigned']);
  assert.deepEqual(users.list()[0].home, { order: ['planner/drafts', 'daysheet/today'], hidden: ['planner/unsigned'] });
  assert.equal(fs.readFileSync(path.join(dir, 'planner', 'module.env'), 'utf8'), 'MODULE_SECRET=x\n', 'secret and gateway key kept');
  assert.ok(!fs.existsSync(path.join(dir, 'voice')));
  assert.ok(!logs.join('').includes('MODULE_SECRET'));
  // Second start: nothing left to do.
  assert.deepEqual(renameModules({ config, users, modulesDir: dir }), []);
});

test('a module the office renamed itself keeps its name; an existing planner folder is left alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rename-'));
  fs.mkdirSync(path.join(dir, 'voice')); fs.mkdirSync(path.join(dir, 'planner'));
  const config = fakeConfig({ modules: [{ id: 'voice', name: 'Charting' }], tileRoles: {}, hiddenTiles: [] });
  renameModules({ config, users: fakeUsers([]), modulesDir: dir });
  assert.equal(config.data.modules[0].name, 'Charting');
  assert.equal(config.data.modules[0].id, 'planner');
  assert.ok(fs.existsSync(path.join(dir, 'voice')), 'never overwrites a planner folder');
});

test('old /m/voice/ bookmarks go to /m/planner/', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const ctx = await startAll({ hello: false });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const r = await ctx.req('GET', '/m/voice/history?x=1', { cookie });
  assert.equal(r.status, 301);
  assert.equal(r.headers.location, '/m/planner/history?x=1');
});
