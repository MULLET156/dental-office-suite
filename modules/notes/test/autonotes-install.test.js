'use strict';
// Settings → Auto Notes in Open Dental (opendental-claude#138): Check, then the owner's Add.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');
const { installSet } = require('../lib/autonotes-set');

test('the set: Open Dental fields only, od:false prompts left out, all into the Smart Notes folder', () => {
  const s = installSet();
  assert.ok(s.prompts.length > 50 && s.autonotes.length >= 40);
  assert.ok(!s.prompts.some((p) => p.Descript === 'TDC Implant Timing'));
  assert.deepEqual(Object.keys(s.prompts[0]).sort(), ['ControlLabel', 'ControlOptions', 'ControlType', 'Descript']);
  assert.deepEqual([...new Set(s.autonotes.map((a) => a.folder))], ['Smart Notes']);
  assert.ok(s.autonotes.every((a) => a.AutoNoteName.startsWith('TDC ')));
  // Open Dental takes prompt names with letters, numbers, underscores and spaces only (live, 2026-12-14).
  for (const p of s.prompts) assert.match(p.Descript, /^[A-Za-z0-9_ ]+$/, p.Descript);
  // Every prompt an Auto Note uses is in the set.
  const have = new Set(s.prompts.map((p) => p.Descript));
  for (const a of s.autonotes) for (const m of a.MainText.matchAll(/\[Prompt:"([^"]+)"\]/g)) assert.ok(have.has(m[1]), `${a.AutoNoteName} uses ${m[1]}`);
});

test('Check is a dry run; Add only by the owner with the checked version; then nothing left to add', async () => {
  const t = await startApp();
  try {
    let page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-check' } });
    assert.equal(page.status, 200);
    assert.match(page.text, /Check done: nothing written yet/);
    assert.match(page.text, /To add: \d+ Auto Notes/);
    assert.equal(t.gateway.autonoteCalls.at(-1).install, false);
    assert.deepEqual(t.gateway.autonoteCalls.at(-1).folders, ['Smart Notes']);
    const version = page.text.match(/name="checked" value="([^"]+)"/)[1];

    // An admin can Check but not Add.
    const admin = { user: 'admin1', name: 'Ad Min', roles: 'admin' };
    page = await t.request('POST', '/settings', { ...admin, body: { action: 'autonotes-check' } });
    assert.match(page.text, /The owner taps Add/);
    assert.equal((await t.request('POST', '/settings', { ...admin, body: { action: 'autonotes-install', checked: version } })).status, 403);
    // A stale check doesn't install.
    page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-install', checked: 'old' } });
    assert.match(page.text, /changed since the check/);
    assert.equal(t.gateway.autonoteCalls.filter((c) => c.install).length, 0);

    page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-install', checked: version } });
    assert.match(page.text, /Done in Open Dental/);
    page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-check' } });
    assert.match(page.text, /Already in Open Dental/);
  } finally { await t.close(); }
});

test('the gateway\'s refusal is shown in plain words', async () => {
  const t = await startApp();
  try {
    t.gateway.autonoteFolderError = 'Auto Note 1: folder must start with "TDC".';
    const page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-check' } });
    assert.match(page.text, /Not done/);
    assert.match(page.text, /folder must start with &quot;TDC&quot;/);
  } finally { await t.close(); }
});

test('TDC Auto Notes with an older text in Open Dental are brought up to date (gateway 0.51.0, #449)', async () => {
  const t = await startApp();
  try {
    const { autonotes } = installSet();
    t.gateway.installedAutoNotes = autonotes.map((a) => a.AutoNoteName);
    t.gateway.olderAutoNotes = [autonotes[0].AutoNoteName, autonotes[1].AutoNoteName];
    let page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-check' } });
    assert.equal(t.gateway.autonoteCalls.at(-1).update, true);
    assert.equal(t.gateway.autonoteCalls.at(-1).install, false);
    assert.match(page.text, /To bring up to date/);
    assert.match(page.text, />Update in Open Dental</);
    const version = page.text.match(/name="checked" value="([^"]+)"/)[1];
    page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-install', checked: version } });
    assert.match(page.text, /brought 2 Auto Notes and 0 prompts up to date/);
    page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-check' } });
    assert.match(page.text, /Already in Open Dental, the same/);
  } finally { await t.close(); }
});

test('an older gateway leaves changed Auto Notes as they are and says so', async () => {
  const t = await startApp();
  try {
    const { autonotes } = installSet();
    t.gateway.installedAutoNotes = autonotes.map((a) => a.AutoNoteName);
    t.gateway.olderAutoNotes = [autonotes[0].AutoNoteName];
    t.gateway.oldGateway = true;
    const page = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'autonotes-check' } });
    assert.match(page.text, /left as they are until the gateway is updated/);
    assert.match(page.text, /Nothing to add/);
    assert.doesNotMatch(page.text, /Update in Open Dental/);
  } finally { await t.close(); }
});
