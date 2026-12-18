'use strict';
// Visit blocks with the claim and board details (Ryan, 2026-12-17). Invented data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { predict, _test: { crownOption } } = require('../lib/history');
const { assemble } = require('../lib/blocks');
const { checkNote } = require('../lib/checks');

const DAY = '2026-12-17';
const who = { name: 'Ryan Millet', roles: ['doctor'] };
const exam = (date, lines) => `Plan note.\n\nExam note (Treatment Planner, ${date}):\nDiagnosis and treatment planned:\n${lines}\n\nTreatment plan drafted with Treatment Planner; reviewed by the provider.`;

test('crownOption maps diagnoses to the crown reasons', () => {
  assert.equal(crownOption('Cracked Tooth (fractured distal cusp)'), 'cracked tooth');
  assert.equal(crownOption('Fractured MB cusp'), 'fractured cusp');
  assert.equal(crownOption('Recurrent decay under old filling'), 'recurrent caries under an existing restoration');
  assert.equal(crownOption('Defective crown, open margin'), 'replacement of a failing crown');
  assert.equal(crownOption('Healthy'), '');
});

test('predict: exam diagnosis, old crown, implant placement and last SRP from the chart', () => {
  const history = {
    procs: [
      { ProcNum: 1, ToothNum: '30', procCode: 'D2740', ProcStatus: 'C', ProcDate: '2014-05-02' },
      { ProcNum: 2, ToothNum: '19', procCode: 'D6010', ProcStatus: 'C', ProcDate: '2026-06-10' },
      { ProcNum: 3, ToothNum: '', procCode: 'D4341', ProcStatus: 'C', ProcDate: '2025-03-04' },
      { ProcNum: 4, ToothNum: '3', procCode: 'D2740', ProcStatus: 'TP', ProcDate: '2026-12-17' },
    ],
    notes: [],
    plans: [{ Note: exam('2026-12-01', '- #3: Cracked Tooth (fractured distal cusp)\n  Plan: D2740 crown') }],
  };
  const h = predict(history, [{ code: 'D2740', tooth: '3' }, { code: 'D2740', tooth: '30' }, { code: 'D6058', tooth: '19' }], DAY);
  assert.equal(h.byTooth.get('3').DxCrown.value, 'cracked tooth (Cracked Tooth (fractured distal cusp))');
  assert.match(h.byTooth.get('3').DxCrown.from, /Treatment Planner exam/);
  assert.equal(h.byTooth.get('30').DxCrown.value, 'replacement of a failing crown');
  assert.equal(h.byTooth.get('30').CrownFindings.value, 'replacing the crown placed about 2014');
  assert.equal(h.byTooth.get('19').ImplantPlaced.value, 'Jun 2026');
  assert.equal(h.patient.SrpDate.value, 'SRP Mar 2025');
});

