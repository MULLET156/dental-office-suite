'use strict';
// The whole flow with made-up data: pick patient -> dictate -> Draft -> review
// -> Confirm -> write -> read back. Writes happen only after Confirm, only by a
// confirming role, only to allowed patients, and are never signed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp, makeDraft, formState, editForm, fakeGateway, fakeClaude, PLAN_ANSWER } = require('./helpers');

test('patient search finds by last name, "Last, First" and number', async () => {
  const t = await startApp();
  try {
    let r = await t.request('GET', '/?q=Apple', t.as.doctor);
    assert.match(r.text, /Dana Applewood/, 'first name first (DESIGN §5)');
    assert.match(r.text, /Sam [^<]*Sammy[^<]* Applegate/);
    assert.doesNotMatch(r.text, /Applewood, Dana/);
    r = await t.request('GET', `/?q=${encodeURIComponent('Applegate, S')}`, t.as.doctor);
    assert.ok(!r.text.includes('Applewood'));
    r = await t.request('GET', '/?q=8133', t.as.doctor);
    assert.match(r.text, /Rae Testpatient/);
    r = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.match(r.text, /<title>Pt #8133 · Treatment Planner<\/title>/, 'number, not name, in the title');
    assert.doesNotMatch(r.text, /<title>[^<]*Testpatient/);
    assert.match(r.text, /id="dictation"[^>]*autofocus/);
    assert.match(r.text, /Tap here and dictate with Wispr Flow, or type/);
  } finally { await t.close(); }
});

test('assistant drafts; Claude only gets read tools; nothing is written until Confirm', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.assistant });
    assert.equal(t.gateway.writes().length, 0, 'no writes while drafting');
    // Claude's tools: reading and the draft hand-in only.
    const tools = t.claude.requests[0].body.tools.map((x) => x.name).sort();
    assert.deepEqual(tools, ['get_current_chart', 'get_patient', 'get_treatment_plans', 'list_priorities', 'lookup_procedure_code', 'submit_draft']);
    assert.ok(t.claude.requests[0].body.messages[0].content.includes('Crown on thirty'));
    assert.equal(t.claude.requests[0].headers['x-api-key'], 'sk-test-not-real');

    const page = await t.request('GET', `/draft/${id}`, t.as.assistant);
    assert.equal(page.status, 200);
    assert.match(page.text, /value="D2740"/);
    assert.match(page.text, /value="MOD"/, 'surfaces said as "m o d" become MOD');
    assert.match(page.text, /value="502" selected/, 'priority "2" becomes its DefNum');
    assert.ok(!page.text.includes('id="confirm-btn"'), 'assistants get no Confirm button');

    // An assistant trying to confirm anyway.
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.assistant, body: editForm(page.text, { action: 'confirm' }) });
    assert.equal(r.status, 303);
    assert.equal(t.gateway.writes().length, 0, 'assistant cannot write');
    const again = await t.request('GET', `/draft/${id}`, t.as.assistant);
    assert.match(again.text, /Only a doctor, hygienist or owner can Confirm/);

    // The drafts tile shows it for the assistant.
    const tile = (await t.request('GET', '/tiles/drafts', t.as.assistant)).json();
    assert.equal(tile.value, '1');
    assert.equal(tile.label, 'draft waiting for review');
    assert.match(tile.items[0].text, /R\. Testpatient · plan, 2 lines/);
    // names=0 (the office default): no names or initials on Home.
    const calm = (await t.request('GET', '/tiles/drafts', { ...t.as.assistant, headers: { 'X-TDC-Office': 'tz=America/Los_Angeles;names=0' } })).json();
    assert.doesNotMatch(JSON.stringify(calm.items), /Testpatient/);
    assert.match(calm.items[0].text, /plan, 2 lines/);
  } finally { await t.close(); }
});

test('doctor confirms: procedures written with DefNum priority, read back, history records who', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.assistant });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /id="confirm-btn"/);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.equal(r.status, 303, r.text);
    assert.match(r.location, /^\/m\/planner\/done\//);

    const written = t.gateway.procs.filter((p) => p.PatNum === 8133 && p.ProcStatus === 'TP');
    assert.equal(written.length, 2);
    const crown = written.find((p) => p.CodeNum === 1);
    assert.equal(crown.ToothNum, '30');
    assert.equal(crown.Priority, 502, 'priority sent as the definition number');
    const comp = written.find((p) => p.CodeNum === 2);
    assert.equal(comp.Surf, 'MOD');
    assert.equal(comp.ToothNum, '3');

    const done = await t.request('GET', r.location.replace('/m/planner', ''), t.as.doctor);
    assert.match(done.text, /Written to Open Dental/);
    assert.match(done.text, /Read back/);
    assert.match(done.text, /\$1200\.00/);
    assert.match(done.text, /Not signed/);
    // Only the confirming person sees the result page.
    assert.equal((await t.request('GET', r.location.replace('/m/planner', ''), t.as.hygienist)).status, 404);

    // The draft is gone; history records who dictated and who confirmed.
    assert.equal((await t.request('GET', `/draft/${id}`, t.as.doctor)).status, 404);
    const hist = JSON.parse(fs.readFileSync(path.join(t.dir, 'history.json'), 'utf8'));
    assert.equal(hist[0].result, 'written');
    assert.equal(hist[0].dictatedBy.user, 'asst1');
    assert.equal(hist[0].confirmedBy.user, 'drsmith');
    assert.equal(hist[0].lines.length, 2);
    const h = await t.request('GET', '/history', t.as.doctor);
    assert.match(h.text, /Dictated by <strong>Ann Assistant<\/strong> · confirmed by <strong>Dr Smith<\/strong>/);
  } finally { await t.close(); }
});

