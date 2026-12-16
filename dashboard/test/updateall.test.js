'use strict';
// Settings → Updates → Update all (Dashboard #55). Fake GitHub, fake runners.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, addUser, login, OWNER } = require('./helpers');
const { Releases, compareVersions } = require('../lib/releases');

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const LATEST = { dashboard: '0.2.0', 'opendental-claude': '0.19.0', daysheet: '0.8.4', finder: '1.0.0', insurance: '0.5.0' };
const fakeGitHub = async (url) => {
  // The suite: one list, tags "<part>-v<version>" (dental-office-suite, 2026-12-12).
  // Page 1 is 100 newer releases of another part, so the parts here are on page 2 (2026-12-15).
  if (/repos\/MULLET156\/dental-office-suite\/releases\?per_page=100&page=1$/.test(url)) {
    return { ok: true, status: 200, json: async () => Array.from({ length: 100 }, (_, i) => ({ tag_name: `notes-v0.0.${i}`, prerelease: false, draft: false })) };
  }
  if (/repos\/MULLET156\/dental-office-suite\/releases\?per_page=100&page=2$/.test(url)) {
    const rels = Object.entries(LATEST).filter(([k]) => k !== 'opendental-claude').map(([k, v]) => ({ tag_name: `${k}-v${v}`, prerelease: false, draft: false }));
    rels.push({ tag_name: 'daysheet-v9.9.9', prerelease: true, draft: false }, { tag_name: 'v5.0.0', prerelease: false, draft: false });
    return { ok: true, status: 200, json: async () => rels };
  }
  const repo = /repos\/MULLET156\/([^/]+)\/releases\/latest$/.exec(url)?.[1];
  if (!LATEST[repo]) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => ({ tag_name: `v${LATEST[repo]}`, prerelease: false, draft: false }) };
};

async function office(t) {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live', selfUpdate: true, appOptions: { releaseFetch: fakeGitHub } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  for (const id of ['daysheet', 'finder', 'insurance']) await ctx.post('/settings/modules/add', { id }, { cookie });
  const put = (id, v) => { fs.mkdirSync(path.join(ctx.modulesDir, id), { recursive: true }); fs.writeFileSync(path.join(ctx.modulesDir, id, 'version.json'), JSON.stringify(v)); };
  put('gateway', { running: '0.18.0', lastCheck: '2026-11-30T11:00:00Z', result: 'current' });
  put('daysheet', { running: '0.8.3', lastCheck: '2026-11-30T11:00:00Z', result: 'current' });
  put('finder', { running: '1.0.0', lastCheck: '2026-11-30T11:00:00Z', result: 'current' });
  put('insurance', { running: '0.4.0', lastCheck: '2026-11-30T11:00:00Z', result: 'pinned:0.4.0' });
  fs.writeFileSync(path.join(ctx.modulesDir, 'insurance', 'update.json'), JSON.stringify({ autoUpdate: true, pin: '0.4.0', request: null }));
  return { ctx, cookie, put };
}

