'use strict';
// After Ryan's first live install (Dashboard #52, TDC-Office-Plan PLAN Decisions 2026-12-01).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, addUser, login, OWNER } = require('./helpers');
const { testClaude } = require('../lib/claudetest');

const FAKE_AI = 'sk-ant-fake-test-key-000000000000000000000000';
const FAKE_DEV = 'FakeDevKey12345';
const FAKE_CUST = 'FakeCustKey67890';

// A pretend Anthropic API: `mode` decides what it answers.
function fakeAnthropic(mode) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: init.body });
    const json = (status, body) => ({ status, json: async () => body });
    if (mode === 'down') { const e = new TypeError('fetch failed'); e.cause = { code: 'ENOTFOUND' }; throw e; }
    if (String(url).includes('/models')) {
      if (mode === 'bad-key') return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
      return json(200, { data: [{ id: 'claude-opus-test' }, { id: 'claude-haiku-test' }] });
    }
    if (mode === 'no-credit') return json(400, { type: 'error', error: { type: 'invalid_request_error', message: `Your credit balance is too low to access the Anthropic API. (${FAKE_AI})` } });
    return json(200, { content: [{ type: 'text', text: 'OK' }] });
  };
  return { fetchImpl, calls };
}

test('testClaude: the cheapest model, one token, Anthropic\'s own reason, never the key', async () => {
  const ok = fakeAnthropic('ok');
  assert.deepEqual(await testClaude(FAKE_AI, { fetchImpl: ok.fetchImpl }), { ok: true, status: 200, model: 'claude-haiku-test' });
  const sent = JSON.parse(ok.calls[1].body);
  assert.equal(sent.max_tokens, 1);
  assert.equal(sent.model, 'claude-haiku-test');
  assert.equal(sent.messages[0].content, 'Reply with OK.', 'no patient data');
  const poor = await testClaude(FAKE_AI, { fetchImpl: fakeAnthropic('no-credit').fetchImpl });
  assert.equal(poor.ok, false);
  assert.match(poor.reason, /credit balance is too low/);
  assert.ok(!poor.reason.includes(FAKE_AI), 'the key is never in the reason');
  assert.match((await testClaude(FAKE_AI, { fetchImpl: fakeAnthropic('bad-key').fetchImpl })).reason, /invalid x-api-key/);
  assert.match((await testClaude(FAKE_AI, { fetchImpl: fakeAnthropic('down').fetchImpl })).reason, /Couldn't reach Anthropic \(ENOTFOUND\)/);
});

test('Test Claude on Connections: result and reason kept and shown, Things need you, never the key', async (t) => {
  const anthropic = fakeAnthropic('no-credit');
  const ctx = await startAll({ hello: false, shared: true, appOptions: { claudeFetch: anthropic.fetchImpl } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'planner' }, { cookie });
  await ctx.post('/settings/connections/anthropic', { anthropicKey: FAKE_AI, password: OWNER.password, do: 'save' }, { cookie });
  assert.match((await ctx.req('GET', '/settings', { cookie })).text, /data-tile="ai"[\s\S]*?Claude · not tested/);
  // An admin can test; front desk can't.
  await addUser(ctx, cookie, { username: 'adm', roles: ['admin'] });
  const adm = (await login(ctx, 'adm', 'staff-password-1')).cookie;
  await ctx.post('/settings/connections/test-claude', {}, { cookie: adm });
  const page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /<span class="tdc-sbadge" data-status="alert">Last test failed<\/span>/);
  assert.match(page, /credit balance is too low/);
  assert.match(page, /Check the account(&#39;|')s billing/);
  assert.ok(!page.includes(FAKE_AI));
  const home = (await ctx.req('GET', '/settings', { cookie })).text;
  assert.match(home, /data-status="alert"[\s\S]*?things? needs? you[\s\S]*?Claude(&#39;|')s last test failed/);
  // Kept: when, worked or not, the reason. Never the key.
  const cfg = fs.readFileSync(path.join(ctx.dataDir, 'config.json'), 'utf8');
  assert.ok(!cfg.includes(FAKE_AI));
  assert.equal(JSON.parse(cfg).connTests.claude.ok, false);
});

test('one password for Replace or Remove the Claude key (#52)', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'planner' }, { cookie });
  await ctx.post('/settings/connections/anthropic', { anthropicKey: FAKE_AI, password: OWNER.password, do: 'save' }, { cookie });
  await ctx.post('/settings/connections/baa-claude', { baa: 'yes', password: OWNER.password }, { cookie });
  const page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  // DESIGN.md §5: each change is one .tdc-dialog asking the password once.
  for (const [dlg, act] of [['dlg-key-claude', 'save'], ['dlg-rm-claude', 'remove']]) {
    const at = page.indexOf(`id="${dlg}"`);
    assert.ok(at > 0, dlg);
    const box = page.slice(at, page.indexOf('</form>', at));
    assert.ok(page.includes(`class="tdc-dialog tdc-askpw" id="${dlg}" popover`), 'a popover dialog');
    assert.equal((box.match(/name="password"/g) || []).length, 1, 'one password field');
    assert.match(box, new RegExp(`name="do" value="${act}"`));
  }
  assert.match(page, /popovertarget="dlg-key-claude">Replace key</);
  assert.match(page, /role="switch" aria-checked="true"[^>]*data-opens="dlg-rm-claude"/, 'switching off asks to remove the key');
  // Wrong password: nothing removed.
  await ctx.post('/settings/connections/anthropic', { password: 'wrong-one', do: 'remove' }, { cookie });
  assert.match(fs.readFileSync(path.join(ctx.modulesDir, 'planner', 'module.env'), 'utf8'), /ANTHROPIC_API_KEY/);
  await ctx.post('/settings/connections/anthropic', { password: OWNER.password, do: 'remove' }, { cookie });
  assert.ok(!/ANTHROPIC_API_KEY/.test(fs.readFileSync(path.join(ctx.modulesDir, 'planner', 'module.env'), 'utf8')));
});

test('recheck (CONTRACT §8): every module that\'s on gets the file after any Open Dental change; ✓ once it\'s gone', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  for (const id of ['daysheet', 'finder', 'planner']) await ctx.post('/settings/modules/add', { id }, { cookie });
  await ctx.post('/settings/modules/planner/switch', { on: '0' }, { cookie });
  const rc = (id) => path.join(ctx.modulesDir, id, 'recheck');
  // Demo switch.
  await ctx.post('/settings/connections/use-demo', { password: OWNER.password }, { cookie });
  assert.ok(fs.existsSync(rc('daysheet')) && fs.existsSync(rc('finder')));
  assert.ok(!fs.existsSync(rc('planner')), 'a module that\'s off isn\'t asked');
  assert.equal(fs.readFileSync(rc('daysheet'), 'utf8'), '', 'empty');
  let page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /Switching…[\s\S]*Dental Daysheet …[\s\S]*Treatment Finder …/);
  // The module deletes its file once it has re-checked.
  fs.rmSync(rc('daysheet'));
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /Dental Daysheet ✓ · Treatment Finder …/);
  fs.rmSync(rc('finder'));
  assert.match((await ctx.req('GET', '/settings/connections', { cookie })).text, /Every module has switched\./);
  // Address, and keys: asked again each time.
  await ctx.post('/settings/connections/od-address', { odAddress: 'http://192.168.1.201:30223/api/v1', password: OWNER.password }, { cookie });
  assert.ok(fs.existsSync(rc('daysheet')));
  fs.rmSync(rc('daysheet')); fs.rmSync(rc('finder'));
  await ctx.post('/settings/connections/opendental', { developerKey: FAKE_DEV, customerKey: FAKE_CUST, password: OWNER.password }, { cookie });
  assert.ok(fs.existsSync(rc('daysheet')) && fs.existsSync(rc('finder')));
  // After 10 minutes the progress line goes away.
  ctx.clock.t += 11 * 60000;
  const later = (await login(ctx, OWNER.username, OWNER.password)).cookie;
  assert.ok(!/data-recheck/.test((await ctx.req('GET', '/settings/connections', { cookie: later })).text));
});

