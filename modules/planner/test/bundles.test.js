'use strict';
// Code bundles, findings (conditions) and the "saved but the check said no" case (#38).
// MADE-UP DATA ONLY.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft, editForm, fakeGateway, fakeClaude, GW_KEY } = require('./helpers');
const { parseBundles, bundlesFromButtons, mergeBundles, buttonsText, optionalText } = require('../lib/bundles');
const { sameSurfaces } = require('../lib/drafting');
const { createOd } = require('../lib/od');

test('bundles: "main -> added" lines are read, bad lines are explained', () => {
  const r = parseBundles('D2740 -> N4119\nd6010: D6056, D6058\n\n# a comment\nD2740 → D9981');
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.bundles, [{ code: 'D2740', add: ['N4119', 'D9981'], optional: [] }, { code: 'D6010', add: ['D6056', 'D6058'], optional: [] }]);
  assert.deepEqual(parseBundles('D9944 -> D9982?').bundles, [{ code: 'D9944', add: ['D9982'], optional: ['D9982'] }], '"?" makes a checkbox');
  assert.match(parseBundles('D2740 N4119').problems[0], /Line 1/);
  assert.match(parseBundles('D2740 -> D2740').problems[0], /itself/);
  assert.equal(sameSurfaces('DO', 'OD'), true);
  assert.equal(sameSurfaces('DO', 'MO'), false);
});

test('bundles: Settings checks the codes; a crown brings its seat code on the same tooth and priority', async () => {
  const t = await startApp();
  try {
    let r = await t.request('POST', '/settings', { ...t.as.owner, body: { bundles: 'D2740 -> NOPE1' } });
    assert.equal(r.status, 400);
    assert.match(r.text, /NOPE1/);
    r = await t.request('POST', '/settings', { ...t.as.owner, body: { bundles: 'D2740 -> N4119' } });
    assert.equal(r.status, 200);
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /All Cer Crn Seat/);
    assert.match(page.text, /seat, with D2740/);
    // The seat code has no diagnosis; the crown keeps its own (Ryan, 2026-12-16).
    const seatLine = t.store.getDraft(id).plan.items.find((l) => l.procCode === 'N4119');
    assert.equal(seatLine.dxDefNum, 0);
    assert.equal(seatLine.needsDx, false);
    assert.equal(seatLine.problems.length, 0);
    assert.ok(t.store.getDraft(id).plan.items.find((l) => l.procCode === 'D2740').dxDefNum > 0);
    const done = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(done.location, /done/);
    const seat = t.gateway.procs.find((p) => p.PatNum === 8133 && p.CodeNum === 10);
    const crown = t.gateway.procs.find((p) => p.PatNum === 8133 && p.CodeNum === 1);
    assert.equal(seat.ToothNum, crown.ToothNum);
    assert.equal(seat.Priority, crown.Priority);
    assert.equal(seat.ProcStatus, 'TP');
  } finally { await t.close(); }
});

