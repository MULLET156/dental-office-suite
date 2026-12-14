'use strict';
// TDC visit blocks (Ryan's review, 2026-12-13). Made-up procedures only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { assemble } = require('../lib/blocks');
const { startApp, makeDraft, fakeClaude } = require('./helpers');

const doc = { name: 'Ryan Millet', roles: ['doctor'] };

test('blocks: open, anesthesia once, one block per filling, close; matrix and injection by tooth', () => {
  const r = assemble([
    { code: 'D2392', tooth: '3', surfaces: 'MO' },
    { code: 'D2391', tooth: '19', surfaces: 'O' },
    { code: 'D2331', tooth: '8', surfaces: 'MD' },
  ], { age: 40, who: doc });
  assert.deepEqual(r.names, ['TDC 1 Open - Doctor visit', 'TDC 2 Local anesthesia', 'TDC 3 Composite', 'TDC 3 Composite', 'TDC 3 Composite', 'TDC 4 Close - Doctor visit']);
  const t = r.text;
  assert.equal((t.match(/Local anesthetic:/g) || []).length, 1, 'anesthesia once');
  assert.match(t, /COMPOSITE #3 MO[\s\S]*Matrix: Garrison sectional matrix/);
  assert.match(t, /COMPOSITE #19 O[\s\S]*Matrix: no matrix/);
  assert.match(t, /COMPOSITE #8 MD[\s\S]*Matrix: Mylar strip/);
  assert.match(t, /buccal infiltration and inferior alveolar nerve block, bilateral/);
  assert.match(t, /Scotchbond Universal Plus; G-aenial Universal Injectable shade ___\(Shade\)/);
  assert.match(t, /verbal consent given/);
  assert.match(t, /Ryan Millet, DDS; assisted by ___\(Assistant\)/);
  assert.ok(r.prompts.some((p) => p.blank === 'Shade'));
  assert.ok(r.prompts.find((p) => p.blank === 'Dx Filling').options.includes('recurrent caries'));
});

test('blocks: under 18 consent, primary tooth wording, risks by jaw', () => {
  const kid = assemble([{ code: 'D7140', tooth: 'K', surfaces: '' }], { age: 8, who: doc });
  assert.match(kid.text, /consent given by parent or guardian/);
  assert.match(kid.text, /EXTRACTION primary tooth #K/);
  const lower = assemble([{ code: 'D7210', tooth: '30', surfaces: '' }], { age: 50, who: doc }).text;
  assert.match(lower, /nerve injury/);
  assert.doesNotMatch(lower, /sinus/);
  const upper = assemble([{ code: 'D7210', tooth: '3', surfaces: '' }], { age: 50, who: doc }).text;
  assert.match(upper, /sinus exposure/);
  assert.doesNotMatch(upper, /nerve injury/);
  assert.match(upper, /Flap: no flap\. Sectioning: tooth sectioned with a bur under irrigation/);
  const imp = assemble([{ code: 'D7240', tooth: '17', surfaces: '' }], { age: 20, who: doc }).text;
  assert.match(imp, /\(completely bony impaction\)/);
  assert.match(imp, /Flap laid; bone removed with a bur under irrigation; tooth sectioned and removed\./);
});

test('blocks: implant with an extraction of the same tooth is immediate; without, delayed; sinus lift a line', () => {
  const imm = assemble([{ code: 'D7140', tooth: '14', surfaces: '' }, { code: 'D6010', tooth: '14', surfaces: '' }, { code: 'D7952', tooth: '14', surfaces: '' }], { age: 60, who: doc });
  assert.ok(imm.names.includes('TDC 3 Implant - Immediate'));
  assert.ok(!imm.names.includes('TDC 3 Extraction - Simple'), 'the implant note covers the extraction');
  assert.match(imm.text, /Sinus: vertical \(crestal\) sinus lift with OsseoSeal/);
  const del = assemble([{ code: 'D6010', tooth: '30', surfaces: '' }], { age: 60, who: doc });
  assert.ok(del.names.includes('TDC 3 Implant - Delayed'));
  assert.match(del.text, /Flap: envelope flap/);
});

test('blocks: a hygiene visit opens and closes as hygiene; perio recare is asked', () => {
  const r = assemble([{ code: 'D4910', tooth: '', surfaces: '' }, { code: 'D1206', tooth: '', surfaces: '' }], { age: 70, who: { name: 'Hyg One', roles: ['hygienist'] } });
  assert.equal(r.names[0], 'TDC 1 Open - Hygiene visit');
  assert.equal(r.names[r.names.length - 1], 'TDC 4 Close - Hygiene visit');
  assert.match(r.text, /Recare: ___\(Recare\)/);
  assert.match(r.text, /Hyg One$/);
});

test('blocks note start: no dictation → no Claude call; with dictation → one call fills blanks', async () => {
  const claude = fakeClaude(() => ({ note_text: 'filled' }));
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Started from: TDC visit blocks/);
    assert.match(page.text, /COMPOSITE #30 O/);
    assert.equal(claude.requests.length, 0, 'no Claude call without dictation');
  } finally { await t.close(); }
});

test('blocks note start with dictation: one call fills the blanks, with the blank options sent', async () => {
  const { jsonResponse } = require('./helpers');
  const seen = [];
  const claude = {
    fetch: async (url, init) => {
      const req = JSON.parse(init.body);
      seen.push(req);
      assert.ok(req.tools.some((x) => x.name === 'submit_note'));
      assert.match(req.messages[0].content, /<blank_options>[\s\S]*recurrent caries/);
      return jsonResponse(200, { content: [{ type: 'tool_use', id: 'n1', name: 'submit_note', input: { note_text: 'COMPOSITE #30 O. Shade A2.', warnings: [] } }] });
    },
  };
  const t = await startApp({ claude });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'shade A2, recurrent decay', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Shade A2/);
    assert.equal(seen.length, 1);
  } finally { await t.close(); }
});

test('hygiene restorative: a hygienist\'s filling uses the restorative hygienist wording and both names (Ryan, 2026-12-13)', () => {
  const r = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 40, who: { name: 'Hy Gienist', roles: ['hygienist'] } });
  assert.ok(r.names.includes('TDC 3 Composite - Restorative hygienist'));
  assert.ok(!r.names.includes('TDC 3 Composite'));
  assert.match(r.text, /Patient gave verbal consent for a restorative hygienist to place the filling\./);
  assert.match(r.text, /All caries removed and preparation refined by Dr\. Millet\./);
  assert.match(r.text, /Dr\. Millet checked the cavosurface margins, interproximal contacts and occlusion/);
  assert.match(r.text, /Hy Gienist, RDH \/ Ryan Millet, DDS$/);
  const dr = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 40, who: doc });
  assert.ok(dr.names.includes('TDC 3 Composite'));
});
