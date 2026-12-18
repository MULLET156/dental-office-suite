'use strict';
// Predict and one tap (Ryan, 2026-12-16). Made-up data only.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/predict');
const { startApp, makeDraft, fakeClaude, editForm } = require('./helpers');

test('the composite code follows the surfaces and front/back, like Open Dental auto codes', () => {
  assert.equal(P.autoCode('D2391', 'MOD', '30'), 'D2393');
  assert.equal(P.autoCode('D2393', 'MI', '8'), 'D2331', 'front tooth: anterior code, I counts like O');
  assert.equal(P.autoCode('D2392', 'MODBL', '3'), 'D2394');
  assert.equal(P.autoCode('D2391', 'OV', '19'), 'D2391', 'V (class 5) is not counted');
  assert.equal(P.autoCode('D2740', 'MO', '30'), 'D2740', 'other codes stay');
  assert.deepEqual(['3', '8', '14', '19', '24', '30'].map(P.archOf), ['U', 'U', 'U', 'L', 'L', 'L']);
  assert.deepEqual(['3', '14', '19', '30'].map(P.quadOf), ['UR', 'UL', 'LL', 'LR']);
  assert.deepEqual(P.surfacesFor('8'), ['M', 'I', 'D', 'F', 'L', 'V']);
  const dx = [{ name: 'Caries', defNum: 1 }, { name: 'Cracked Tooth', defNum: 2 }, { name: 'Necrotic', defNum: 3 }, { name: 'Irrevers. Pulp.', defNum: 4 }, { name: 'Recurrent (Car)', defNum: 5 }];
  assert.equal(P.suggestDx('D2392', ['Caries/decay'], dx).sure.name, 'Caries');
  assert.equal(P.suggestDx('D2740', [], dx).sure, null, 'no finding: only offered, not filled in');
  assert.deepEqual(P.suggestDx('D3330', [], dx).list.map((d) => d.name), ['Irrevers. Pulp.', 'Necrotic']);
});

test('the draft fills in what it can and marks it; Looks right and edits take the mark off', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D2391', tooth: '3', priority: '2', diagnosis: '' },          // surfaces from the finding, code follows
    { proc_code: 'D2740', tooth: '30', surfaces: 'MO', priority: '2', diagnosis: 'Cracked Tooth' }, // whole-tooth: no surfaces
    { proc_code: 'D2393', tooth: '8', surfaces: 'MI', priority: '2', diagnosis: 'Caries' },        // front tooth: anterior code
    { proc_code: 'D5110', tooth: '3', priority: '3', diagnosis: '' },          // denture: Max from the tooth
  ], findings: [{ proc_code: '15105', tooth: '3', surfaces: 'MO' }], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    let d = t.store.getDraft(id);
    const fill = d.plan.items.find((l) => l.tooth === '3' && l.kind !== 'finding' && /^D23/.test(l.procCode));
    assert.equal(fill.surfaces, 'MO');
    assert.equal(fill.procCode, 'D2392', 'two surfaces: the two-surface code');
    assert.deepEqual(Object.keys(fill.guessed).sort(), ['code', 'dx', 'surfaces']);
    assert.equal(fill.dxDefNum, 601, 'Caries, from the decay found on #3');
    assert.equal(d.plan.items.find((l) => l.procCode === 'D2740').surfaces, '', 'crowns take no surfaces');
    assert.equal(d.plan.items.find((l) => l.tooth === '8').procCode, 'D2331');
    const partial = d.plan.items.find((l) => l.procCode === 'D5110');
    assert.equal(partial.area, 'U');
    assert.equal(partial.tooth, '');
    assert.deepEqual(partial.problems.filter((p) => !/diagnosis/i.test(p)), [], 'Max/Mand can be written (core 0.49.0)');

    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /class="tdc-ed is-guess tdc-ed-bubbles"/, 'surfaces marked as filled in');
    assert.match(page.text, /data-bubbles="multi" data-field="l\d+\.surfaces"><button type="button" class="tdc-bubble" data-v="M" aria-pressed="true"/);
    assert.match(page.text, /data-field="l\d+\.area"><button type="button" class="tdc-bubble" data-v="U" aria-pressed="true" title="Maxillary \(upper\)">Max<\/button><button type="button" class="tdc-bubble" data-v="L" aria-pressed="false" title="Mandibular \(lower\)">Mand<\/button>/);
    assert.match(page.text, /value="accept:t:3"[^>]*>Looks right/);
    // The crown on #30 had no surfaces to show; its diagnosis was said, so it isn't marked.
    const i30 = page.text.indexOf('<div class="tdc-tooth-num">#30');
    assert.ok(i30 > 0);
    assert.doesNotMatch(page.text.slice(i30, page.text.indexOf('</div>\n</div>', i30)), /is-guess|Looks right|name="l\d+\.surfaces" value="MO"/);

    // Looks right on #3: the marks go, the values stay.
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { action: 'accept:t:3' }) });
    d = t.store.getDraft(id);
    const after = d.plan.items.find((l) => l.tooth === '3' && /^D23/.test(l.procCode));
    assert.deepEqual(after.guessed, {});
    assert.equal(after.surfaces, 'MO');
  } finally { await t.close(); }
});