test('findings are charted as conditions, never planned, and read back', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [{ proc_code: 'D2392', tooth: '4', surfaces: 'do', priority: '2', diagnosis: 'Caries' }], findings: [{ proc_code: '15105', tooth: '4', surfaces: 'do' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    t.gateway.surfOrder = 'MOIDBFLV5';
    const id = await makeDraft(t, { who: t.as.doctor, dictation: 'Decay on four DO, plan a DO composite.' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /<div class="tdc-tx tdc-tx-finding"><span class="tdc-tx-h">Findings<\/span>/);
    const done = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(done.location, /done/);
    const read = await t.request('GET', new URL(done.location, 'http://x').pathname.replace(/^\/m\/planner/, ''), t.as.doctor);
    assert.doesNotMatch(read.text, /Check in Open Dental/);
    const mine = t.gateway.procs.filter((p) => p.PatNum === 8133 && p.ProcDate === p.ProcDate && [11, 12].includes(p.CodeNum));
    assert.deepEqual(mine.map((p) => [p.CodeNum, p.ProcStatus, p.Surf]).sort(), [[11, 'Cn', 'OD'], [12, 'TP', 'OD']]);
  } finally { await t.close(); }
});

test('Treatment Planner never charts a procedure complete (no fees), only findings', async () => {
  const od = createOd({ url: 'https://gw.invalid', key: 'k', fetch: async () => { throw new Error('should not be called'); } });
  await assert.rejects(() => od.write('od_chart_procedure', { pat_num: 8133, proc_code: 'D2740', status: 'complete', tooth: '30' }), /findings/);
});

test('saved in Open Dental but the check after saving said no: Confirm finds it, puts it on the plan and never writes it twice', async () => {
  const claude = fakeClaude(() => ({ draft: { plan_heading: 'Test plan', items: [{ proc_code: 'D2392', tooth: '4', surfaces: 'OD', priority: '2', diagnosis: 'Caries' }, { proc_code: 'D2740', tooth: '30', priority: '3', diagnosis: 'Cracked Tooth' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    // An order Treatment Planner doesn't expect: Open Dental saves "DO", the core's check wants "OD".
    t.gateway.surfOrder = 'DO';
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm', target: 'new', heading: 'Test plan' }) });
    assert.match(r.location, /done/);
    const fillings = t.gateway.procs.filter((p) => p.PatNum === 8133 && p.CodeNum === 12);
    assert.equal(fillings.length, 1, 'the filling was not written a second time');
    const plan = t.gateway.plans.find((p) => p.Heading === 'Test plan');
    assert.ok(t.gateway.attaches.some((a) => a.TreatPlanNum === plan.TreatPlanNum && a.ProcNum === fillings[0].ProcNum), 'and it was put on the plan');
  } finally { await t.close(); }
});

test('codes added in Open Dental later are found: the client is rebuilt every 15 minutes', async () => {
  const { createSwitchableOd } = require('../lib/od');
  const g = fakeGateway();
  let t = 0;
  const od = createSwitchableOd({ getUrl: () => 'http://127.0.0.1:8787', getKey: () => GW_KEY, fetch: g.fetch, now: () => t });
  assert.equal(await od.lookupCode('N9740'), null);
  g.codes.push({ CodeNum: 99, ProcCode: 'N9740', Descript: 'Crown Seat - Porcelain/Ceramic', TreatArea: 'Tooth', Fee: 0 });
  assert.equal(await od.lookupCode('N9740'), null, 'still remembered within 15 minutes');
  t += 16 * 60 * 1000;
  assert.equal((await od.lookupCode('N9740')).ProcCode, 'N9740');
});

// Made-up buttons shaped like the Connector's procedure_buttons report.
const BUTTONS = [
  { Category: 'Restorative', Description: 'Composite', Codes: [], AutoCodes: [{ Description: 'Composite', Codes: ['D2391', 'D2392', 'D2393', 'D2394'] }] },
  { Category: 'Restorative', Description: '+ Crown + buildup', Codes: ['D2740', 'D2950', 'N2740'], AutoCodes: [] },
  { Category: 'Implants', Description: '+ Delayed implant', Codes: ['D6010', 'D6011', 'D6057', 'D6058', 'N6057', 'N6058'], AutoCodes: [] },
  { Category: 'Home care', Description: '+ Night guard', Codes: ['D9944', 'D9982'], AutoCodes: [] },
];

test('procedure buttons: seat codes become bundles; packages are listed for Claude', () => {
  assert.deepEqual(bundlesFromButtons(BUTTONS), [
    { code: 'D2740', add: ['N2740', 'D2950'], optional: ['D2950'] }, { code: 'D6057', add: ['N6057'], optional: [] }, { code: 'D6058', add: ['N6058'], optional: [] },
  ], 'D<x> + N<x> pairs; a combo whose first code is D<x> adds its other codes as checkboxes; the implant (first code D6010) and night guard add nothing more');
  assert.equal(optionalText(bundlesFromButtons(BUTTONS)), '- with D2740: D2950');
  // A code that Settings adds for sure is never a checkbox.
  assert.deepEqual(mergeBundles(parseBundles('D2740 -> D2950').bundles, bundlesFromButtons(BUTTONS))[0].optional, []);
  assert.deepEqual(mergeBundles([{ code: 'D9944', add: ['D9982'] }, { code: 'D2740', add: ['N2740'] }], bundlesFromButtons(BUTTONS)).map((b) => b.code), ['D9944', 'D2740', 'D6057', 'D6058']);
  const text = buttonsText(BUTTONS);
  assert.match(text, /Restorative:\n- Composite: Composite \(one of D2391 D2392 D2393 D2394/);
  assert.match(text, /- \+ Crown \+ buildup: D2740 \+ D2950 \+ N2740/);
});

test("procedure buttons: a crown gets the office's seat code with no Settings, and Claude sees the packages", async () => {
  let system = '';
  const claude = fakeClaude((kind, req) => { system = req.system; return { draft: { items: [{ proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' }], warnings: [] } }; });
  const t = await startApp({ claude });
  try {
    t.gateway.buttons = BUTTONS;
    const id = await makeDraft(t, { who: t.as.doctor });
    assert.match(system, /\+ Delayed implant: D6010/);
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Crown Seat - Porcelain\/Ceramic/);
    assert.match(page.text, /seat, with D2740/);
    const settings = await t.request('GET', '/settings', t.as.owner);
    assert.match(settings.text, /4 buttons read from Open Dental/);
    // Settings off: no buttons for Claude, no seat code.
    await t.request('POST', '/settings', { ...t.as.owner, body: { bundles: '' } });
    const id2 = await makeDraft(t, { who: t.as.doctor });
    assert.doesNotMatch(system, /Delayed implant/);
    assert.doesNotMatch((await t.request('GET', `/draft/${id2}`, t.as.doctor)).text, /Crown Seat - Porcelain/);
  } finally { await t.close(); }
});

const CROWN_BUTTONS = [
  { Category: 'Restorative', Description: '+ Crown + buildup', Codes: ['D2740', 'D2950', 'N2740'], AutoCodes: [] },
  { Category: 'Restorative', Description: '+ Crown only (no buildup)', Codes: ['D2740', 'N2740'], AutoCodes: [] },
];

test('combo buttons: a crown brings "Add buildup" ticked; unticking leaves it out of Open Dental', async () => {
  let system = '';
  const claude = fakeClaude((kind, req) => { system = req.system; return { draft: { items: [{ proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' }], warnings: [] } }; });
  const t = await startApp({ claude });
  try {
    t.gateway.buttons = CROWN_BUTTONS;
    const id = await makeDraft(t, { who: t.as.doctor });
    assert.match(system, /with D2740: D2950/);
    assert.match(system, /"without"/);
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /name="l\d+\.on" value="1" checked> Add buildup/);
    // Ticked (default): crown, buildup and seat all written.
    const done = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(done.location, /done/);
    assert.ok(t.gateway.procs.some((p) => p.CodeNum === 14 && p.ToothNum === '30'), 'buildup written');

    // Unticked: crown and seat only.
    const before = t.gateway.procs.length;
    const id2 = await makeDraft(t, { who: t.as.doctor });
    page = await t.request('GET', `/draft/${id2}`, t.as.doctor);
    const i = page.text.match(/name="l(\d+)\.on"/)[1];
    const form = editForm(page.text, { action: 'save' });
    form.delete(`l${i}.on`);
    await t.request('POST', `/draft/${id2}`, { ...t.as.doctor, body: form });
    page = await t.request('GET', `/draft/${id2}`, t.as.doctor);
    assert.match(page.text, /name="l\d+\.on" value="1"> Add buildup/, 'stays on the page, unticked, so it can be ticked again');
    assert.match(page.text, /\(left out\)/);
    const f2 = editForm(page.text, { action: 'confirm' });
    await t.request('POST', `/draft/${id2}`, { ...t.as.doctor, body: f2 });
    const added = t.gateway.procs.slice(before).map((p) => p.CodeNum);
    assert.ok(added.includes(1) && added.includes(13));
    assert.ok(!added.includes(14), 'no buildup');
  } finally { await t.close(); }
});

test('combo buttons: "crown only" from the dictation starts unticked; a buildup Claude planned itself becomes the checkbox', async () => {
  let answer = { items: [{ proc_code: 'D2740', tooth: '30', diagnosis: 'Cracked Tooth', without: ['D2950'] }], warnings: [] };
  const claude = fakeClaude(() => ({ draft: answer }));
  const t = await startApp({ claude });
  try {
    t.gateway.buttons = CROWN_BUTTONS;
    let id = await makeDraft(t, { who: t.as.doctor });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /name="l\d+\.on" value="1"> Add buildup/);
    answer = { items: [{ proc_code: 'D2740', tooth: '30', diagnosis: 'Cracked Tooth' }, { proc_code: 'D2950', tooth: '30', diagnosis: 'Cracked Tooth' }], warnings: [] };
    id = await makeDraft(t, { who: t.as.doctor });
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.equal((page.text.match(/> Add buildup<\/label>/g) || []).length, 1, 'one buildup line');
    assert.match(page.text, /value="1" checked> Add buildup/);
  } finally { await t.close(); }
});
