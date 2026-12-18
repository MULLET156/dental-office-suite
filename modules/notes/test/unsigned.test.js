'use strict';
// Unsigned notes to-do: who sees which notes, and the Settings link between logins and
// Open Dental providers. Made-up data only (test/helpers.js).
const test = require('node:test');
const assert = require('node:assert');
const { startApp } = require('./helpers');
const { linksFromForm, provsFor, splitLogins } = require('../lib/providers');

const PROVS = [{ provNum: 1 }, { provNum: 2 }];

test('provider links: logins are cleaned, one provider per login, unknown providers ignored', () => {
  const ok = linksFromForm(new URLSearchParams({ 'prov.1': 'DrSmith, drsmith  dr.smith', 'prov.2': '', 'prov.99': 'ghost' }), PROVS);
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.links, { 1: ['drsmith', 'dr.smith'] });
  assert.deepEqual(provsFor(ok.links, 'DrSmith'), [1]);
  assert.deepEqual(provsFor(ok.links, 'someone'), []);
  assert.deepEqual(provsFor(undefined, 'drsmith'), []);

  const twice = linksFromForm(new URLSearchParams({ 'prov.1': 'drsmith', 'prov.2': 'drsmith' }), PROVS);
  assert.match(twice.problems.join(' '), /two providers/);
  assert.deepEqual(splitLogins('<script>, ok').bad, ['<script>']);
});

test('unsigned: a provider sees only their own; not linked says so; assistants are kept out', async () => {
  const t = await startApp();
  try {
    // Not linked yet: no list, a clear message, and a calm tile.
    let r = await t.request('GET', '/unsigned', t.as.doctor);
    assert.equal(r.status, 200);
    assert.match(r.text, /isn't linked to an Open Dental provider/);
    assert.doesNotMatch(r.text, /Applewood/);
    const tile0 = (await t.request('GET', '/tiles/unsigned', t.as.doctor)).json();
    assert.equal(tile0.status, 'ok');
    assert.equal(tile0.value, '');

    // The owner links drsmith to DOC (ProvNum 1) and hyg1 to HYG (ProvNum 2).
    const s = await t.request('GET', '/settings', t.as.owner);
    assert.match(s.text, /Who is which provider/);
    assert.match(s.text, /name="prov\.1"/);
    r = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', 'prov.1': 'drsmith', 'prov.2': 'hyg1' } });
    assert.equal(r.status, 200);
    assert.match(r.text, /Saved/);

    r = await t.request('GET', '/unsigned', t.as.doctor);
    assert.match(r.text, /D\. Applewood/, 'names as "J. Smith" (DESIGN §5)');
    assert.doesNotMatch(r.text, /Applegate/, 'not the hygienist\'s note');
    assert.match(r.text, /Review, then sign/);
    const reports = t.gateway.calls.filter((c) => c.path === '/v1/reports/unsigned_notes');
    assert.ok(reports.length >= 1);

    r = await t.request('GET', '/unsigned', t.as.hygienist);
    assert.match(r.text, /S\. Applegate/);
    assert.match(r.text, /Group note/);
    assert.doesNotMatch(r.text, /Applewood/);

    const tile = (await t.request('GET', '/tiles/unsigned', { ...t.as.hygienist, headers: { 'X-TDC-Office': 'names=0' } })).json();
    assert.equal(tile.value, '1');
    assert.equal(tile.label, 'unsigned note, 30 days');
    assert.equal(tile.link, '/unsigned');
    assert.ok(tile.items.every((i) => !/Applegate|S\. /.test(i.text)), 'no names on Home by default');

    // "Everyone" is the owner's only; a doctor asking for it still gets their own.
    r = await t.request('GET', '/unsigned?all=1', t.as.doctor);
    assert.doesNotMatch(r.text, /Applegate/);
    r = await t.request('GET', '/unsigned?all=1', t.as.owner);
    assert.match(r.text, /Applegate/);
    assert.match(r.text, /Applewood/);

    assert.equal((await t.request('GET', '/unsigned', t.as.assistant)).status, 403);
    assert.equal((await t.request('GET', '/unsigned', t.as.front)).status, 403);
    // Nothing was written to Open Dental.
    assert.deepEqual(t.gateway.writes(), []);
  } finally { await t.close(); }
});

test('settings: a login linked to two providers is refused and nothing is saved', async () => {
  const t = await startApp();
  try {
    const r = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', 'prov.1': 'drsmith', 'prov.2': 'drsmith' } });
    assert.equal(r.status, 400);
    assert.match(r.text, /two providers/);
    const u = await t.request('GET', '/unsigned', t.as.doctor);
    assert.match(u.text, /isn't linked/);
    // Doctors can't change the links.
    assert.equal((await t.request('POST', '/settings', { ...t.as.doctor, body: { action: 'providers', 'prov.1': 'drsmith' } })).status, 403);
  } finally { await t.close(); }
});

test('Who is which provider leaves out providers hidden in Open Dental (Ryan, 2026-12-13)', () => {
  const { providerList } = require('../lib/providers');
  const list = providerList([{ ProvNum: 1, Abbr: 'DOC', IsHidden: false }, { ProvNum: 3, Abbr: 'OLD', IsHidden: true }, { ProvNum: 4, Abbr: 'GONE', IsHidden: 'true' }, { ProvNum: 5, Abbr: 'X', IsHidden: 1 }]);
  assert.deepEqual(list.map((p) => p.abbr), ['DOC']);
});

test('with the Dashboard\'s provider link (#210) the login list is gone; saving keeps old links and sets the assistants\' provider', async () => {
  const t = await startApp();
  try {
    await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', 'prov.1': 'drsmith' } });
    const owner = { ...t.as.owner, prov: '' };
    let s = await t.request('GET', '/settings', owner);
    assert.match(s.text, /Dashboard → Settings → People/);
    assert.doesNotMatch(s.text, /name="prov\.1"/);
    assert.match(s.text, /name="assistantProv"/);
    s = await t.request('POST', '/settings', { ...owner, body: { action: 'providers', assistantProv: '1' } });
    assert.equal(s.status, 200);
    s = await t.request('GET', '/settings', t.as.owner); // an older Dashboard: the saved list is still there
    assert.match(s.text, /name="prov\.1" value="drsmith"/);
    assert.match(s.text, /<option value="1" selected>/);
    // The doctor's own provider comes from the header.
    const r = await t.request('GET', '/unsigned', { ...t.as.doctor, prov: '2' });
    assert.doesNotMatch(r.text, /isn't linked to an Open Dental provider/);
  } finally { await t.close(); }
});
