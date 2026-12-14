'use strict';
// Change a planned filling's surfaces from Smart Notes (Ryan, 2026-12-14). Made-up data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanSurfaces, compositeCode, lettersFor } = require('../lib/surfaces');
const { startApp, makeDraft, TODAY } = require('./helpers');

test('surfaces: letters by tooth, clean order, the code follows', () => {
  assert.deepEqual(lettersFor('30'), ['M', 'O', 'D', 'B', 'L']);
  assert.deepEqual(lettersFor('8'), ['M', 'I', 'D', 'F', 'L']);
  assert.deepEqual(lettersFor('K'), ['M', 'O', 'D', 'B', 'L']);
  assert.equal(cleanSurfaces('30', 'dom'), 'MOD');
  assert.equal(cleanSurfaces('30', 'I'), null, 'no incisal on a molar');
  assert.equal(cleanSurfaces('8', 'O'), null);
  assert.equal(cleanSurfaces('30', ''), null);
  assert.equal(compositeCode('30', 'O'), 'D2391');
  assert.equal(compositeCode('30', 'MO'), 'D2392');
  assert.equal(compositeCode('30', 'MOD'), 'D2393');
  assert.equal(compositeCode('30', 'MODBL'), 'D2394');
  assert.equal(compositeCode('8', 'F'), 'D2330');
  assert.equal(compositeCode('8', 'MF'), 'D2331');
  assert.equal(compositeCode('8', 'MFL'), 'D2332');
  assert.equal(compositeCode('8', 'MI'), 'D2335', 'incisal angle');
});

test('route: changes the planned filling and its code, reads back, says the matrix; completed today goes to the gateway, which decides', async () => {
  const t = await startApp();
  try {
    t.gateway.procs.push({ ProcNum: 970, PatNum: 8133, CodeNum: 5, ProcStatus: 'TP', ProcDate: TODAY, ToothNum: '19', Surf: 'O', Priority: 0, ProcFee: 150 });
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /data-surfaces-url="[^"]*\/surfaces"/);
    assert.match(page.text, /class="tdc-pick tdc-pick-surf"[^>]*data-mark="#30 O"/);
    const post = (body) => t.request('POST', `/draft/${id}/surfaces`, { ...t.as.doctor, raw: JSON.stringify(body), type: 'application/json' }).then((r) => JSON.parse(r.text));
    let r = await post({ tooth: '19', surfaces: 'om' });
    assert.equal(r.ok, true, r.text);
    assert.equal(r.surfaces, 'MO');
    assert.equal(r.code, 'D2392');
    assert.equal(r.matrix, 'Garrison sectional matrix');
    assert.match(r.text, /#19 is now MO \(D2392, was D2391\)/);
    assert.match(r.text, /fee didn't change with the code/, 'the fake keeps the fee, like Open Dental did live');
    assert.deepEqual(t.gateway.planChanges.at(-1), { PatNum: 8133, ProcNum: 970, surfaces: 'MO', procCode: 'D2392' });
    // #30 O is completed today: Smart Notes sends it; until the gateway allows completed ones, its answer shows.
    r = await post({ tooth: '30', surfaces: 'MO' });
    assert.equal(r.ok, false);
    assert.match(r.text, /Only planned procedures change here/);
    t.gateway.allowCompleted = true;
    r = await post({ tooth: '30', surfaces: 'MO' });
    assert.equal(r.ok, true, r.text);
    assert.match(r.text, /\(completed today\)/);
    r = await post({ tooth: '19', surfaces: 'I' });
    assert.equal(r.ok, false);
    assert.match(r.text, /Pick 1 to 5 of M O D B L/);
  } finally { await t.close(); }
});

test('procedures in order: exams first, then by tooth; seat, buildup and graft tabbed in under their main code', () => {
  const { orderProcs } = require('../lib/procorder');
  const L = [{ code: 'N2740', tooth: '30' }, { code: 'D0120' }, { code: 'D2740', tooth: '30' }, { code: 'D2950', tooth: '30' }, { code: 'D2391', tooth: '3' }, { code: 'D9230' }, { code: 'D7140', tooth: '14' }, { code: 'D7953', tooth: '14' }, { code: 'N2740', tooth: '19' }];
  const out = orderProcs(L).map((g) => [g.p.code + (g.p.tooth ? `#${g.p.tooth}` : ''), g.subs.map((x) => x.code)]);
  assert.deepEqual(out, [['D0120', []], ['D2391#3', []], ['D7140#14', ['D7953']], ['N2740#19', []], ['D2740#30', ['D2950', 'N2740']], ['D9230', []]]);
});

test('Next visit: what is next on the plan, then Hygiene recare', () => {
  const { nextOnPlan } = require('../lib/drafting');
  const { assemble } = require('../lib/blocks');
  const tp = [
    { ProcNum: 3, procCode: 'D2740', descript: 'crown - porcelain/ceramic', ToothNum: '14', priority: '2' },
    { ProcNum: 4, procCode: 'D2392', descript: 'resin-based composite - two surfaces, posterior', ToothNum: '3', Surf: 'MO', priority: '1' },
    { ProcNum: 5, procCode: 'N0012', descript: 'Perio Charting', priority: '1' },
  ];
  assert.equal(nextOnPlan(tp), 'composite #3 MO');
  assert.equal(nextOnPlan([]), '');
  const r = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 40, who: { name: 'Dee Octor', roles: ['doctor'] }, nextPlan: 'composite #3 MO' });
  assert.deepEqual(r.fields.find((f) => f.label === 'NV').options, ['composite #3 MO', 'Hygiene recare']);
});

test('the "nothing is marked complete yet" check goes once today\'s work is complete', async () => {
  const { startApp, makeDraft, TODAY } = require('./helpers');
  const t = await startApp();
  try {
    t.gateway.procs = t.gateway.procs.filter((p) => !(p.PatNum === 8133 && p.ProcStatus === 'C'));
    t.gateway.appointments = [{ AptNum: 70, PatNum: 8133, AptDateTime: `${TODAY} 09:00:00`, AptStatus: 'Scheduled', ProcDescript: 'Comp #30' }];
    t.gateway.procs.push({ ProcNum: 975, PatNum: 8133, CodeNum: 5, ProcStatus: 'TP', ProcDate: TODAY, ToothNum: '30', Surf: 'O', Priority: 0, ProcFee: 150, AptNum: 70, ProvNum: 1 });
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /nothing is marked complete yet/);
    t.gateway.procs.find((p) => p.ProcNum === 975).ProcStatus = 'C';
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.doesNotMatch(page.text, /nothing is marked complete yet/);
  } finally { await t.close(); }
});
