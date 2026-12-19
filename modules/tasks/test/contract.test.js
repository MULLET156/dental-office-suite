'use strict';
// CONTRACT.md version 1: health, signatures, manifest, tiles, pages with the shared look.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startModule, STAFF, sampleBackup, cleanup } = require('./helpers');

let m;
test.before(async () => { m = await startModule({ now: new Date('2026-12-10T18:00:00Z') }); });
test.after(async () => { await m.close(); cleanup(); });

test('/health needs no signature', async () => {
  const r = await m.call('GET', '/health', { sign: false });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.contract, 1);
});

test('everything else needs the Dashboard signature', async () => {
  for (const url of ['/', '/manifest.json', '/tiles/overdue', '/settings']) {
    const r = await m.call('GET', url, { sign: false });
    assert.equal(r.status, 401, url);
  }
  const r = await m.call('POST', '/api', { sign: false, body: { op: 'me' } });
  assert.equal(r.status, 401);
});

test('manifest: id tasks, no Open Dental, a settings door for owners and admins', async () => {
  const r = await m.call('GET', '/manifest.json', { user: 'dashboard', roles: 'system', name: 'Dashboard' });
  assert.equal(r.status, 200);
  const man = r.json;
  assert.equal(man.contract, 1);
  assert.equal(man.id, 'tasks');
  assert.equal(man.icon, 'checklist');
  assert.equal(man.opendental, 'none');
  assert.deepEqual(man.settings.roles, ['owner', 'admin']);
  assert.ok(man.settings.description.length <= 80);
  assert.deepEqual(man.tiles.map((t) => t.id), ['overdue', 'due-week']);
});

test('the page uses the shared look, with no inline scripts', async () => {
  const r = await m.call('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.text, /<link rel="stylesheet" href="\/shared\/tdc\.css">/);
  assert.match(r.text, /<script src="\/shared\/shell\.js" defer><\/script>/);
  assert.match(r.text, /<body data-module="tasks"/);
  assert.match(r.text, /<nav class="tdc-actions"/);
  // One h1 per page (#327), hidden: the header already shows the name.
  assert.equal((r.text.match(/<h1\b/g) || []).length, 1);
  assert.match(r.text, /<h1 class="tdc-visually-hidden">Office Tasks<\/h1>/);
  assert.doesNotMatch(r.text, /<script>|<script(?![^>]*\bsrc=)[^>]*>|\son[a-z]+=/i);
  assert.match(r.text, /New task/, 'owners see New task');
  const s = await m.call('GET', '/', STAFF);
  assert.doesNotMatch(s.text, /New task/, 'staff don’t');
});

test('the settings page is for owners and admins only, and has no Settings button of its own', async () => {
  const ok = await m.call('GET', '/settings', { roles: 'admin', user: 'adm' });
  assert.equal(ok.status, 200);
  // DESIGN.md "Module settings pages": the same header as every Settings page.
  assert.match(ok.text, /<a class="tdc-back" href="\/settings">‹ Settings<\/a>/);
  assert.match(ok.text, /<span class="tdc-settings-here" id="phTitle">Office Tasks<\/span>/);
  const no = await m.call('GET', '/settings', STAFF);
  assert.equal(no.status, 403);
});

test('static files', async () => {
  for (const f of ['tasks.js', 'sched.js', 'tasks.css']) {
    const r = await m.call('GET', `/static/${f}`);
    assert.equal(r.status, 200, f);
  }
  assert.equal((await m.call('GET', '/static/../server.js')).status, 404);
});

test('tiles: short value and label, at most 8 items, module-relative links, no HTML', async () => {
  const b = sampleBackup();
  await m.api('batch', { writes: b.tasks.map(({ id, ...data }) => ({ op: 'set', col: 'tasks', id, data })) });
  await m.api('batch', { writes: b.log.map(({ id, ...data }) => ({ op: 'set', col: 'log', id, data })) });
  for (const id of ['overdue', 'due-week']) {
    const t0 = Date.now();
    const r = await m.call('GET', `/tiles/${id}`, STAFF);
    assert.ok(Date.now() - t0 < 3000);
    assert.equal(r.status, 200, id);
    const t = r.json;
    assert.match(t.value, /^\d+$/);
    assert.ok(t.label.length <= 40);
    assert.ok(['ok', 'warn', 'alert'].includes(t.status));
    assert.ok(t.items.length <= 8);
    for (const it of t.items) { assert.match(it.href, /^\/#/); assert.ok(it.text.length <= 60, it.text); assert.doesNotMatch(it.text, /</); }
    assert.match(t.link, /^\/#/);
  }
});