test('a new named plan is created once and the lines are put on it', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const f = editForm(page.text, { action: 'confirm' });
    f.set('target', 'new'); f.set('heading', 'Phase 2');
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: f });
    assert.match(r.location, /done/);
    const plan = t.gateway.plans.find((p) => p.Heading === 'Phase 2');
    assert.ok(plan);
    assert.equal(t.gateway.attaches.filter((a) => a.TreatPlanNum === plan.TreatPlanNum).length, 2);
    assert.equal(t.gateway.attaches[0].Priority, 502);
  } finally { await t.close(); }
});

test("the practice's real Open Dental: Confirm writes only to PatNum 8133", async () => {
  const t = await startApp({ demoOnly: false, gateway: fakeGateway({ stage: 'live', fake: false, opendental: 'real' }) });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 101 });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /writes go only to the test patient/);
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.equal(t.gateway.writes().length, 0, 'nothing written for PatNum 101');
    assert.match((await t.request('GET', `/draft/${id}`, t.as.doctor)).text, /nothing was written/);

    const ok = await makeDraft(t, { who: t.as.doctor, patNum: 8133 });
    const p2 = await t.request('GET', `/draft/${ok}`, t.as.doctor);
    const r = await t.request('POST', `/draft/${ok}`, { ...t.as.doctor, body: editForm(p2.text, { action: 'confirm' }) });
    assert.match(r.location, /done/);
    assert.ok(t.gateway.writes().length > 0);
    assert.ok(t.gateway.writes().every((w) => !/\/patients/.test(w.path)));
  } finally { await t.close(); }
});

test('the demo Open Dental in the office: Confirm works for any demo patient', async () => {
  const t = await startApp({ demoOnly: false, gateway: fakeGateway({ stage: 'design', fake: false, opendental: 'demo' }) });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 101 });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.ok(!/writes go only to the test patient/.test(page.text));
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(r.location, /done/);
    assert.equal(t.gateway.procs.filter((p) => p.PatNum === 101 && p.ProcStatus === 'TP').length, 2);
  } finally { await t.close(); }
});

test('TDC_DEMO_ONLY=on and the gateway says real: patient pages are off, nothing is read or written', async () => {
  const g = fakeGateway({ stage: 'live', fake: false, opendental: 'real' });
  const t = await startApp({ demoOnly: true, gateway: g });
  try {
    const r = await t.request('GET', '/?q=Apple', t.as.doctor);
    assert.equal(r.status, 503);
    assert.match(r.text, /test setup can never touch real patients/);
    assert.ok(!g.calls.some((c) => c.path.includes('/patients')));
    assert.equal((await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '8133', kind: 'plan', dictation: 'x' } })).status, 503);
    assert.equal(g.writes().length, 0);
  } finally { await t.close(); }
});

test('Open Dental not connected yet ("not-set"): pages say where to connect it', async () => {
  const g = fakeGateway({ stage: 'live', fake: false, opendental: 'not-set' });
  const t = await startApp({ demoOnly: false, gateway: g });
  try {
    const r = await t.request('GET', '/', t.as.doctor);
    assert.equal(r.status, 503);
    assert.match(r.text, /Settings → Connections/);
    g.health.opendental = 'demo';
    await t.app.checkStage();
    assert.equal((await t.request('GET', '/', t.as.doctor)).status, 200);
    // The Open Dental status list moved to Dashboard → Settings → Status (CONTRACT §8, Ryan 2026-12-15).
    assert.equal((await t.request('GET', '/settings', t.as.owner)).status, 200);
  } finally { await t.close(); }
});

test('old gateway (switch-over): TDC_STAGE=design and stage live means real, so pages pause', async () => {
  const g = fakeGateway({ stage: 'live', fake: false });
  const t = await startApp({ gateway: g });
  try {
    const r = await t.request('GET', '/?q=Apple', t.as.doctor);
    assert.equal(r.status, 503);
    assert.match(r.text, /paused/i);
    assert.ok(!g.calls.some((c) => c.path.includes('/patients')));
    assert.equal(t.app.state.paused.length > 0, true);
    // The gateway comes back in the design stage: pages work again after the next check.
    g.health.stage = 'design';
    await t.app.checkStage();
    assert.equal((await t.request('GET', '/?q=Apple', t.as.doctor)).status, 200);
  } finally { await t.close(); }
});