test('blocks: implant crown, perio maintenance and old crown filled from history; checks pass', () => {
  const history = predict({
    procs: [
      { ToothNum: '19', procCode: 'D6010', ProcStatus: 'C', ProcDate: '2026-06-10' },
      { ToothNum: '', procCode: 'D4342', ProcStatus: 'C', ProcDate: '2025-03-04' },
      { ToothNum: '30', procCode: 'D2740', ProcStatus: 'EO', ProcDate: '0001-01-01' },
    ], notes: [], plans: [],
  }, [{ code: 'D6058', tooth: '19' }, { code: 'D2740', tooth: '30' }], DAY);
  let b = assemble([{ code: 'D6058', tooth: '19' }], { who, history });
  assert.match(b.text, /IMPLANT CROWN #19 \(implant placed Jun 2026, integrated\)/);
  assert.ok(!checkNote(['D6058'], b.text).some((x) => x.id === 'implant-crown'));
  b = assemble([{ code: 'D4910' }], { who: { name: 'Ann', roles: ['hygienist'] }, history });
  assert.match(b.text, /history of periodontal therapy: SRP Mar 2025/);
  b = assemble([{ code: 'D2740', tooth: '30' }], { who, history });
  assert.match(b.text, /Dx: replacement of a failing crown;/);
  assert.match(b.text, /Findings: replacing the crown placed before our records\./);
  assert.ok(!checkNote(['D2740'], b.text).some((x) => x.id === 'crown-replace'));
});

test('blocks: the new blanks ask, and nitrous + sedation give one "Vitals after"', () => {
  let b = assemble([{ code: 'D2950', tooth: '14' }], { who });
  assert.match(b.text, /Missing: ___\(Buildup Missing\)\./);
  b = assemble([{ code: 'D7210', tooth: '30' }], { who });
  assert.match(b.text, /Surgical approach needed: ___\(Surg Reason\)\. Tooth removed\./);
  b = assemble([{ code: 'D2740', tooth: '3' }], { who });
  assert.match(b.text, /Findings: ___\(Crown Findings\)\./);
  b = assemble([{ code: 'D9230' }, { code: 'D9244' }, { code: 'D2391', tooth: '30', surfaces: 'O' }], { who });
  assert.equal((b.text.match(/Vitals after/g) || []).length, 1);
  assert.match(b.text, /by mouth at ___\(Sedative Time\)/);
  b = assemble([{ code: 'D9230' }, { code: 'D2391', tooth: '30', surfaces: 'O' }], { who });
  assert.match(b.text, /100% oxygen for 5 minutes at the end\. Vitals after: ___\(Postop Vitals\)\./);
});

test('prompt review: D7210 needs real surgical steps; Rx asks quantity; perio chart and tooth loss from the chart', () => {
  // "no flap", "none" don't count; a sectioned tooth does.
  assert.ok(checkNote(['D7210'], 'Flap: no flap. Sectioning: none. Bone removal: none. Tooth removed.').some((x) => x.id === 'surgical-ext'));
  assert.ok(!checkNote(['D7210'], 'Flap: no flap. Sectioning: tooth sectioned with a bur under irrigation.').some((x) => x.id === 'surgical-ext'));
  const d = require('../lib/blocks').load();
  assert.match(d.prompts.get('TDC Rx').options[1], /#___\(Rx Quantity\) tablets, ___\(Rx Directions\)/);
  const history = predict({
    procs: [
      { ProcNum: 7, ToothNum: '19', procCode: 'D7210', ProcStatus: 'C', ProcDate: '2026-03-02' },
      { ProcNum: 8, ToothNum: '', procCode: 'N0012', ProcStatus: 'C', ProcDate: '2025-06-01' },
    ],
    notes: [{ ProcNum: 7, Note: 'SURGICAL EXTRACTION #19\nDx: vertical root fracture.', EntryDateTime: '2026-03-02 10:00:00' }],
    plans: [],
  }, [{ code: 'D6010', tooth: '19' }, { code: 'D4341', tooth: '3' }], DAY);
  assert.equal(history.byTooth.get('19').ToothLoss.value, 'extracted Mar 2026 (vertical root fracture)');
  let b = assemble([{ code: 'D6010', tooth: '19' }], { who, history });
  assert.match(b.text, /Dx: missing tooth; extracted Mar 2026 \(vertical root fracture\)\./);
  b = assemble([{ code: 'D4341', tooth: '3' }], { who: { name: 'Ann', roles: ['hygienist'] }, history });
  assert.match(b.text, /perio charting current \(last full chart Jun 2025\)/);
  assert.ok(b.warnings.some((w) => /18 months old/.test(w)));
});

test('diagnosis: only this tooth\'s part of a note, the same kind of work, the last 2 years (Ryan, 2026-12-17)', () => {
  const { _test: { dxForTooth } } = require('../lib/history');
  const group = 'COMPOSITE #12 MOD\nDx: recurrent caries.\n\nCOMPOSITE #5 DO\nDx: fractured marginal ridge.';
  assert.equal(dxForTooth(group, '5'), 'fractured marginal ridge');
  assert.equal(dxForTooth(group, '12'), 'recurrent caries');
  assert.equal(dxForTooth('COMPOSITE #12 MOD\nDx: recurrent caries.', '5'), '', 'another tooth\'s part never counts');
  assert.equal(dxForTooth('Dx: caries.', '5'), 'caries', 'a note naming no tooth counts');

  const procs = [
    { ProcNum: 1, ToothNum: '5', procCode: 'D2391', ProcStatus: 'C', ProcDate: '2026-02-01' },
    { ProcNum: 2, ToothNum: '12', procCode: 'D2393', ProcStatus: 'C', ProcDate: '2026-02-01' },
    { ProcNum: 3, ToothNum: '5', procCode: 'D2740', ProcStatus: 'C', ProcDate: '2019-05-01' },
  ];
  const notes = [
    // The group note copied onto both procedures; its first Dx is #12's.
    { ProcNum: 1, Note: group, EntryDateTime: '2026-02-01 10:00:00' },
    { ProcNum: 2, Note: group, EntryDateTime: '2026-02-01 10:00:00' },
    { ProcNum: 3, Note: 'CROWN #5\nDx: cracked tooth.', EntryDateTime: '2019-05-01 10:00:00' },
  ];
  // A filling on #5 today: #5's own Dx, not #12's.
  let h = predict({ procs, notes, plans: [] }, [{ code: 'D2392', tooth: '5' }], DAY);
  assert.equal(h.byTooth.get('5')['Dx:filling'].value, 'fractured marginal ridge');
  // A crown on #5 today: the filling's Dx isn't a crown reason, and the 2019 crown note is too old.
  h = predict({ procs, notes, plans: [] }, [{ code: 'D2740', tooth: '5' }, { code: 'D2950', tooth: '5' }], DAY);
  const t5 = h.byTooth.get('5');
  assert.equal(t5['Dx:crown'], undefined);
  assert.equal(t5['Dx:buildup'], undefined);
  assert.equal(t5.DxCrown.value, 'replacement of a failing crown', 'the old crown in the chart still says replacement');
  const b = assemble([{ code: 'D2740', tooth: '5' }, { code: 'D2950', tooth: '5' }], { who, history: h });
  assert.match(b.text, /CORE BUILDUP #5: ___\(Dx Buildup\)/, 'the buildup asks instead of borrowing another diagnosis');
});

test('usuals (Ryan, 2026-12-18): extraction hemostasis with gauze pressure; implant crown screw 35 N·cm', () => {
  const ext = assemble([{ code: 'D7140', tooth: '30', surfaces: '' }], { age: 50, who });
  assert.match(ext.note || ext.text || JSON.stringify(ext), /Hemostasis achieved with gauze pressure/);
  const imp = assemble([{ code: 'D6058', tooth: '30', surfaces: '' }], { age: 50, who });
  const t = imp.note || imp.text || JSON.stringify(imp);
  assert.match(t, /Screw torqued to 35 N·cm/);
  assert.doesNotMatch(t, /___\(Screw Torque\)/);
});