test('Update all: counts what is newer, leaves pinned parts, asks once, Dashboard last, shows progress', async (t) => {
  const { ctx, cookie, put } = await office(t);
  let page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /3 updates available/);
  assert.match(page, /Gateway v0\.18\.0 → v0\.19\.0/);
  assert.match(page, /Dental Daysheet v0\.8\.3 → v0\.8\.4/);
  assert.match(page, /Not included: Insurance \(pinned\)/);
  assert.match(page, /Update 3 parts now\?/);
  assert.match(page, /The Dashboard goes last/);
  assert.match(page, /v0\.8\.4 available/);
  assert.ok(!/Treatment Finder v1\.0\.0 →/.test(page), 'an up-to-date part is left out');

  await ctx.post('/settings/updates/all', {}, { cookie });
  const req = (id) => json(path.join(id === 'dashboard' ? ctx.selfUpdateDir : path.join(ctx.modulesDir, id), 'update.json')).request;
  assert.equal(req('gateway'), 'update-now');
  assert.equal(req('daysheet'), 'update-now');
  assert.equal(json(path.join(ctx.modulesDir, 'insurance', 'update.json')).request, null, 'pinned: not asked');
  assert.equal(fs.existsSync(path.join(ctx.modulesDir, 'finder', 'update.json')), false, 'current: not asked');
  assert.equal(fs.existsSync(path.join(ctx.selfUpdateDir, 'update.json')), false, 'the Dashboard waits for the others');
  page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /data-update-all data-tdc-pending/);
  assert.match(page, /Dental Dashboard waits for the others/);
  assert.match(page, /Gateway …/);
  assert.match(page, /data-status="info">Updating…/);
  assert.match(page, /popovertarget="dlg-update-all" disabled/, 'no second Update all while one runs');
  await ctx.post('/settings/updates/all', {}, { cookie });
  assert.equal(fs.existsSync(path.join(ctx.selfUpdateDir, 'update.json')), false, 'a second press changes nothing');

  // The runners answer: the gateway updated, the Daysheet didn't start and went back.
  const later = new Date(ctx.clock.t + 20000).toISOString();
  put('gateway', { running: '0.19.0', previous: '0.18.0', lastCheck: later, result: 'updated:0.19.0' });
  put('daysheet', { running: '0.8.3', previous: '0.8.4', lastCheck: later, result: 'rolled-back:0.8.4' });
  fs.writeFileSync(path.join(ctx.modulesDir, 'gateway', 'update.json'), JSON.stringify({ autoUpdate: true, pin: null, request: null }));
  fs.writeFileSync(path.join(ctx.modulesDir, 'daysheet', 'update.json'), JSON.stringify({ autoUpdate: true, pin: null, request: null }));
  page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.equal(req('dashboard'), 'update-now', 'now the Dashboard is asked');
  assert.match(page, /Gateway ✓ v0\.19\.0/);
  assert.match(page, /Dental Daysheet rolled back/);
  assert.match(page, /went back by itself/);
  assert.match(page, /Dental Dashboard …/);

  const hist = (await ctx.req('GET', '/settings/history', { cookie })).text;
  assert.match(hist, /Update all: asked 3 parts to update, the Dashboard last/);
});

test('Update all: the Dashboard is asked after 5 minutes even if a part never answers', async (t) => {
  const { ctx, cookie } = await office(t);
  await ctx.post('/settings/updates/all', {}, { cookie });
  assert.equal(fs.existsSync(path.join(ctx.selfUpdateDir, 'update.json')), false);
  ctx.clock.t += 6 * 60 * 1000;
  const again = (await login(ctx, OWNER.username, OWNER.password)).cookie; // idle sign-out after 6 minutes
  await ctx.req('GET', '/settings/modules', { cookie: again });
  assert.equal(json(path.join(ctx.selfUpdateDir, 'update.json')).request, 'update-now');
});

