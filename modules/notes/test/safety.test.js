'use strict';
// Kids' anesthetic maximum and note-vs-chart holds (Ryan's rules, 2026-12-13). Made-up data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { doseCheck, mismatchCheck, weightKg } = require('../lib/safety');
const { assemble } = require('../lib/blocks');

test('dose: adults and notes without carpules are left alone', () => {
  assert.deepEqual(doseCheck('Local anesthetic: 4 carpule(s) of articaine 4% with epinephrine', 40), []);
  assert.deepEqual(doseCheck('No local anesthetic.', 8), []);
  assert.deepEqual(doseCheck('2 carpules lidocaine 2%', null), []);
});

test('dose: a child with no weight gets a reminder; a weight under the maximum passes; over holds', () => {
  assert.equal(doseCheck('2 carpules lidocaine 2% with epi', 7)[0].id, 'child-weight');
  assert.equal(Math.round(weightKg('Weight: 44 lb')), 20);
  assert.equal(weightKg('weighs 20 kg'), 20);
  // 44 lb (20 kg) lidocaine: 4.4 x 20 = 88 mg / 36 = 2.4 carpules.
  assert.deepEqual(doseCheck('Weight: 44 lb\nLocal anesthetic: 2 carpule(s) of lidocaine 2% with epinephrine 1:100,000', 7), []);
  const over = doseCheck('Weight: 44 lb\nLocal anesthetic: 3 carpule(s) of lidocaine 2% with epinephrine 1:100,000', 7);
  assert.equal(over[0].group, 'hold');
  assert.match(over[0].text, /44 lb child: 3 carpules of lidocaine 2% \(maximum 2\.4/);
  // Two anesthetics add up: 1 articaine (max 2.0 at 20 kg) + 2 lidocaine (max 2.4) is over.
  assert.equal(doseCheck('Weight: 44 lb\n1 carpule articaine 4%\ntwo carps lidocaine 2%', 9)[0].group, 'hold');
});

test('mismatch: tooth and surfaces in the note must match today\'s chart', () => {
  const procs = [{ ToothNum: '30', Surf: 'O' }, { ToothNum: '3', Surf: 'MOD' }, { ToothNum: '', Surf: '' }];
  assert.deepEqual(mismatchCheck('COMPOSITE #30 O\nCOMPOSITE #3 DOM', procs), []);
  assert.deepEqual(mismatchCheck('Contacts checked on #29.', procs), []);
  const tooth = mismatchCheck('COMPOSITE #31 O', procs);
  assert.equal(tooth[0].id, 'mismatch-tooth');
  assert.match(tooth[0].text, /#31 O.*#30 O, #3 MOD/);
  const surf = mismatchCheck('COMPOSITE #30 MO', procs);
  assert.equal(surf[0].id, 'mismatch-surfaces');
  assert.deepEqual(mismatchCheck('#30 O', []), []);
  assert.deepEqual(mismatchCheck('#30 BO', [{ ToothNum: '30', Surf: 'OF' }]), []);
});

test('blocks: a child with anesthetic gets a Weight blank; an adult doesn\'t', () => {
  const kid = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 8, who: { name: 'Dee Octor', roles: ['doctor'] } });
  assert.match(kid.text, /^Weight: ___\(Weight\) lb$/m);
  assert.equal(kid.fields[0].label, 'Weight');
  const adult = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 40, who: { name: 'Dee Octor', roles: ['doctor'] } });
  assert.doesNotMatch(adult.text, /Weight:/);
});

test('Confirm: a note that names another tooth than the chart is held until fixed', async () => {
  const { startApp, makeDraft, formState } = require('./helpers');
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'composite on thirty' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    let { version } = formState(page.text);
    const held = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'COMPOSITE #31 O. Shade A2. 2 carpules lidocaine 2% with epi. Occlusion checked.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(held.location, /draft/);
    assert.equal(t.gateway.writes().length, 0, 'nothing written while the note and chart disagree');
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Fix this first: The note says #31 O, but today&#39;s chart has #30 O/);
    assert.match(page.text, /Fix first/);
    ({ version } = formState(page.text));
    const ok = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'COMPOSITE #30 O. Shade A2. 2 carpules lidocaine 2% with epi. Occlusion checked.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(ok.location, /done/);
  } finally { await t.close(); }
});