test('Settings home: tiles in groups with a badge each, Modules with the practice, Things need you, no pill row', async (t) => {
  const ctx = await startAll({ hello: false, shared: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const home = (await ctx.req('GET', '/settings', { cookie })).text;
  for (const g of ['Practice', 'Connections', 'System']) assert.match(home, new RegExp(`<h3 class="tdc-gh" data-nofold[^>]*><span>${g}</span></h3>`));
  // Ryan, 2026-12-14: no group with only the Modules tile; it sits with Office and People.
  assert.ok(!home.includes('id="sg-modules"'));
  const practice = home.slice(home.indexOf('id="sg-practice"'), home.indexOf('id="sg-connections"'));
  for (const id of ['office', 'people', 'modules']) assert.match(practice, new RegExp(`data-tile="${id}"`), id);
  for (const id of ['office', 'people', 'opendental', 'ai', 'scrapers', 'links', 'modules', 'status', 'backup', 'history', 'wizard']) {
    // Ryan, 2026-12-14: Updates is part of the Modules and updates tile.
    assert.match(home, new RegExp(`class="tdc-settile"[^>]*data-tile="${id}">[\\s\\S]*?<span class="tdc-sbadge" data-status="(ok|info|new|warn|alert)">`), id);
  }
  assert.ok(!/tdc-settings-tabs/.test(home), 'no pill row');
  assert.ok(!home.includes('data-tile="updates"'), 'no separate Updates tile');
  assert.match(home, /data-tile="modules"><span class="tdc-settile-head"><span data-icon="grid"><\/span>Modules and updates/);
  assert.match(home, /data-tile="links">[\s\S]*?<span class="tdc-sbadge" data-status="new">Not set<\/span>/, 'Other apps: Not set, not "0 of 0"');
  assert.match(home, /data-tile="backup">[\s\S]*?<span class="tdc-sbadge" data-status="(warn|new)">None yet<\/span>/);
  assert.match(home, /data-tile="status">[\s\S]*?tdc-sbadge/);
  assert.match(home, /class="tdc-needs" data-status="warn" role="status">[\s\S]*?No settings backup yet/);
  // Sub-pages: "‹ Settings" back to the tiles, no pills.
  const sub = (await ctx.req('GET', '/settings/office', { cookie })).text;
  assert.match(sub, /<a class="tdc-back" href="\/settings">‹ Settings<\/a>/);
  assert.ok(!/tdc-settings-tabs/.test(sub));
  // Shorter Settings (Ryan, 2026-12-13): People and Modules are one tile each, their parts tabs.
  for (const id of ['staff', 'providers', 'sessions', 'tiles']) assert.ok(!new RegExp(`data-tile="${id}"`).test(home), id);
  const people = (await ctx.req('GET', '/settings/providers', { cookie })).text;
  assert.match(people, /<span class="tdc-settings-here">People<\/span>/);
  assert.match(people, /<nav class="tdc-tabs" aria-label="People"><a href="\/settings\/staff">Staff<\/a><a href="\/settings\/providers" aria-current="page">Providers<\/a><a href="\/settings\/sessions">Login times<\/a><\/nav>/);
  const tiles = (await ctx.req('GET', '/settings/tiles', { cookie })).text;
  assert.match(tiles, /<nav class="tdc-tabs" aria-label="Modules and updates">[\s\S]*?href="\/settings\/tiles" aria-current="page">Home tiles</);
  // The wizard tile goes once setup is done; a quiet link stays at the bottom.
  ctx.app.config.data.wizard = { ...(ctx.app.config.data.wizard || {}), done: true };
  const done = (await ctx.req('GET', '/settings', { cookie })).text;
  assert.ok(!/data-tile="wizard"/.test(done));
  assert.match(done, /<a href="\/settings\/wizard">Run the setup wizard again<\/a>/);
  // The shell draws the new page icons.
  const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  for (const name of ['database', 'spark', 'refresh']) assert.match(shell, new RegExp(`\\n    ${name}: '`));
});

test('#51: the wizard links the universal install guide for trusting the certificate', async (t) => {
  const ca = path.join(require('node:os').tmpdir(), `tdc-ca-${process.pid}.pem`);
  fs.writeFileSync(ca, '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n');
  t.after(() => fs.rmSync(ca, { force: true }));
  const ctx = await startAll({ hello: false, appOptions: { officeCaFile: ca } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const page = (await ctx.req('GET', '/settings/wizard/https', { cookie, headers: { host: 'nas.local:3443' } })).text;
  assert.match(page, /href="https:\/\/github\.com\/MULLET156\/dental-office-suite\/blob\/main\/installer\/INSTALL\.md#trust-the-office-certificate-on-each-device" target="_blank" rel="noopener">the install guide<\/a>/);
  assert.ok(!/docs\/truenas\.md/.test(page));
});