test('Update all: owner only; nothing to do when everything is current', async (t) => {
  const { ctx, cookie } = await office(t);
  await addUser(ctx, cookie, { username: 'adm', roles: ['admin'] });
  const adm = (await login(ctx, 'adm', 'staff-password-1')).cookie;
  const page = (await ctx.req('GET', '/settings/modules', { cookie: adm })).text;
  assert.ok(!page.includes('popovertarget="dlg-update-all"'), 'no button for an admin');
  await ctx.post('/settings/updates/all', {}, { cookie: adm });
  assert.equal(fs.existsSync(path.join(ctx.modulesDir, 'gateway', 'update.json')), false);

  const saved = { ...LATEST };
  Object.assign(LATEST, { dashboard: '0.1.0', 'opendental-claude': '0.18.0', daysheet: '0.8.3', insurance: '0.4.0' });
  try {
    ctx.clock.t += 31 * 60 * 1000; // past the 30-minute release cache
    const again = (await login(ctx, OWNER.username, OWNER.password)).cookie;
    const p2 = (await ctx.req('GET', '/settings/modules', { cookie: again })).text;
    assert.ok(p2.includes('Everything is up to date'));
    assert.match(p2, /popovertarget="dlg-update-all" disabled/);
    // GitHub not answering: say so, never "up to date".
    for (const k of Object.keys(LATEST)) delete LATEST[k];
    ctx.clock.t += 31 * 60 * 1000;
    const again2 = (await login(ctx, OWNER.username, OWNER.password)).cookie;
    assert.match((await ctx.req('GET', '/settings/modules', { cookie: again2 })).text, /Couldn(&#39;|')t check for new versions/);
  } finally {
    Object.assign(LATEST, saved);
  }
});

test('releases: version compare, pre-releases ignored, cached', async () => {
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  let calls = 0;
  const r = new Releases({ fetchImpl: async () => { calls++; return { ok: true, json: async () => ({ tag_name: 'v2.0.0-beta', prerelease: true }) }; } });
  assert.equal(await r.latest('daysheet'), null);
  const r2 = new Releases({ fetchImpl: async () => { calls++; return { ok: true, json: async () => ({ tag_name: 'v1.2.3' }) }; } });
  assert.equal(await r2.latest('gateway'), '1.2.3');
  assert.equal(await r2.latest('gateway'), '1.2.3');
  assert.equal(calls, 3, 'the pre-release also tried the tag list once; the second ask is cached');
  assert.equal(await r2.latest('unknown-part'), null);
});

test('releases (Ryan, 2026-12-16): Office Tasks is in the suite, the tag list when GitHub\'s API says no, Check for updates clears', async () => {
  const urls = [];
  let apiUp = false;
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes('/info/refs')) return { ok: true, text: async () => '003f1111 refs/tags/tasks-v0.2.4\n003f2222 refs/tags/tasks-v0.10.0\n003f3333 refs/tags/tasks-v0.10.0^{}\n003f4444 refs/tags/lab-v9.9.9\n003f5555 refs/tags/tasks-v1.0.0-beta\n' };
    if (!apiUp) return { ok: false, status: 403, json: async () => ({}) };
    return { ok: true, json: async () => [{ tag_name: 'tasks-v0.11.0' }] };
  };
  let t = 1000;
  const r = new Releases({ fetchImpl, now: () => t });
  assert.equal(await r.latest('tasks'), '0.10.0', 'from the tags, not the old TDC-Office-Tasks repo; a beta and the peeled ^{} ignored');
  assert.ok(urls.some((u) => u.includes('dental-office-suite/releases')));
  assert.ok(!urls.some((u) => u.includes('TDC-Office-Tasks')));
  assert.equal(r.checkedAt, 1000);
  apiUp = true;
  t = 2000;
  assert.equal(await r.latest('tasks'), '0.10.0', 'remembered until cleared');
  r.clear();
  assert.equal(await r.latest('tasks'), '0.11.0', 'Check for updates asks again');
  assert.equal(r.checkedAt, 2000);
});

test('Check for updates (Ryan, 2026-12-16): a button next to Update all, asks again, says when it last checked', async (t) => {
  const ctx = await startAll({ hello: false, shared: true, stage: 'live', selfUpdate: true, appOptions: { releaseFetch: fakeGitHub } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  let page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /<form method="post" action="\/settings\/updates\/check"><button class="tdc-btn" type="submit">Check for updates<\/button><\/form>/);
  assert.match(page, /Last checked /);
  const r = await ctx.post('/settings/updates/check', {}, { cookie });
  assert.equal(r.status, 303);
  assert.match((await ctx.req('GET', '/settings/modules', { cookie })).text, /Checked: (\d+ updates?|1 update) available\.|Checked: everything is up to date\./);
  // Every row's status starts at the same place: fixed column widths.
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  assert.match(css, /\.tdc-prow-main \{ display: grid; grid-template-columns: minmax\(160px, 300px\) minmax\(0, 1fr\) 200px;/);
});
