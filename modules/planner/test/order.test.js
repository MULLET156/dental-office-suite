'use strict';
// Order of treatment (Ryan, 2026-12-15). Made-up lines only.
const test = require('node:test');
const assert = require('node:assert');
const { groups, applyOrder, suggest, applySuggestion } = require('../lib/order');
const { startApp, makeDraft, fakeClaude, editForm } = require('./helpers');

const PRI = [{ name: '1', defNum: 101 }, { name: '2', defNum: 102 }, { name: '3', defNum: 103 }];
const DX = [{ name: 'Caries', defNum: 201 }, { name: 'Cracked Tooth', defNum: 202 }, { name: 'Abscess', defNum: 203 }];
let n = 0;
const L = (o) => ({ id: `x${++n}`, kind: 'plan', procCode: 'D2391', tooth: '', surfaces: '', toothRange: '', visit: 0, priorityDefNum: 0, dxDefNum: 201, ...o });

test('a crown, its buildup and seat code move as one group', () => {
  const items = [L({ procCode: 'D2740', tooth: '30', visit: 1 }), L({ procCode: 'D2950', tooth: '30', visit: 1, optional: true, bundleOf: 'D2740' }), L({ procCode: 'N2740', tooth: '30', visit: 1, bundleOf: 'D2740' }), L({ procCode: 'D2391', tooth: '3', surfaces: 'O', visit: 2 })];
  const gs = groups(items);
  assert.equal(gs.length, 2);
  assert.equal(gs[0].ids.length, 3);
});

test('dragging: dividers make visits, empty visits close up, visit sets the priority', () => {
  const a = L({ tooth: '3', visit: 1 }); const b = L({ tooth: '14', visit: 2 }); const c = L({ tooth: '19', visit: 3 });
  const f = { ...L({ tooth: '3' }), kind: 'finding' };
  const plan = { items: [f, a, b, c] };
  applyOrder(plan, ['visit-1', c.id, 'visit-2', 'visit-3', a.id, b.id], PRI);
  assert.deepEqual([c.visit, a.visit, b.visit], [1, 2, 2]);
  assert.deepEqual([c.priorityDefNum, a.priorityDefNum, b.priorityDefNum], [101, 102, 102]);
  assert.deepEqual(plan.items.map((l) => l.id), [f.id, c.id, a.id, b.id], 'finding kept, lines in the new order');
  assert.equal(f.visit, 0, 'findings take no part');
});

test('visits past the office priority list get the last priority', () => {
  const ls = [1, 2, 3, 4].map((v) => L({ tooth: String(v + 1), visit: v }));
  const plan = { items: ls };
  applyOrder(plan, ls.flatMap((l) => ['visit', l.id]), PRI);
  assert.deepEqual(ls.map((l) => l.priorityDefNum), [101, 102, 103, 103]);
});

test('Suggest order: chief complaint and its neighbour first, then the deepest quadrant, anterior together', () => {
  const s1 = L({ tooth: '3', surfaces: 'O' });                 // q1, shallow
  const s2 = L({ tooth: '2', surfaces: 'MOD' });               // q1, deep
  const crown = L({ procCode: 'D2740', tooth: '19' });         // q3, crown (deepest)
  const ant1 = L({ procCode: 'D2331', tooth: '8', surfaces: 'MI' });
  const ant2 = L({ procCode: 'D2330', tooth: '9', surfaces: 'M' });
  const cc = L({ procCode: 'D2740', tooth: '30', dxDefNum: 202 });
  const neighbour = L({ tooth: '31', surfaces: 'O' });
  const bw = L({ procCode: 'D0274' });
  const srp = L({ procCode: 'D4341', toothRange: '1,2,3,4,5,6,7,8' });
  const whiten = L({ procCode: 'D9972' });
  const out = suggest([s1, s2, crown, ant1, ant2, cc, neighbour, bw, srp, whiten], { diagnoses: DX, chief: ['30'] });
  const v = new Map(out.map(([l, x]) => [l, x]));
  assert.equal(v.get(cc), 1); assert.equal(v.get(neighbour), 1, 'neighbouring tooth joins'); assert.equal(v.get(bw), 1, 'mouth-wide diagnostics first');
  assert.equal(v.get(srp), 2, 'perio next');
  assert.equal(v.get(crown), 3, 'deepest area first');
  assert.equal(v.get(s1), v.get(s2), 'one quadrant, one visit');
  assert.equal(v.get(ant1), v.get(ant2), 'anterior together');
  assert.ok(v.get(s2) > v.get(crown) && v.get(ant1) > v.get(crown));
  assert.equal(v.get(whiten), Math.max(...v.values()), 'elective last');
  const plan = { items: [s1, s2, crown, ant1, ant2, cc, neighbour, bw, srp, whiten] };
  applySuggestion(plan, PRI, { diagnoses: DX, chief: ['30'] });
  assert.equal(cc.priorityDefNum, 101);
  assert.equal(whiten.priorityDefNum, 103);
});

