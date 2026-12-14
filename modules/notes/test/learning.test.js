'use strict';
// Learning usuals (Ryan, 2026-12-13). Made-up data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { observe, suggestions } = require('../lib/learning');
const { assemble } = require('../lib/blocks');
const { createStore } = require('../lib/store');

const DAY = 86400 * 1000;

test('observe: counts the usual picks in the confirmed note; never rules, history or blanks', () => {
  const fields = [
    { label: 'Composite', options: ['G-aenial Universal Injectable', 'G-aenial Bulk Fill', 'Filtek Supreme Ultra'], source: 'usual' },
    { label: 'Matrix', options: ['Garrison sectional matrix', 'no matrix'], source: 'rule' },
    { label: 'Shade', options: ['A1', 'A2'], source: 'history' },
    { label: 'Dx Filling', options: ['caries', 'recurrent caries'], source: 'blank' },
  ];
  assert.deepEqual(observe(fields, 'G-aenial Bulk Fill placed. no matrix. shade A2. Dx: caries'), [{ label: 'Composite', choice: 'G-aenial Bulk Fill' }]);
  assert.deepEqual(observe(fields, 'nothing here'), []);
});

test('suggestions: another option winning most of the last month, at least 5 picks, not kept', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const pick = (choice, daysAgo) => ({ label: 'Composite', choice, at: now - daysAgo * DAY });
  const picks = [pick('G-aenial Bulk Fill', 1), pick('G-aenial Bulk Fill', 2), pick('G-aenial Bulk Fill', 3), pick('G-aenial Universal Injectable', 4), pick('G-aenial Bulk Fill', 5)];
  const defaults = { Composite: 'G-aenial Universal Injectable' };
  assert.deepEqual(suggestions({ picks }, defaults, now), [{ label: 'Composite', choice: 'G-aenial Bulk Fill', count: 4, total: 5, usual: 'G-aenial Universal Injectable' }]);
  assert.deepEqual(suggestions({ picks: picks.slice(0, 4) }, defaults, now), [], 'fewer than 5');
  assert.deepEqual(suggestions({ picks: picks.map((p) => ({ ...p, at: p.at - 40 * DAY })) }, defaults, now), [], 'older than a month');
  assert.deepEqual(suggestions({ picks, kept: { Composite: 'G-aenial Bulk Fill' } }, defaults, now), [], 'Keep was tapped');
  assert.deepEqual(suggestions({ picks, usuals: { Composite: 'G-aenial Bulk Fill' } }, defaults, now), [], 'already the usual');
});

test('blocks: the provider\'s own usual replaces the office usual (and says so)', () => {
  const ctx = { age: 40, who: { name: 'Dee Octor', roles: ['doctor'] } };
  const before = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], ctx);
  assert.match(before.text, /G-aenial Universal Injectable/);
  const after = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { ...ctx, usuals: { Composite: 'Filtek Supreme Ultra' } });
  assert.match(after.text, /Filtek Supreme Ultra/);
  assert.equal(after.fields.find((f) => f.label === 'Composite').source, 'learned');
  // Not an option of that pick: ignored.
  assert.match(assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { ...ctx, usuals: { Composite: 'something else' } }).text, /G-aenial Universal Injectable/);
});

test('store: picks, usuals and Keep per login; no patient or text kept', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-'));
  const s = createStore({ dir });
  s.addPicks('drsmith', [{ label: 'Composite', choice: 'G-aenial Bulk Fill' }]);
  s.setUsual('drsmith', 'Composite', 'G-aenial Bulk Fill');
  s.keepUsual('hyg1', 'Recare', '6 months');
  const again = createStore({ dir });
  assert.equal(again.getLearning('drsmith').picks.length, 1);
  assert.equal(again.getLearning('drsmith').usuals.Composite, 'G-aenial Bulk Fill');
  assert.equal(again.getLearning('hyg1').kept.Recare, '6 months');
  assert.deepEqual(Object.keys(again.getLearning('drsmith').picks[0]).sort(), ['at', 'choice', 'label']);
});

test('home: the suggestion shows for its provider; Yes saves it', async () => {
  const { startApp } = require('./helpers');
  const t = await startApp();
  try {
    t.store.addPicks(t.as.doctor.user, Array.from({ length: 5 }, () => ({ label: 'Composite', choice: 'G-aenial Bulk Fill' })));
    let page = await t.request('GET', '/', t.as.doctor);
    assert.match(page.text, /Your usual picks may have changed/);
    assert.match(page.text, /picked <b>G-aenial Bulk Fill<\/b> in 5 of your last 5/);
    const other = await t.request('GET', '/', t.as.owner);
    assert.doesNotMatch(other.text, /Your usual picks may have changed/);
    const r = await t.request('POST', '/learning', { ...t.as.doctor, body: { label: 'Composite', choice: 'G-aenial Bulk Fill', action: 'yes' } });
    assert.match(r.location, /learned=yes/);
    assert.equal(t.store.getLearning(t.as.doctor.user).usuals.Composite, 'G-aenial Bulk Fill');
    page = await t.request('GET', '/', t.as.doctor);
    assert.doesNotMatch(page.text, /Your usual picks may have changed/);
    // Something not offered is ignored.
    await t.request('POST', '/learning', { ...t.as.doctor, body: { label: 'Composite', choice: 'made up', action: 'yes' } });
    assert.equal(t.store.getLearning(t.as.doctor.user).usuals.Composite, 'G-aenial Bulk Fill');
  } finally { await t.close(); }
});

test('Confirm: the usual picks in the written note are counted for whoever drafted it', async () => {
  const { startApp, makeDraft, formState } = require('./helpers');
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const { version } = formState(page.text);
    const text = 'COMPOSITE #30 O. Shade A2. Local anesthetic: 2 carpule(s) of lidocaine 2% with epinephrine 1:100,000. Bonding agent: OptiBond Solo Plus. Composite: Filtek Supreme Ultra. Occlusion checked. Verbal consent given. Caries.';
    const ok = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: text, noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(ok.location, /done/);
    const picks = t.store.getLearning(t.as.doctor.user).picks.map((p) => `${p.label}=${p.choice}`);
    assert.ok(picks.includes('Composite=Filtek Supreme Ultra'), picks.join('; '));
    assert.ok(picks.includes('Bonding=OptiBond Solo Plus') || picks.some((p) => /OptiBond Solo Plus/.test(p)), picks.join('; '));
  } finally { await t.close(); }
});