test('a missing diagnosis offers one-tap chips; changing a filled-in value makes it yours', async () => {
  const claude = fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: '' },
    { proc_code: 'D2392', tooth: '14', surfaces: 'MO', priority: '2', diagnosis: 'Caries', guessed: ['surfaces'] },
  ], findings: [], warnings: [] } }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /<span class="tdc-ed-need">Needs diagnosis<\/span>/);
    assert.match(page.text, /<span class="tdc-dx-chips"><button type="button" class="tdc-bubble" data-dx="602">Cracked Tooth<\/button><button type="button" class="tdc-bubble" data-dx="601">Caries<\/button>/, 'crown: likely diagnoses first');
    const d = t.store.getDraft(id);
    const l14 = d.plan.items.find((l) => l.tooth === '14');
    assert.ok(l14.guessed.surfaces, 'Claude said it filled the surfaces in');
    const idx = d.plan.items.indexOf(l14);
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { [`l${idx}.surfaces`]: 'DO' }) });
    const again = t.store.getDraft(id).plan.items.find((l) => l.tooth === '14');
    assert.equal(again.surfaces, 'MO'.length && 'OD', 'surfaces in Open Dental order');
    assert.ok(!again.guessed.surfaces, 'changed by someone: not a guess any more');
  } finally { await t.close(); }
});

test('Confirm writes the partial on Max, and planned work under the signed provider only (#151, #210)', async () => {
  const H = require('./helpers');
  const claude = H.fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D5110', tooth: '3', priority: '3', diagnosis: 'Caries' },
    { proc_code: 'D2740', tooth: '30', priority: '2', diagnosis: 'Cracked Tooth' },
  ], findings: [], warnings: [] } }));
  for (const [prov, badSig2, want] of [['7', false, 7], ['7', true, 1], [undefined, false, 1]]) {
    const t = await startApp({ claude });
    try {
      const id = await makeDraft(t, { who: t.as.doctor });
      const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
      const done = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, prov, badSig2, body: H.editForm(page.text, { action: 'confirm' }) });
      assert.match(done.location || '', /done/, `confirmed (prov ${prov}, badSig2 ${badSig2})`);
      const mine = t.gateway.procs.filter((p) => p.PatNum === 8133 && p.ProcStatus === 'TP' && [16, 2].includes(p.CodeNum) || (p.PatNum === 8133 && p.ProcStatus === 'TP' && p.Surf === 'U'));
      const partial = t.gateway.procs.find((p) => p.PatNum === 8133 && p.ProcStatus === 'TP' && p.Surf === 'U');
      assert.ok(partial, 'partial written on Max (Surf U)');
      assert.ok(mine.every((p) => p.ProvNum === want), `ProvNum ${want} when prov ${prov} / bad Sig2 ${badSig2}`);
    } finally { await t.close(); }
  }
});

test('a partial takes the teeth it replaces: missing in the chart plus teeth this plan takes out, no wisdom teeth (Ryan, 2026-12-18)', async () => {
  const H = require('./helpers');
  const gateway = H.fakeGateway();
  gateway.toothInitials = [1, 4, 5].map((t) => ({ PatNum: 8133, ToothNum: String(t), InitialType: 'Missing' }))
    .concat([{ PatNum: 8133, ToothNum: '20', InitialType: 'Missing' }]); // lower: not for an upper partial
  const claude = H.fakeClaude(() => ({ draft: { items: [
    { proc_code: 'D7140', tooth: '13', priority: '1', diagnosis: 'Caries' },
    { proc_code: 'D5225', priority: '2', diagnosis: '' },
  ], findings: [], warnings: [] } }));
  const t = await startApp({ claude, gateway });
  try {
    const id = await makeDraft(t, { who: t.as.doctor });
    const d = t.store.getDraft(id);
    const partial = d.plan.items.find((l) => l.procCode === 'D5225');
    assert.equal(partial.toothRange, '4,5,13');
    assert.ok(partial.guessed.range);
    assert.equal(partial.dxDefNum, 605, 'Missing (tooth struct), from the missing teeth');
    assert.deepEqual(partial.problems.filter((p) => !/diagnosis/i.test(p)), []);
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /data-sep="," data-field="l\d+\.toothRange"><button type="button" class="tdc-bubble" data-v="2" aria-pressed="false"/);
    assert.match(page.text, /data-v="4" aria-pressed="true"/);
    assert.match(page.text, /data-v="13" aria-pressed="true"/);
    // Tap off #13 (the extraction stays): the partial keeps 4,5 and it's no longer a guess.
    const idx = d.plan.items.indexOf(partial);
    await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: editForm(page.text, { [`l${idx}.toothRange`]: '4,5' }) });
    const after = t.store.getDraft(id).plan.items.find((l) => l.procCode === 'D5225');
    assert.equal(after.toothRange, '4,5');
    assert.ok(!after.guessed.range);
  } finally { await t.close(); }
});
