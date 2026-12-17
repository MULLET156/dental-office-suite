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
  // The next visit and the plan name other teeth: not today's work (Ryan, 2026-12-14).
  assert.deepEqual(mismatchCheck('COMPOSITE #30 O\nNext visit: composite #5 DO', procs), []);
  assert.deepEqual(mismatchCheck('COMPOSITE #3 MOD\nRecommend #14 MO when the patient is ready.', procs), []);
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
    assert.match(page.text, /data-kind=\"hold\"><span class=\"tdc-chip\" data-status=\"alert\">Fix<\/span> <span class=\"tdc-cw-text\">The note says #31 O, but today&#39;s chart has #30 O/);
    assert.match(page.text, /id="tip-board">The note says #31 O/, "the Board balloon shows the hold");
    ({ version } = formState(page.text));
    const ok = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'COMPOSITE #30 O. Shade A2. 2 carpules lidocaine 2% with epi. Occlusion checked.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(ok.location, /done/);
  } finally { await t.close(); }
});

test('no buildup: holds while the chart still has D2950 on that tooth (completed or planned)', () => {
  const { buildupCheck, safetyChecks } = require('../lib/safety');
  const text = 'CROWN #30\nNo core buildup needed on #30.';
  assert.equal(buildupCheck(text, [{ ToothNum: '30', procCode: 'D2950' }])[0].id, 'buildup-charted');
  assert.equal(buildupCheck(text, [{ ToothNum: '30', procCode: 'D2950', planned: true }]).length, 1);
  assert.deepEqual(buildupCheck(text, [{ ToothNum: '30', procCode: 'D2740' }]), []);
  assert.deepEqual(buildupCheck('CORE BUILDUP #30: large existing restoration.', [{ ToothNum: '30', procCode: 'D2950' }]), []);
  // Planned procedures don't count for the note-vs-chart check once something is completed.
  assert.deepEqual(safetyChecks({ text: 'COMPOSITE #30 O', age: 40, procs: [{ ToothNum: '30', Surf: 'O' }, { ToothNum: '3', Surf: 'MO', planned: true }] }), []);
});

test('quick picks: filled rows hide, Show all choices brings them back, No buildup needed on the buildup row', () => {
  const { assemble } = require('../lib/blocks');
  const r = assemble([{ code: 'D2740', tooth: '30' }, { code: 'D2950', tooth: '30' }], { age: 40, who: { name: 'Dee Octor', roles: ['doctor'] } });
  const card = require('../lib/pages').picksCard(r.fields, r.text, { removeUrl: '/x' });
  assert.match(card, /id="picks-all"/);
  assert.match(card, /data-nobuildup="30"/);
  // A blank still in the note shows; one gone from it is hidden and marked done.
  const shade = r.fields.find((f) => f.source === 'blank');
  assert.ok(shade, 'a blank to test with');
  const rowOpen = new RegExp(`data-label="${shade.label.replace(/[()]/g, '\\$&')}"[^>]*>`);
  assert.doesNotMatch(card.match(rowOpen)[0], /hidden/);
  const filled = require('../lib/pages').picksCard(r.fields, r.text.split(`___(${shade.label})`).join('X'));
  assert.match(filled.match(rowOpen)[0], /data-done="1" hidden/);
});

test('Redo from chart: rebuilds a visit-blocks note from the chart as it is now', async () => {
  const { startApp, makeDraft, formState } = require('./helpers');
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Redo from chart/);
    assert.match(page.text, /COMPOSITE #30 O/);
    // The provider changes #30 from O to MO in Open Dental.
    t.gateway.procs.find((p) => p.ProcNum === 902).Surf = 'MO';
    const { version } = formState(page.text);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'typed by hand', noteType: 'group', action: 'redo' }) });
    assert.match(r.location, /draft/);
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /COMPOSITE #30 MO/);
    assert.doesNotMatch(page.text, /typed by hand/);
    assert.equal(t.gateway.writes().length, 0, 'nothing written to Open Dental');
  } finally { await t.close(); }
});

