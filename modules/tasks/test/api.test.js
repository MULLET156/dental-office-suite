'use strict';
// The page's data calls: who may do what, who is stamped on the log, and importing a Hostinger backup.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startModule, STAFF, sampleBackup, cleanup } = require('./helpers');
const { initialsOf } = require('../lib/app');

test.after(cleanup);

/** What the page's Import button does with a Full backup (public/tasks.js applyImport). */
async function importBackup(m, b) {
  const set = (col) => (x) => { const { id, ...data } = x; return { op: 'set', col, id, data }; };
  await m.api('batch', { writes: b.tasks.map(set('tasks')) });
  await m.api('batch', { writes: [{ op: 'set', col: 'settings', id: 'clinic', data: { days: b.settings.clinic } }, { op: 'set', col: 'settings', id: 'rules', data: b.settings.rules }, { op: 'set', col: 'settings', id: 'resets', data: b.settings.resets }] });
  const have = new Set((await m.api('query', { col: 'log', orderBy: ['at', 'desc'], limit: 1000 })).json.docs.map((d) => d.id));
  const w = b.log.filter((e) => !have.has(e.id)).map(set('log'));
  if (w.length) await m.api('batch', { writes: w });
  return w.length;
}

test('initials come from the Dashboard name', () => {
  assert.equal(initialsOf({ name: 'Jane Smith', user: 'js' }), 'JS');
  assert.equal(initialsOf({ name: 'José María Pérez', user: 'jp' }), 'JP');
  assert.equal(initialsOf({ name: 'Cher', user: 'c' }), 'CH');
  assert.equal(initialsOf({ name: '', user: 'front2' }), 'FR');
  // Letters after the name aren't initials.
  assert.equal(initialsOf({ name: 'Ryan Millet DDS', user: 'r' }), 'RM');
  assert.equal(initialsOf({ name: 'Megan Smith, RDH', user: 'm' }), 'MS');
  assert.equal(initialsOf({ name: 'Pat Lee Jr.', user: 'p' }), 'PL');
  assert.equal(initialsOf({ name: 'Dr. Ann Fox DMD', user: 'a' }), 'AF');
});

test('me: who is asking, and whether they can edit', async () => {
  const m = await startModule();
  const o = (await m.api('me')).json;
  assert.equal(o.initials, 'OO');
  assert.equal(o.canEdit, true);
  assert.deepEqual(o.office.days, [1, 2, 3, 4]);
  const s = (await m.api('me', {}, STAFF)).json;
  assert.equal(s.canEdit, false);
  await m.close();
});

test('importing a backup brings everything in, and importing it again adds nothing', async () => {
  const m = await startModule({ now: new Date('2026-12-10T18:00:00Z') });
  const b = sampleBackup();
  assert.equal(await importBackup(m, b), b.log.length);
  assert.equal(m.store.count('tasks'), b.tasks.length);
  assert.equal(m.store.count('log'), b.log.length);
  const t = m.store.get('tasks', 't-water');
  assert.deepEqual(t.subs, b.tasks[0].subs);
  assert.equal(t.lastDone.logId, 'l3');
  assert.deepEqual(m.store.get('settings', 'rules'), { Weekly: { soon: 3 } });
  // Staff log one more on the old app; the final backup brings only that one.
  const b2 = sampleBackup();
  b2.log.push({ id: 'l5', date: '2026-12-10', initials: 'AB', note: '', at: '2026-12-10T17:30:00.000Z', by: null, taskId: 't-eyewash', scope: null });
  assert.equal(await importBackup(m, b2), 1);
  assert.equal(m.store.count('log'), b.log.length + 1);
  await m.close();
});

test('the log query matches the page: newest first, filter on "at", limit', async () => {
  const m = await startModule();
  await importBackup(m, sampleBackup());
  const all = (await m.api('query', { col: 'log', orderBy: ['at', 'desc'], limit: 1000 })).json.docs.map((d) => d.id);
  assert.deepEqual(all, ['l3', 'l1', 'l2', 'l4']);
  const older = (await m.api('query', { col: 'log', where: [['at', '<', '2026-12-01T00:00:00.000Z']], orderBy: ['at', 'desc'], limit: 1 })).json.docs.map((d) => d.id);
  assert.deepEqual(older, ['l2']);
  const bad = await m.api('query', { col: 'log', where: [['date', '<', 'x']] });
  assert.equal(bad.status, 400);
  await m.close();
});

