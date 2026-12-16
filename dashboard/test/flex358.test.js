'use strict';
// Flex in Settings → Connections (CONTRACT §8 FLEX_URL, #335/#358; Ryan 2026-12-16 "I want it in connections").
// Fake addresses and a fake fetch only: nothing reaches a real Flex.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, addUser, login } = require('./helpers');
const { parse } = require('../lib/modulefiles');
const { cleanFlexUrl } = require('../lib/config');
const { cleanManifest } = require('../lib/modules');

const URL1 = 'https://fakepractice.myflex.app:45622';

test('cleanFlexUrl keeps only a myflex.app address', () => {
  assert.equal(cleanFlexUrl(' https://FakePractice.myflex.app:45622/ '), URL1);
  assert.equal(cleanFlexUrl('https://fakepractice.myflex.app'), 'https://fakepractice.myflex.app');
  for (const bad of ['http://fakepractice.myflex.app', 'https://evil.example.com', 'https://a.myflex.app.evil.com', 'https://fakepractice.myflex.app/#/pats', 'javascript:alert(1)', '']) assert.equal(cleanFlexUrl(bad), null, bad);
});

test('Flex address: saved in Connections, sent to modules that use flex, in Go to, tested, never in a message', async (t) => {
  const seen = [];
  const flexFetch = async (u) => { seen.push(u); if (seen.length === 1) return { status: 200 }; const e = new Error('x'); e.cause = { code: 'ECONNREFUSED' }; throw e; };
  const ctx = await startAll({ hello: false, shared: true, appOptions: { flexFetch } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const envOf = (id) => { try { return parse(fs.readFileSync(path.join(ctx.modulesDir, id, 'module.env'), 'utf8')); } catch { return new Map(); } };
  for (const id of ['insurance', 'numbers', 'daysheet']) await ctx.post('/settings/modules/add', { id }, { cookie });

  let page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /id="flex"/);
  assert.match(page, /name="flexUrl"/);
  assert.doesNotMatch(page, /flex-test/, 'no Test before an address');

  const bad = await ctx.post('/settings/connections/flex', { flexUrl: 'https://evil.example.com' }, { cookie });
  assert.ok(!/evil/.test(decodeURIComponent(bad.headers.location || '')), 'the value is never in the message');
  assert.equal(envOf('insurance').get('FLEX_URL'), undefined);

  const ok = await ctx.post('/settings/connections/flex', { flexUrl: URL1 + '/' }, { cookie });
  assert.ok(!/myflex/.test(decodeURIComponent(ok.headers.location || '')));
  assert.equal(envOf('insurance').get('FLEX_URL'), URL1);
  assert.equal(envOf('daysheet').get('FLEX_URL'), URL1);
  assert.equal(envOf('numbers').get('FLEX_URL'), undefined, 'Numbers lists no patients');

  const nav = (await ctx.req('GET', '/api/nav', { cookie })).json;
  assert.ok(nav.links.some((l) => l.id === 'flex' && l.url === URL1), 'Flex in Go to');

  await ctx.post('/settings/connections/flex-test', {}, { cookie });
  assert.deepEqual(seen, [URL1 + '/']);
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /Reachable/);
  await ctx.post('/settings/connections/flex-test', {}, { cookie });
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /Not reachable/);
  assert.match(page, /refused the connection/);

  // Staff can't change it.
  await addUser(ctx, cookie, { username: 'fakestaff', roles: ['staff'] });
  const sc = await login(ctx, 'fakestaff', 'staff-password-1');
  await ctx.post('/settings/connections/flex', { flexUrl: '' }, { cookie: sc });
  assert.equal(envOf('insurance').get('FLEX_URL'), URL1);

  // Emptying it removes the line and the Go to link.
  await ctx.post('/settings/connections/flex', { flexUrl: '' }, { cookie });
  assert.equal(envOf('insurance').get('FLEX_URL'), undefined);
  assert.ok(!(await ctx.req('GET', '/api/nav', { cookie })).json.links.some((l) => l.id === 'flex'));
});

test('Settings back button: shell.js turns ‹ Settings into ‹ Back that goes back to the Settings page you came from', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  assert.match(js, /function backButtons\(\)/);
  assert.match(js, /history\.back\(\)/);
  assert.match(js, /ref\.origin !== location\.origin/, 'never goes back to another site');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  assert.match(css, /\.tdc-pagehead \.tdc-back \{ display: inline-flex/);
});

test('a manifest may list "flex" in uses (CONTRACT §4)', () => {
  const m = cleanManifest('insurance', { contract: 1, id: 'insurance', name: 'Insurance', version: '1.0.0', uses: ['ai', 'flex', 'nope'] });
  assert.deepEqual(m.uses, ['ai', 'flex']);
});