test('No buildup needed: takes the planned D2950 off today\'s appointment (test patient first), then the hold clears', async () => {
  const { startApp, makeDraft, TODAY } = require('./helpers');
  const t = await startApp();
  try {
    t.gateway.appointments = [{ AptNum: 70, PatNum: 8133, AptDateTime: `${TODAY} 09:00:00`, AptStatus: 'Scheduled', ProcDescript: 'Crn #30' }];
    t.gateway.procs.push({ ProcNum: 950, PatNum: 8133, CodeNum: 13, ProcStatus: 'TP', ProcDate: TODAY, ToothNum: '30', Surf: '', Priority: 0, ProcFee: 300, AptNum: 70 });
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const post = (body, who = t.as.doctor) => t.request('POST', `/draft/${id}/remove-buildup`, { ...who, raw: JSON.stringify(body), type: 'application/json' });
    const status = (text) => t.request('POST', `/draft/${id}/status`, { ...t.as.doctor, raw: JSON.stringify({ text }), type: 'application/json' }).then((r) => JSON.parse(r.text));
    await t.request('GET', `/draft/${id}`, t.as.doctor);
    let st = await status('No core buildup needed on #30.');
    assert.ok(st.board.missing.some((x) => /no buildup on #30/.test(x)), 'held while the buildup is planned');

    // Not allowed by the gateway yet: nothing changes, the provider is told what to do.
    t.gateway.noPlanChange = true;
    let r = JSON.parse((await post({ tooth: '30' })).text);
    assert.equal(r.ok, false);
    assert.match(r.text, /doesn't let Smart Notes change the plan yet/);
    assert.ok(t.gateway.procs.some((p) => p.ProcNum === 950));

    t.gateway.noPlanChange = false;
    r = JSON.parse((await post({ tooth: '30' })).text);
    assert.deepEqual(r, { ok: true, text: 'Buildup on #30 taken off the treatment plan in Open Dental.' });
    assert.deepEqual(t.gateway.planChanges, [{ PatNum: 8133, ProcNum: 950, remove: true }]);
    st = await status('No core buildup needed on #30.');
    assert.ok(!st.board.missing.some((x) => /no buildup/.test(x)), 'the hold clears once it is off the plan');
    assert.equal(st.insurance.ok, true);

    assert.equal(JSON.parse((await post({ tooth: 'x9' })).text).ok, false);
  } finally { await t.close(); }
});

test('Redo from chart: only the ticked procedures are in the rebuilt note', async () => {
  const { startApp, makeDraft, formState, TODAY } = require('./helpers');
  const t = await startApp();
  try {
    t.gateway.procs.push({ ProcNum: 903, ProvNum: 1, PatNum: 8133, CodeNum: 12, ProcStatus: 'C', ProcDate: TODAY, ToothNum: '19', Surf: 'MO', Priority: 0, ProcFee: 200 });
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Completed today: the note goes on the ticked ones/);
    assert.match(page.text, /resin-based composite - two surfaces, posterior/, 'plain words, not just the code');
    assert.match(page.text, /#19 MO/);
    const { version } = formState(page.text);
    const body = new URLSearchParams({ version, noteText: 'x', noteType: 'group', action: 'redo' });
    body.append('proc', '902');
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body });
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /COMPOSITE #30 O/);
    assert.doesNotMatch(page.text, /COMPOSITE #19/);
    assert.match(page.text, /name="proc" value="903"(?! checked)/, '#19 stays unticked');
  } finally { await t.close(); }
});

test('deep caries with no liner: a Board reminder for that tooth', () => {
  const { linerCheck } = require('../lib/safety');
  const deep = 'COMPOSITE #3 MOD\nDx: caries, deep dentin, close to the pulp (no exposure).\nLiner: no liner. Matrix: Garrison.';
  assert.match(linerCheck(deep)[0].text, /Deep caries on #3: add a liner/);
  assert.deepEqual(linerCheck(deep.replace('no liner', 'TheraCal LC')), []);
  assert.deepEqual(linerCheck(deep.replace('deep dentin, close to the pulp (no exposure)', 'into dentin')), []);
});
