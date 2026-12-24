'use strict';
// Settings → Modules: the office's module order and fixed Alt shortcuts (DESIGN.md §5, Ryan 2026-12-02).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, addUser, login } = require('./helpers');

const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');

test('standard order, Move up / Move down, history, nav order, reset', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const nav = async () => JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text).order;
  assert.deepEqual(await nav(), ['dashboard', 'daysheet', 'finder', 'insurance', 'planner', 'notes', 'numbers', 'lab', 'supply', 'tasks', 'hr']);
  let page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /Home<\/span><kbd>Alt \+ 1<\/kbd>/);
  assert.match(page, /data-order="lab"[\s\S]*?<kbd>Alt \+ 8<\/kbd>/);
  // Drag ⠿ to reorder (Ryan, 2026-12-15): a grip on each module, no Move up / Move down buttons.
  assert.match(page, /<ol class="tdc-order" data-tdc-sortable data-tdc-sort-form="order-form"/);
  assert.match(page, /<li data-tdc-sort="daysheet" data-order="daysheet"><button class="tdc-grip" type="button" aria-label="Drag to reorder Dental Daysheet/);
  assert.doesNotMatch(page, /Move up|Move down/);

  await ctx.post('/settings/modules/order', { id: 'lab', move: 'up' }, { cookie });
  assert.deepEqual((await nav()).slice(6, 9), ['lab', 'numbers', 'supply']);
  page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /data-order="lab"[\s\S]*?<kbd>Alt \+ 7<\/kbd>/);
  assert.match((await ctx.req('GET', '/settings/history', { cookie })).text, /Module order: Lab Tracker moved up, now Alt \+ 7/);

  // Switching a module on doesn't move anyone's number.
  await ctx.post('/settings/modules/add', { id: 'planner' }, { cookie });
  assert.equal((await nav()).indexOf('lab') + 1, 7);

  await ctx.post('/settings/modules/order', { id: 'daysheet', move: 'up' }, { cookie });
  assert.match((await ctx.req('GET', '/settings/modules', { cookie })).text, /can(&#39;|')t move that way/);
  await ctx.post('/settings/modules/order', { move: 'reset' }, { cookie });
  assert.equal((await nav()).indexOf('lab') + 1, 8);
});

test('staff without Settings can\'t change the order', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const owner = await setupOwner(ctx);
  await addUser(ctx, owner, { username: 'fd', roles: ['front'] });
  const { cookie } = await login(ctx, 'fd', 'staff-password-1');
  await ctx.post('/settings/modules/order', { id: 'lab', move: 'up' }, { cookie });
  const order = JSON.parse((await ctx.req('GET', '/api/nav', { cookie: owner })).text).order;
  assert.equal(order.indexOf('lab') + 1, 8);
});

test('shell: Alt numbers come from the saved order, not from which modules are on; Supply is box', () => {
  assert.match(shell, /var order = nav\.order \|\| ORDER;/);
  assert.match(shell, /m\.alt = r >= 0 && r < 9 \? r \+ 1 : 0;/);
  assert.match(shell, /return x\.alt === Number\(d\[1\]\);/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'lib', 'app.js'), 'utf8'), /LINK_ICONS = \{ supply: 'box', tasks: 'checklist' \}/);
});

test('Smart Notes (notes, 3109) is a known module with the note icon (#398, issue #3)', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'notes' }, { cookie });
  const page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /Smart Notes/);
  assert.match(page, /127\.0\.0\.1:3109/);
  assert.ok(fs.existsSync(path.join(ctx.modulesDir, 'notes', 'module.env')), 'its settings folder is made');
  const nav = JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text).order;
  assert.equal(nav.indexOf('notes'), nav.indexOf('planner') + 1);
});

test('drag to reorder: the whole order at once, only the same modules', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const nav = async () => JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text).order;
  const want = ['lab', 'daysheet', 'finder', 'insurance', 'planner', 'notes', 'numbers', 'supply', 'tasks', 'hr'];
  await ctx.post('/settings/modules/order', { order: want.join(',') }, { cookie });
  assert.deepEqual(await nav(), ['dashboard', ...want]);
  assert.match((await ctx.req('GET', '/settings/history', { cookie })).text, /Module order saved\./);
  // A missing, doubled or unknown module changes nothing.
  for (const bad of [want.slice(1).join(','), [...want, 'lab'].join(','), [...want.slice(1), 'nope'].join(',')]) {
    await ctx.post('/settings/modules/order', { order: bad }, { cookie });
    assert.deepEqual(await nav(), ['dashboard', ...want]);
  }
  assert.match(shell, /function sortable\(list\)/);
  assert.match(shell, /'tdc-sorted'/);
  assert.match(shell, /ArrowUp/);
});
