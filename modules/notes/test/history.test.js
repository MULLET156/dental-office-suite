'use strict';
// Predictions from the patient's own earlier notes (Ryan, 2026-12-14). Made-up notes only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { predict } = require('../lib/history');
const { assemble } = require('../lib/blocks');
const { startApp, makeDraft, fakeGateway } = require('./helpers');

const procs = [
  { ProcNum: 1, ToothNum: '3', procCode: 'D2391', ProcDate: '2025-05-01' },
  { ProcNum: 2, ToothNum: '30', procCode: 'D6010', ProcDate: '2025-08-01' },
  { ProcNum: 3, ToothNum: '30', procCode: 'D6085', ProcDate: '2025-08-01' },
  { ProcNum: 4, ToothNum: '14', procCode: 'D2392', ProcDate: '2026-01-10' },
];
const notes = [
  { ProcNum: 1, EntryDateTime: '2025-05-01 10:00:00', Note: 'COMPOSITE #3 O. G-aenial shade A3. Topical: none, no topical per patient.' },
  { ProcNum: 2, EntryDateTime: '2025-08-01 11:00:00', Note: 'IMMEDIATE IMPLANT #30. Implant placed: Blue Sky Bio Bio|Max, 4.5 x 11.5 mm. Torque 35.' },
  { ProcNum: 3, EntryDateTime: '2025-08-01 11:30:00', Note: 'Provisional on a SkyBase 2.8 mm. Custom healing abutment on TrueBase GH3.' },
  { ProcNum: 4, EntryDateTime: '2026-01-10 09:00:00', Note: 'Dx: recurrent caries under old composite. Local: 1 carpule Citanest plain, patient asked for no epi.' },
];

test('history: shade from the same tooth, else the same arch; implant size and Ti-base on the tooth; dx; deviations', () => {
  const h = predict({ procs, notes }, [{ code: 'D2392', tooth: '3' }, { code: 'D6058', tooth: '30' }, { code: 'D2391', tooth: '12' }], '2026-12-14');
  assert.equal(h.byTooth.get('3').Shade.value, 'A3');
  assert.match(h.byTooth.get('3').Shade.from, /May 1, 2025 note, #3/);
  assert.equal(h.byTooth.get('12').Shade.value, 'A3');
  assert.match(h.byTooth.get('12').Shade.from, /another tooth/);
  assert.equal(h.byTooth.get('30').Implant.value, 'Blue Sky Bio Bio|Max, 4.5 x 11.5 mm');
  assert.match(h.byTooth.get('30').Abutment.value, /SkyBase 2\.8 mm|TrueBase GH3/);
  assert.equal(h.patient.Anesthetic.value, 'prilocaine 4% plain (Citanest Plain)');
  assert.equal(h.patient.Topical.value, 'none');
  assert.equal(h.warnings.length, 2);
  // Today's own notes never count.
  assert.equal((predict({ procs, notes }, [{ code: 'D2392', tooth: '14', ProcNum: 4 }], '2026-01-10').byTooth.get('14') || {}).Dx, undefined);
  const dx = predict({ procs, notes }, [{ code: 'D2392', tooth: '14', ProcNum: 4 }], '2026-12-14').byTooth.get('14').Dx;
  assert.equal(dx.value, 'recurrent caries under old composite');
});

test('blocks: history fills blanks and overrides the usual anesthetic, shown as picks with their source', () => {
  const history = predict({ procs, notes }, [{ code: 'D2392', tooth: '3' }], '2026-12-14');
  const r = assemble([{ code: 'D2392', tooth: '3', surfaces: 'MO' }], { age: 50, who: { name: 'Dee Octor', roles: ['doctor'] }, history });
  assert.match(r.text, /shade A3/);
  assert.match(r.text, /prilocaine 4% plain \(Citanest Plain\)/);
  assert.match(r.text, /Topical: none/);
  const shade = r.fields.find((f) => f.label === 'Shade');
  assert.equal(shade.source, 'history');
  assert.match(shade.from, /May 1, 2025/);
  assert.ok(shade.options.includes('A2'));
  assert.ok(r.fields.find((f) => f.label === 'Matrix' && f.value === 'Garrison sectional matrix'));
  assert.ok(r.warnings.some((w) => /plain anesthetic/.test(w)));
});

test('draft page: Board and Insurance status badges, quick picks, and the live status turns green', async () => {
  const g = fakeGateway();
  const t = await startApp({ gateway: g });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /id="note-status"/);
    assert.match(page.text, /Board: \d+ missing/);
    assert.match(page.text, /Quick picks/);
    assert.match(page.text, /class="tdc-row-sub tdc-stillneeded" id="note-blanks"><span class="tdc-chip" data-status="warn">Still to fill<\/span>/, 'Still to fill sits in the patient box');
    assert.match(page.text, /data-pick="A2"/);
    let r = await t.request('POST', `/draft/${id}/status`, { ...t.as.doctor, raw: JSON.stringify({ text: 'Composite placed. ___(Shade)' }), type: 'application/json' });
    let j = JSON.parse(r.text);
    assert.equal(j.board.ok, false);
    assert.match(j.board.missing[0], /Fill in: Shade/);
    assert.deepEqual(j.blanks, ['Shade']);
    r = await t.request('POST', `/draft/${id}/status`, { ...t.as.doctor, raw: JSON.stringify({ text: 'Composite placed, shade A2. Occlusion checked. Anesthesia: none. Consent given. Caries.' }), type: 'application/json' });
    j = JSON.parse(r.text);
    assert.equal(typeof j.insurance.ok, 'boolean');
    assert.equal(j.board.missing.some((x) => /Fill in/.test(x)), false);
    assert.deepEqual(j.blanks, []);
    r = await t.request('POST', `/draft/nosuchdraft1/status`, { ...t.as.doctor, raw: JSON.stringify({ text: '' }), type: 'application/json' });
    assert.equal(r.status, 404);
  } finally { await t.close(); }
});

test('Add or correct: earlier-note hints go to Claude as data next to the note', async () => {
  const { reviseNote } = require('../lib/drafting');
  const { hintsFor } = require('../lib/history');
  const hints = hintsFor(predict({ procs, notes }, [{ code: 'D2392', tooth: '3' }], '2026-12-14'));
  assert.ok(hints.find((h) => h.field === 'Shade' && h.value === 'A3'));
  let sent;
  const claude = { message: async (req) => { sent = req; return { content: [{ type: 'tool_use', name: 'submit_note', input: { note_text: 'Composite #3 MO, shade A3.' } }] }; } };
  const out = await reviseNote({ claude, note: 'Composite #3 MO, shade ___(Shade).', additions: 'same shade as last time', hints });
  assert.equal(out.text, 'Composite #3 MO, shade A3.');
  assert.match(sent.messages[0].content, /<from_earlier_notes>[\s\S]*"A3"/);
  assert.match(sent.system, /from_earlier_notes/);
});