test('a failure part-way keeps written lines, and retry never writes them twice', async () => {
  const g = fakeGateway();
  g.failPlanAfter = 1;
  const t = await startApp({ gateway: g });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Partly written/);
    assert.match(page.text, /Fake failure for the test/);
    assert.equal(g.procs.filter((p) => p.PatNum === 8133 && p.ProcStatus === 'TP').length, 1);
    g.failPlanAfter = Infinity;
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(r.location, /done/);
    assert.equal(g.procs.filter((p) => p.PatNum === 8133 && p.ProcStatus === 'TP').length, 2, 'the first line was not written again');
  } finally { await t.close(); }
});

test('lines with problems block Confirm until fixed', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [{ proc_code: 'D2393', tooth: '3' }, { proc_code: 'D9999' }], warnings: ['Not sure about the surfaces on 3.'] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Needs surfaces/);
    assert.match(page.text, /Needs a diagnosis/);
    assert.match(page.text, /<span class="tdc-ed-need">Needs diagnosis<\/span>/, "easy to spot (Ryan, 2026-12-16)");
    assert.match(page.text, /D9999 is not in the office&#39;s code list/);
    assert.match(page.text, /Not sure about the surfaces on 3/);
    assert.match(page.text, /id="confirm-btn" disabled/);
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.equal(t.gateway.writes().length, 0);
    // Fix: add surfaces, remove the bad line.
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const { ids } = formState(page.text);
    let f = editForm(page.text, { action: `remove:${ids[1].id}` });
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: f });
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    f = editForm(page.text, { action: 'confirm' });
    f.set('l0.surfaces', 'MOD');
    // Still no diagnosis: Confirm writes nothing.
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: f });
    assert.equal(t.gateway.writes().length, 0);
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    f = editForm(page.text, { action: 'confirm' });
    f.set('l0.dxDefNum', '601');
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: f });
    assert.match(r.location, /done/);
    const tp = t.gateway.procs.filter((p) => p.PatNum === 8133 && p.ProcStatus === 'TP');
    assert.equal(tp.length, 1);
    assert.equal(tp[0].Dx, 601, 'the diagnosis is written to Open Dental');
  } finally { await t.close(); }
});

test('someone else changed the draft: no write, newest version shown', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    await t.request('POST', `/draft/${id}`, { ...t.as.hygienist, body: editForm(page.text, { action: 'save' }) });
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.equal(t.gateway.writes().length, 0);
    assert.match((await t.request('GET', `/draft/${id}`, t.as.doctor)).text, /Someone else changed this draft/);
  } finally { await t.close(); }
});

test('the dictation is never stored or logged; discarded drafts are deleted', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, dictation: 'Crown on thirty UNIQUE-DICTATION-WORDS' });
    const files = fs.readdirSync(t.dir).map((f) => fs.readFileSync(path.join(t.dir, f), 'utf8')).join('\n');
    assert.ok(!files.includes('UNIQUE-DICTATION-WORDS'), 'not in data files');
    assert.ok(!t.logs.join('\n').includes('UNIQUE-DICTATION-WORDS'), 'not in logs');
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'discard' }) });
    assert.match(r.location, /discarded=1/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(t.dir, 'drafts.json'), 'utf8'))[id], undefined);
    assert.equal(t.gateway.writes().length, 0);
  } finally { await t.close(); }
});

test('if Claude fails, the dictation stays in the box', async () => {
  const claude = { requests: [], fetch: async () => new Response('{"error":{"type":"overloaded_error"}}', { status: 529 }) };
  const t = await startApp({ claude });
  try {
    const r = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '8133', kind: 'plan', dictation: 'Crown on thirty' } });
    assert.equal(r.status, 422);
    assert.match(r.text, /Claude is busy/);
    assert.match(r.text, />Crown on thirty<\/textarea>/);
  } finally { await t.close(); }
});

test('assistants only see their own drafts; confirmers see all', async () => {
  const t = await startApp({ claude: fakeClaude(() => PLAN_ANSWER) });
  try {
    const mine = await makeDraft(t, { who: t.as.assistant });
    const docs = await makeDraft(t, { who: t.as.doctor });
    assert.equal((await t.request('GET', `/draft/${docs}`, t.as.assistant)).status, 404);
    assert.equal((await t.request('GET', `/draft/${mine}`, t.as.hygienist)).status, 200);
    const tile = (await t.request('GET', '/tiles/drafts', t.as.doctor)).json();
    assert.equal(tile.items[0].text, '1 from others to confirm');
  } finally { await t.close(); }
});