test('draft page: Order of treatment list, Suggest order and dragging save visits and priorities', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D2740', tooth: '30', priority: '1', diagnosis: 'Caries', visit: 1 },
    { proc_code: 'D2391', tooth: '3', surfaces: 'O', priority: '2', diagnosis: 'Caries', visit: 2 },
  ], findings: [], chief_complaint_teeth: ['3'], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    assert.deepEqual(t.store.getDraft(id).plan.chiefTeeth, ['3']);
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /<ol class="tdc-order-list" id="order-list" data-tdc-sortable>/);
    assert.match(page.text, /data-tdc-sort="visit-1"/);
    assert.match(page.text, /value="suggest-order"/);
    // Suggest order: the chief complaint (#3) moves to visit 1.
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'suggest-order' }) });
    let d = t.store.getDraft(id);
    const on3 = d.plan.items.find((l) => l.tooth === '3');
    const on30 = d.plan.items.find((l) => l.tooth === '30' && l.procCode === 'D2740');
    assert.equal(on3.visit, 1);
    assert.equal(on30.visit, 2);
    // Drag #30 back above #3.
    const page2 = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const g30 = d.plan.items.filter((l) => l.tooth === '30').map((l) => l.id).join('+');
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page2.text, { action: 'order', order: ['visit-1', g30, 'visit-2', on3.id].join(',') }) });
    d = t.store.getDraft(id);
    assert.equal(d.plan.items.find((l) => l.tooth === '3').visit, 2);
    assert.equal(d.plan.items.find((l) => l.tooth === '30' && l.procCode === 'D2740').visit, 1);
  } finally { await t.close(); }
});

test('visits use only the numbered priorities ("Declined" never), and no visits = from the priorities (Ryan, 2026-12-17)', () => {
  const { priorityFor, fillVisits } = require('../lib/order');
  const office = [{ name: '1', defNum: 101 }, { name: '2', defNum: 102 }, { name: 'Declined', defNum: 150 }, { name: '3', defNum: 103 }, { name: 'Watch', defNum: 151 }];
  assert.deepEqual([1, 2, 3, 4, 9].map((v) => priorityFor(v, office).name), ['1', '2', '3', '3', '3']);
  assert.equal(priorityFor(1, [{ name: 'Declined', defNum: 1 }]), null, 'no numbered priorities: none set');
  const a = L({ tooth: '30', priorityDefNum: 101 }); const b = L({ tooth: '14', priorityDefNum: 103 }); const c = L({ tooth: '19', priorityDefNum: 150 });
  fillVisits([a, b, c], office);
  assert.deepEqual([a.visit, b.visit, c.visit], [1, 3, 0]);
});

test('fees: each line, each visit and the plan, from the patient\'s fee schedule; none when fees can\'t be read (Ryan, 2026-12-23)', async () => {
  const H = require('./helpers');
  const gateway = H.fakeGateway();
  gateway.patients.find((p) => p.PatNum === 8133).FeeSched = 53;
  const codes = Object.fromEntries(gateway.codes.map((c) => [c.ProcCode, c.CodeNum]));
  gateway.fees = [['D2740', 1572], ['D2950', 378], ['D2391', 262], ['N2740', 0]].filter(([c]) => codes[c]).map(([c, a], i) => ({ FeeNum: 1 + i, FeeSched: 53, CodeNum: codes[c], Amount: a, ProvNum: 0, ClinicNum: 0 }));
  const claude = fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D2740', tooth: '30', priority: '1', diagnosis: 'Cracked Tooth', visit: 1 },
    { proc_code: 'D2391', tooth: '19', surfaces: 'O', priority: '2', diagnosis: 'Caries', visit: 2 },
  ], findings: [], warnings: [] } }));
  const t = await startApp({ claude, gateway });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /<span class="tdc-ln-fee"[^>]*>\$1,572<\/span>/);
    assert.match(page.text, /Visit 1<\/span><span class="tdc-muted">Priority 1<\/span><span class="tdc-ord-fee">\$1,572<\/span>/);
    assert.match(page.text, /Visit 2<\/span><span class="tdc-muted">Priority 2<\/span><span class="tdc-ord-fee">\$262<\/span>/);
    assert.match(page.text, /<b>Plan \$1,834<\/b>/);
    assert.match(page.text, /Fees from the patient&#39;s fee schedule, before insurance\./);
  } finally { await t.close(); }
  // The gateway refuses fee reads (as it does until opendental-claude #162): no fees shown, nothing breaks.
  gateway.fees = null;
  const t2 = await startApp({ claude, gateway });
  try {
    const id2 = await makeDraft(t2, { who: t2.as.doctor });
    const page2 = await t2.request('GET', `/draft/${id2}`, t2.as.doctor);
    assert.equal(page2.status, 200);
    assert.doesNotMatch(page2.text, /tdc-ln-fee|Plan \$|tdc-ord-fee/, 'fees can\'t be read: none shown');
  } finally { await t2.close(); }
});

test('the office connection (createSwitchableOd) passes on every call the plain one has (0.24.0 broke on planFees)', () => {
  const { createOd, createSwitchableOd } = require('../lib/od');
  const plain = createOd({ url: 'http://127.0.0.1:1', key: 'k', fetch: async () => { throw new Error('no'); } });
  const sw = createSwitchableOd({ getUrl: () => 'http://127.0.0.1:1', getKey: () => 'k', fetch: async () => { throw new Error('no'); } });
  const skip = new Set(['client']);
  for (const name of Object.keys(plain)) if (typeof plain[name] === 'function' && !skip.has(name)) assert.equal(typeof sw[name], 'function', name);
});
