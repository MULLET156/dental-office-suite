'use strict';
// Premed and allergy alerts (Ryan, 2026-12-13). Made-up patient info rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { medicalAlerts } = require('../lib/alerts');
const { assemble } = require('../lib/blocks');
const { startApp, makeDraft, fakeGateway } = require('./helpers');

const doc = { name: 'Dee Octor', roles: ['doctor'] };

test('alerts: premed from a "premed:" line in Med Urgent, the Premedicate flag, and allergies', () => {
  const a = medicalAlerts([
    { Field: 'Med Urgent', Contents: 'From patient forms as of: 01-01-2026\npremed: Hip replacement\n\n' },
    { Field: 'Premedicate', Contents: 'Y' },
    { Field: 'Allergy - Penicillin', Contents: '' },
    { Field: 'Medical Summary', Contents: 'premed: No\nalcohol: None' },
  ]);
  assert.deepEqual(a.premed, ['Hip replacement', 'premedication flag set in Open Dental']);
  assert.deepEqual(a.allergies, ['Penicillin']);
  assert.deepEqual(medicalAlerts([{ Field: 'Med Urgent', Contents: 'premed: None' }, { Field: 'Premedicate', Contents: 'N' }]).premed, []);
  assert.deepEqual(medicalAlerts(null), { premed: [], allergies: [] });
});

test('blocks: a premed alert replaces "not indicated" with a question and the alert, plus a warning', () => {
  const plain = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 50, who: doc });
  assert.match(plain.text, /Premedication: not indicated/);
  const r = assemble([{ code: 'D2391', tooth: '30', surfaces: 'O' }], { age: 50, who: doc, alerts: { premed: ['Hip replacement'], allergies: [] } });
  assert.match(r.text, /Premedication: ___\(Premed\) \(Open Dental premed alert: Hip replacement\)/);
  assert.doesNotMatch(r.text, /not indicated/);
  assert.match(r.warnings.join(' '), /Premed alert in Open Dental: Hip replacement/);
  assert.ok(r.prompts.find((p) => p.blank === 'Premed').options.includes('taken as prescribed before the visit'));
});

test('blocks: penicillin allergy with amoxicillin in an implant note is flagged', () => {
  const r = assemble([{ code: 'D6010', tooth: '30', surfaces: '' }], { age: 60, who: doc, alerts: { premed: [], allergies: ['Penicillin'] } });
  assert.match(r.warnings.join(' '), /Allergy in Open Dental: Penicillin\. The note says amoxicillin/);
});

test('a TDC visit blocks draft reads the alerts from Open Dental (made-up patient)', async () => {
  const g = fakeGateway();
  g.patientInfo = { 8133: [{ Field: 'Med Urgent', Contents: 'premed: Knee' }] };
  const t = await startApp({ gateway: g });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Open Dental premed alert: Knee/);
    assert.match(page.text, /Premed alert in Open Dental: Knee/);
  } finally { await t.close(); }
});