test('staff can log, tick subtasks and remove their own entries, nothing else', async () => {
  const m = await startModule();
  await importBackup(m, sampleBackup());
  // Log: stamped with the Dashboard user, whatever the page sends.
  const add = await m.api('add', { col: 'log', data: { date: '2026-12-10', initials: 'ZZ', note: '', at: '2026-12-10T18:00:00.000Z', taskId: 't-water', scope: null } }, STAFF);
  assert.equal(add.status, 200);
  const e = m.store.get('log', add.json.id);
  assert.equal(e.initials, 'AA');
  assert.equal(e.by, 'asst1');
  // lastDone and subtask ticks
  assert.equal((await m.api('update', { col: 'tasks', id: 't-water', data: { lastDone: { date: '2026-12-10', initials: 'AA', note: '', logId: add.json.id, at: e.at } } }, STAFF)).status, 200);
  assert.equal((await m.api('update', { col: 'tasks', id: 't-water', data: { ck_s1: { by: 'ZZ', base: 'x', day: '2026-12-10' } } }, STAFF)).status, 200);
  assert.equal(m.store.get('tasks', 't-water').ck_s1.by, 'AA');
  // Not allowed
  const no = [
    ['update', { col: 'tasks', id: 't-water', data: { name: 'Renamed' } }],
    ['update', { col: 'tasks', id: 't-water', data: { lastDone: null, name: 'x' } }],
    ['set', { col: 'settings', id: 'rules', data: {} }],
    ['add', { col: 'tasks', data: { name: 'New', freq: 'Daily', list: 'daily' } }],
    ['delete', { col: 'tasks', id: 't-water' }],
    ['delete', { col: 'log', id: 'l1' }],
    ['batch', { writes: [{ op: 'delete', col: 'log', id: 'l2' }] }],
  ];
  for (const [op, p] of no) {
    const r = await m.api(op, p, STAFF);
    assert.equal(r.status, 400, `${op} ${JSON.stringify(p)}`);
    assert.match(r.json.message, /owners and admins/);
  }
  assert.equal(m.store.get('tasks', 't-water').name, 'Flush dental unit waterlines');
  assert.ok(m.store.get('log', 'l1'));
  // Their own entry: yes (Undo).
  assert.equal((await m.api('delete', { col: 'log', id: add.json.id }, STAFF)).status, 200);
  await m.close();
});

test('owners and admins can edit', async () => {
  const m = await startModule();
  await importBackup(m, sampleBackup());
  for (const roles of ['owner', 'admin,front']) {
    const r = await m.api('update', { col: 'tasks', id: 't-water', data: { name: `By ${roles}` } }, { roles, user: 'boss' });
    assert.equal(r.status, 200);
  }
  const a = await m.api('add', { col: 'tasks', data: { name: 'New', freq: 'Daily', list: 'daily', order: 9 } });
  assert.equal(a.status, 200);
  assert.equal((await m.api('delete', { col: 'log', id: 'l1' })).status, 200);
  await m.close();
});

test('bad input is refused, and nothing half-written', async () => {
  const m = await startModule();
  for (const p of [{ col: 'nope', id: 'a', data: {} }, { col: 'tasks', id: '../x', data: {} }, { col: 'tasks', id: 'a', data: [1] }]) {
    assert.equal((await m.api('set', p)).status, 400);
  }
  const r = await m.api('batch', { writes: [{ op: 'set', col: 'tasks', id: 'ok1', data: { name: 'x' } }, { op: 'set', col: 'tasks', id: 'bad id', data: {} }] });
  assert.equal(r.status, 400);
  assert.equal(m.store.get('tasks', 'ok1'), null);
  assert.equal((await m.api('nope')).status, 400);
  assert.equal((await m.call('POST', '/api', { body: 'not json' })).status, 400);
  await m.close();
});

test('the data survives a restart, with a .bak copy', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { createStore } = require('../lib/store');
  const m = await startModule();
  await importBackup(m, sampleBackup());
  await m.close();
  const again = createStore({ dir: m.dir });
  assert.equal(again.count('tasks'), 8);
  assert.ok(fs.existsSync(path.join(m.dir, 'tasks.json.bak')));
});

test('tiles: overdue and due this week follow the schedule rules', async () => {
  // Thursday Dec 10, 2026, clinic Mon–Thu.
  const m = await startModule({ now: new Date('2026-12-10T18:00:00Z') });
  await importBackup(m, sampleBackup());
  const over = (await m.call('GET', '/tiles/overdue', STAFF)).json;
  const week = (await m.call('GET', '/tiles/due-week', STAFF)).json;
  const names = (t) => t.items.map((i) => i.text.split(' · ')[0]);
  // Waterlines last done Wed Dec 9: due Thu Dec 10 (today), not overdue. Spore test (Mondays) last done Mon Dec 1:
  // was due Mon Dec 7. Fire extinguishers: due by Mar 15, last done Mar 2025: overdue. Shock treat was done in
  // November, so December's is due by the end of the month: neither tile.
  assert.ok(names(over).includes('Spore test the autoclave'), JSON.stringify(over));
  assert.ok(names(over).includes('Inspect fire extinguishers'));
  assert.ok(!names(over).includes('Shock treat waterlines'));
  assert.ok(!names(week).includes('Shock treat waterlines'));
  assert.ok(!names(over).includes('Flush dental unit waterlines'));
  assert.equal(over.status, 'alert');
  assert.equal(over.value, String(over.items.length));
  assert.ok(names(week).includes('Flush dental unit waterlines'), JSON.stringify(week));
  assert.ok(!names(week).includes('Old task that is off'));
  assert.ok(!names(week).includes('Vacuum the vents'), 'Downtime has no due date');
  await m.close();
});