test("today's patients are listed by time; Choose picks the patient", async () => {
  const gateway = require('./helpers').fakeGateway();
  gateway.appointments = [
    { AptNum: 70, PatNum: 8133, AptDateTime: `${require('./helpers').TODAY} 13:30:00`, AptStatus: 'Scheduled', ProcDescript: 'CompEx' },
    { AptNum: 71, PatNum: 101, AptDateTime: `${require('./helpers').TODAY} 08:00:00`, AptStatus: 'Scheduled', ProcDescript: 'NP exam' },
  ];
  const t = await startApp({ gateway });
  try {
    const home = await t.request('GET', '/', t.as.doctor);
    assert.match(home.text, /Today(&#39;|')s patients/);
    assert.ok(home.text.indexOf('08:00') < home.text.indexOf('13:30'));
    assert.match(home.text, /href="\/m\/planner\/\?pat=8133"/);
  } finally { await t.close(); }
});

test('Previous day / Next day: tomorrow\'s patients, 30 days back and 14 ahead (Ryan, 2026-12-16)', async () => {
  const H = require('./helpers');
  const gateway = H.fakeGateway();
  gateway.appointments = [
    { AptNum: 72, PatNum: 8133, AptDateTime: '2026-11-17 09:00:00', AptStatus: 'Scheduled', ProcDescript: 'Crown prep' },
  ];
  const t = await startApp({ gateway });
  try {
    let home = await t.request('GET', '/', t.as.doctor);
    assert.match(home.text, /href="\/m\/planner\/\?day=2026-11-17#today" rel="next" aria-label="Next day">Next ›/);
    assert.match(home.text, /<nav class="tdc-datebar"/, 'the shared date bar (DESIGN §5, 2026-12-22)');
    assert.match(home.text, /href="\/m\/planner\/\?day=2026-11-15#today" rel="prev" aria-label="Previous day">‹ Prev/);
    assert.doesNotMatch(home.text, /Crown prep/, 'today has no appointments');
    home = await t.request('GET', '/?day=2026-11-17', t.as.doctor);
    assert.match(home.text, /Patients on Tue, Nov 17/);
    assert.match(home.text, /Crown prep/);
    assert.match(home.text, /class="tdc-btn tdc-btn-primary" href="\/m\/planner\/#today">Today</);
    home = await t.request('GET', '/?day=2026-11-30', t.as.doctor);
    assert.match(home.text, /aria-disabled="true">Next ›/, '14 days ahead is the end');
    home = await t.request('GET', '/?day=2027-01-30', t.as.doctor);
    assert.match(home.text, /Today(&#39;|')s patients/, 'too far: back to today');
  } finally { await t.close(); }
});

test('order and visits: Claude suggests visits and reasons; a new plan carries the summary and visits in its note', async () => {
  const claude = require('./helpers').fakeClaude(() => ({ draft: {
    plan_heading: 'Comprehensive plan',
    summary: 'Cracked tooth #30 and caries #3. Crown first, then the filling.',
    items: [
      { proc_code: 'D2740', tooth: '30', priority: '1', diagnosis: 'Cracked Tooth', visit: 1, reason: 'cracked MO cusp' },
      { proc_code: 'D2393', tooth: '3', surfaces: 'MOD', priority: '2', diagnosis: 'Caries', visit: 2, reason: 'MOD caries' },
    ],
    warnings: [],
  } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /name="l0\.visit"[^>]*value="1"/);
    assert.match(page.text, /cracked MO cusp/);
    assert.match(page.text, /Crown first, then the filling/);
    const f = editForm(page.text, { action: 'confirm' });
    f.set('target', 'new'); f.set('heading', 'Comprehensive plan');
    f.set('summary', 'Cracked tooth #30 and caries #3. Crown first, then the filling. Patient chose to start next week.');
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: f });
    assert.match(r.location, /done/);
    const plan = t.gateway.plans.find((p) => p.Heading === 'Comprehensive plan');
    assert.match(plan.Note, /Patient chose to start next week/, 'the edited summary');
    assert.match(plan.Note, /Suggested visits:\nVisit 1: D2740 #30 \(cracked MO cusp\)\nVisit 2: D2393 #3 MOD \(MOD caries\)/);
  } finally { await t.close(); }
});

test('priority from what was said: "two", "Priority 2", "phase two" and "P2" all mean the office priority "2"', () => {
  const { matchPriority } = require('../lib/drafting');
  const pri = [{ defNum: 1, name: '1' }, { defNum: 2, name: '2' }, { defNum: 9, name: 'Urgent' }, { defNum: 10, name: '10' }];
  for (const said of ['2', 'two', 'Priority 2', 'priority two', 'Phase two', 'P2', 'second']) assert.equal(matchPriority(pri, said)?.defNum, 2, said);
  assert.equal(matchPriority(pri, 'urgent').defNum, 9);
  assert.equal(matchPriority(pri, 'ten').defNum, 10);
  assert.equal(matchPriority(pri, 'soon'), null);
  assert.equal(matchPriority(pri, ''), null);
});

test('Option B is kept as a Saved plan, off the chart; Undo takes the Confirm back out within 10 minutes', async () => {
  const claude = require('./helpers').fakeClaude(() => ({ draft: {
    option_b_heading: 'Option B - Crown',
    items: [
      { proc_code: 'D2393', tooth: '3', surfaces: 'MOD', priority: '1', diagnosis: 'Caries' },
      { proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth', option: 'B' },
    ],
    warnings: [],
  } }));
  const t = await startApp({ claude });
  try {
    const before = t.gateway.procs.length;
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /<option value="B" selected>Option B \(saved plan\)<\/option>/);
    assert.match(page.text, /name="optionBHeading" value="Option B - Crown"/);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(r.location, /done/);
    // Only Option A is on the chart; Option B is a Saved plan with its line and fee; the temporary plan is gone.
    const added = t.gateway.procs.slice(before);
    assert.deepEqual(added.map((p) => p.ToothNum), ['3']);
    const saved = t.gateway.plans.find((p) => p.TPStatus === 'Saved');
    assert.equal(saved.Heading, 'Option B - Crown');
    assert.deepEqual(t.gateway.proctps.filter((x) => x.TreatPlanNum === saved.TreatPlanNum).map((x) => [x.ProcCode, x.ToothNumTP]), [['D2740', '30']]);
    assert.ok(!t.gateway.plans.some((p) => p.TPStatus === 'Inactive' && p.Heading === 'Option B - Crown'));
    const done = await t.request('GET', r.location.replace(/^.*\/done\//, '/done/'), t.as.doctor);
    assert.match(done.text, /Option B - Crown · Saved plan #/);
    assert.match(done.text, /Saved plan, not on the chart/);
    assert.match(done.text, /action="[^"]*\/undo"/);
    // Undo: the planned filling and the Saved plan go; History says so.
    const f = new URLSearchParams({ draftId: id });
    const u = await t.request('POST', '/undo', { ...t.as.doctor, body: f });
    assert.equal(u.status, 200);
    assert.match(u.text, /Plan taken back out/);
    assert.equal(t.gateway.procs.length, before);
    assert.ok(!t.gateway.plans.some((p) => p.TreatPlanNum === saved.TreatPlanNum));
    const hist = await t.request('GET', '/history', t.as.doctor);
    assert.match(hist.text, /Undone/);
    // Twice is refused; so is someone else (not the owner).
    assert.equal((await t.request('POST', '/undo', { ...t.as.doctor, body: f })).status, 409);
  } finally { await t.close(); }
});

test('#179: "priority two" said once but left off by Claude is used for every line; several different priorities leave Claude\'s answer', async () => {
  const { saidPriority } = require('../lib/drafting');
  const pri = [{ defNum: 501, name: '1' }, { defNum: 502, name: '2' }, { defNum: 504, name: 'Urgent' }];
  assert.equal(saidPriority('Crown on thirty, cracked tooth, priority two.', pri).defNum, 502);
  assert.equal(saidPriority('Phase 1 crown on 30', pri).defNum, 501);
  assert.equal(saidPriority('crown on 30 priority one, filling on 3 priority two', pri), null);
  assert.equal(saidPriority('crown on 30', pri), null);
  const claude = fakeClaude(() => ({ draft: { items: [{ proc_code: 'D2740', tooth: '30', diagnosis: 'Cracked Tooth' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, dictation: 'Crown on thirty, cracked tooth, priority two.' });
    const d = JSON.parse(require('node:fs').readFileSync(require('node:path').join(t.dir, 'drafts.json'), 'utf8'))[id];
    assert.equal(d.plan.items.find((l) => l.procCode === 'D2740').priorityDefNum, 502);
  } finally { await t.close(); }
});

test('#179: an extra Treatment Planner can\'t find in the code list is left out with a warning, so Confirm isn\'t blocked', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [{ proc_code: 'D2740', tooth: '30', diagnosis: 'Cracked Tooth' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    t.gateway.buttons = [{ Category: 'Crowns', Description: '+ Crown + buildup', Codes: ['D2740', 'D2950', 'N2740'], AutoCodes: [] }];
    // As in the office (opendental-claude#129): the seat code is past what the planner key can read.
    t.gateway.codes = t.gateway.codes.filter((c) => c.ProcCode !== 'N2740');
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Add buildup/, 'the buildup (found) is still added');
    assert.match(page.text, /N2740 \(added with D2740\) isn.{1,6}t in the office.{1,6}s code list/);
    assert.doesNotMatch(page.text, /value="N2740"/, 'no N2740 line');
    assert.doesNotMatch(page.text, /Fix \d+ line/, 'nothing blocks Confirm');
  } finally { await t.close(); }
});

test('notes are in Smart Notes now (2026-12-13): Draft always makes a plan; an old note draft can only be discarded', async () => {
  const t = await startApp();
  try {
    const home = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.doesNotMatch(home.text, /data-kind="note"/, 'no Plan / Note switch');
    assert.match(home.text, /href="\/m\/notes\/\?pat=8133"/, 'points to Smart Notes for the same patient');
    // A form that still asks for a note gets a plan.
    const r = await t.request('POST', '/draft', { ...t.as.doctor, body: new URLSearchParams({ pat: '8133', kind: 'note', dictation: 'Crown on thirty.' }) });
    const id = r.location.split('/').pop();
    const fs = require('node:fs'); const path = require('node:path');
    const file = path.join(t.dir, 'drafts.json');
    const all = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(all[id].kind, 'plan');
    // A note draft saved before the change (made-up text): shown with the Smart Notes link; Confirm refuses; Discard works.
    t.store.saveDraft({ ...all[id], id: 'oldnote1', kind: 'note', plan: undefined, note: { type: 'group', text: 'Made-up old note.', procNums: null } });
    const page = await t.request('GET', '/draft/oldnote1', t.as.doctor);
    assert.equal(page.status, 200);
    assert.match(page.text, /Notes are in Smart Notes now/);
    assert.match(page.text, /href="\/m\/notes\/\?pat=8133"/);
    const before = t.gateway.writes().length;
    await t.request('POST', '/draft/oldnote1', { ...t.as.doctor, body: new URLSearchParams({ action: 'confirm', version: String(all[id].version) }) });
    assert.equal(t.gateway.writes().length, before, 'nothing written');
    const gone = await t.request('POST', '/draft/oldnote1', { ...t.as.doctor, body: new URLSearchParams({ action: 'discard', version: String(t.store.getDraft('oldnote1').version) }) });
    assert.match(gone.location || '', /discarded/);
  } finally { await t.close(); }
});

test('exam note (2026-12-13): findings, diagnosis and treatment tooth by tooth; seat codes and unticked extras left out', () => {
  const { build } = require('../public/examnote');
  const text = build([
    { kind: 'finding', code: '15105', descript: 'Caries/decay', tooth: '4', surfaces: 'DO' },
    { kind: 'plan', code: 'D2740', descript: 'crown - porcelain/ceramic', tooth: '30', priority: '2', dx: 'Cracked Tooth', reason: 'fractured MO cusp', visit: 1 },
    { kind: 'plan', code: 'D2950', descript: 'core buildup', tooth: '30', priority: '2', dx: 'Cracked Tooth', visit: 1 },
    { kind: 'plan', code: 'N2740', descript: 'Crown Seat', tooth: '30', seat: true },
    { kind: 'plan', code: 'D2393', descript: 'composite', tooth: '4', surfaces: 'DO', dx: 'Caries', off: true },
    { kind: 'plan', code: 'D6010', descript: 'implant', tooth: '30', dx: 'Cracked Tooth', optionB: true },
  ], { summary: 'Crown or implant on 30; patient chose the crown.' });
  // Ryan, 2026-12-16: tooth by tooth, like the draft.
  assert.match(text, /^#4\n- Findings: Caries\/decay DO/);
  assert.match(text, /#30\n- Diagnosis: Cracked Tooth\n- Treatment: D2740 crown - porcelain\/ceramic \(priority 2, visit 1\); D2950 core buildup \(priority 2, visit 1\)\n- Why: fractured MO cusp/);
  assert.ok(text.indexOf('#4\n') < text.indexOf('#30\n'), 'teeth in number order');
  assert.doesNotMatch(text, /N2740|D2393/);
  assert.match(text, /Option B \(offered, saved plan\):\n#30\n- Diagnosis: Cracked Tooth\n- Treatment: D6010 implant/);
  // Existing work on that tooth, with its date (made-up).
  assert.match(build([{ kind: 'plan', code: 'D2740', descript: 'crown', tooth: '30', dx: 'Caries' }], { existing: { 30: ['Resin two surfaces MO (Mar 3, 2024)'] } }), /^#30\n- Existing: Resin two surfaces MO \(Mar 3, 2024\)\n- Diagnosis: Caries/);
  assert.match(text, /Discussed: Crown or implant on 30/);
  assert.equal(build([]), '');
  assert.match(build([{ kind: 'plan', code: 'D0274', descript: 'bitewings' }]), /^Mouth\n- Diagnosis: not chosen yet/);
});

test('exam note panel sits beside the plan draft, with Copy and a link to Smart Notes for the same patient', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /class="tdc-plan-split"/);
    assert.match(page.text, /<pre class="tdc-examnote-text" id="exam-note"[^>]*>#3\n- Diagnosis: Caries\n- Treatment: D2393/);
    assert.match(page.text, /#30\n- Existing: [^\n]*\(Nov 16, 2026\)/, "existing work on the tooth, with its date (made-up)");
    assert.match(page.text, /href="\/m\/notes\/\?pat=8133" target="_blank" rel="noopener">Open Smart Notes/);
    assert.match(page.text, /<script src="\/m\/planner\/static\/examnote\.js\?v=\d+\.\d+\.\d+" defer><\/script>/, "versioned, so browsers fetch each new version");
    assert.match(page.text, /data-note="\{&quot;kind&quot;:&quot;plan&quot;/);
    const js = await t.request('GET', '/static/examnote.js', t.as.doctor);
    assert.equal(js.status, 200);
    assert.doesNotMatch(page.text, /<title>[^<]*Testpatient/);
  } finally { await t.close(); }
});

test('a list Claude hands in as one JSON string is read as the list (seen with the real API, 2026-12-13)', async () => {
  const claude = fakeClaude(() => ({ draft: { items: JSON.stringify([{ proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' }]), warnings: '[]' } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const d = t.store.getDraft(id);
    assert.equal(d.plan.items.find((l) => l.procCode === 'D2740')?.priorityDefNum, 502);
  } finally { await t.close(); }
});

test('exam note at Confirm (Ryan, 2026-12-13): added to the end of the Active plan note, keeping what was there; never twice; Undo takes it back off', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [{ proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth', reason: 'fractured MO cusp' }], findings: [{ proc_code: '15105', tooth: '3', surfaces: 'MOD' }], summary: 'Made-up summary.', warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const active = t.gateway.plans.find((p) => p.PatNum === 8133 && p.TPStatus === 'Active');
    const before = active.Note;
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(r.location, /done/);
    assert.ok(active.Note.startsWith(`${before}\n\nExam note (Treatment Planner, `), 'what was there is kept, the exam note follows');
    assert.match(active.Note, /#3\n- Findings: Caries\/decay MOD/);
    assert.match(active.Note, /#30\n(- Existing: [^\n]*\n)?- Diagnosis: Cracked Tooth\n- Treatment: D2740 crown - porcelain\/ceramic \(priority 2, visit 2\)/, "no visit said: from priority 2");
    assert.doesNotMatch(active.Note, /Testpatient|Rae/, 'no patient name');
    const done = await t.request('GET', r.location.replace(/^.*\/done\//, '/done/'), t.as.doctor);
    assert.match(done.text, /Added to the end of the Active plan.{1,6}s note in Open Dental/);
    // History has no note text, only the plan number and a fingerprint.
    const hist = JSON.stringify(t.store.listHistory({ limit: 5 }));
    assert.doesNotMatch(hist, /Cracked Tooth \(fractured|Made-up note/);
    assert.match(hist, /"examNote":\{"planNum":2,"hash":"[0-9a-f]{24}"/);
    // Undo: the exam note comes off the end; the earlier note stays exactly.
    const u = await t.request('POST', '/undo', { ...t.as.doctor, body: new URLSearchParams({ draftId: id }) });
    assert.equal(u.status, 200);
    assert.match(u.text, /Taken off the end of the plan note/);
    assert.equal(active.Note, before);
  } finally { await t.close(); }
});

test('exam note: an empty Active plan note gets just the exam note; someone editing the note afterwards means Undo leaves it', async () => {
  const t = await startApp();
  try {
    const active = t.gateway.plans.find((p) => p.PatNum === 8133 && p.TPStatus === 'Active');
    active.Note = '';
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'confirm' }) });
    assert.match(active.Note, /^Exam note \(Treatment Planner, /);
    active.Note += '\nMade-up line someone typed after.';
    const u = await t.request('POST', '/undo', { ...t.as.doctor, body: new URLSearchParams({ draftId: id }) });
    assert.match(u.text, /the plan note was changed since/);
    assert.match(active.Note, /Made-up line someone typed after/);
  } finally { await t.close(); }
});

test('New dictation: the patient search comes before today\'s patients (Ryan, 2026-12-14)', async () => {
  const t = await startApp();
  try {
    const r = await t.request('GET', '/', t.as.doctor);
    const find = r.text.indexOf('class="tdc-find"');
    const today = r.text.indexOf('id="today"');
    assert.ok(find > 0 && today > 0, 'both on the page');
    assert.ok(find < today, 'search first');
  } finally { await t.close(); }
});

test('draft by tooth (Ryan, 2026-12-14): tooth number, then Existing (blue), Findings (black), Treatment (red); values are tap-to-change text', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' },
    { proc_code: 'D0274', priority: '2', diagnosis: 'Caries' },
  ], findings: [{ proc_code: '15105', tooth: '30', surfaces: 'D' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const i30 = page.text.indexOf('<div class="tdc-tooth-num">#30</div>');
    const iMouth = page.text.indexOf('<div class="tdc-tooth-num">Mouth</div>');
    assert.ok(i30 > 0 && iMouth > i30, 'teeth first, then Mouth');
    const block = page.text.slice(i30, iMouth);
    const ex = block.indexOf('tdc-tx-existing"'), fi = block.indexOf('tdc-tx-finding"'), tx = block.indexOf('tdc-tx-plan"');
    assert.ok(ex > 0 && fi > ex && tx > fi, 'Existing, then Findings, then Treatment');
    assert.match(block.slice(ex, fi), /Existing<\/span><div class="tdc-tx-list">[^<]*\([A-Z][a-z]{2} \d{1,2}, \d{4}\)/, 'the work already on #30 (made-up), with its date');
    // A tooth with nothing charted has no Existing line (Ryan, 2026-12-16).
    assert.ok(!/nothing charted/.test(page.text));
    assert.match(block.slice(tx), /<b class="tdc-mono">D2740<\/b>/);
    assert.match(block.slice(tx), />Priority 2<\/button>/, 'priority as words');
    assert.match(block.slice(tx), />Cracked Tooth<\/button>/, 'diagnosis as words');
    // Ryan, 2026-12-15: the tooth is the block's number, so its field isn't shown again (it's under ⋯).
    assert.match(block, /<span class="tdc-ed" data-more hidden><button[^>]*aria-label="Change tooth"/);
    assert.doesNotMatch(block, /<details/, 'no big Edit box');
    assert.match(block, /name="l\d+\.procCode" value="D2740"/, 'fields still there for editing and Confirm');
  } finally { await t.close(); }
});

test('a list Claude hands in as text that can\'t be read: Claude is asked once more, and the second answer is used', async () => {
  let n = 0;
  const claude = fakeClaude(() => (++n === 1
    ? { draft: { items: '<item>D2740 on 30</item>', warnings: [] } }
    : { draft: { items: [{ proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    assert.equal(n, 2, 'asked twice');
    assert.ok(t.store.getDraft(id).plan.items.some((l) => l.procCode === 'D2740'));
    const { readLists } = require('../lib/drafting');
    const a = { items: 'Here you go: [{"proc_code":"D2950"}] done', warnings: 'one warning' };
    assert.equal(readLists(a, ['items', 'warnings']), true);
    assert.deepEqual(a.items, [{ proc_code: 'D2950' }]);
    assert.deepEqual(a.warnings, ['one warning']);
  } finally { await t.close(); }
});

test('no procedures and no findings back from Claude for a real dictation: asked once more', async () => {
  let n = 0;
  const claude = fakeClaude(() => (++n === 1
    ? { draft: { summary: 'Crown on 30.', warnings: [] } }
    : { draft: { items: [{ proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    assert.equal(n, 2);
    assert.ok(t.store.getDraft(id).plan.items.some((l) => l.procCode === 'D2740'));
  } finally { await t.close(); }
});

test('front-tooth surfaces F and I are written as B and O, as Open Dental\'s API wants (Ryan, 2026-12-16)', async () => {
  const H = require('./helpers');
  const claude = H.fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D2392', tooth: '8', surfaces: 'MI', priority: '2', diagnosis: 'Caries' },
  ], findings: [{ proc_code: '15105', tooth: '28', surfaces: 'F' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await H.makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, />MI<\/button>/, 'the page still shows I');
    const done = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: H.editForm(page.text, { action: 'confirm' }) });
    assert.match(done.location, /done/);
    const mine = t.gateway.procs.filter((p) => p.PatNum === 8133 && ['8', '28'].includes(String(p.ToothNum)));
    assert.deepEqual(mine.map((p) => `${p.ToothNum} ${p.Surf}`).sort(), ['28 B', '8 MI']);
    const r = await t.request('GET', done.location, t.as.doctor);
    assert.doesNotMatch(r.text, /Partly written|requires a Surf/);
  } finally { await t.close(); }
});

test('Go to patient search and the patient menu marks (CONTRACT §4 patients, 2026-12-22)', async () => {
  const H = require('./helpers');
  const gateway = H.fakeGateway();
  const t = await startApp({ gateway });
  try {
    const man = await t.request('GET', '/manifest.json');
    const m = JSON.parse(man.text);
    assert.equal(m.patients.open, '/?pat={patnum}');
    assert.equal(m.patients.search, '/patient-search');
    const one = await t.request('GET', '/patient-search?q=a', t.as.doctor);
    assert.deepEqual(JSON.parse(one.text), { patients: [] }, 'one letter asks nothing');
    const r = await t.request('GET', '/patient-search?q=8133', t.as.doctor);
    const body = JSON.parse(r.text);
    assert.ok(Array.isArray(body.patients));
    for (const p of body.patients) {
      assert.match(String(p.patNum), /^\d+$/);
      assert.ok(!/,/.test(p.name), 'names as "J. Smith", never "Smith, J."');
    }
  } finally { await t.close(); }
});
