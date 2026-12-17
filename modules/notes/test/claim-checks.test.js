'use strict';
// Claim and board phrases (Ryan, 2026-12-16). Invented note text only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkNote } = require('../lib/checks');

const ids = (codes, text) => checkNote(codes, text).map((x) => x.id);
const has = (codes, text, id) => ids(codes, text).includes(id);

test('crowns: wear alone is not a reason; cracked needs how it was confirmed; replacement needs a date', () => {
  assert.ok(has(['D2740'], 'Crown for wear.', 'crown-reason'));
  assert.ok(!has(['D2740'], 'Crown: fractured cusp, less than half of the coronal tooth structure remains.', 'crown-reason'));
  assert.ok(has(['D2740'], 'Dx: cracked tooth.', 'crown-crack'));
  assert.ok(!has(['D2740'], 'Dx: cracked tooth; pain on biting, Tooth Slooth positive on the DL cusp.', 'crown-crack'));
  assert.ok(has(['D2740'], 'Dx: replacement of a failing crown, recurrent caries.', 'crown-replace'));
  assert.ok(!has(['D2740'], 'Dx: replacement of a failing crown placed about 2009, recurrent caries.', 'crown-replace'));
  assert.ok(!has(['D6058'], 'Implant crown seated.', 'crown-reason'), 'implant crowns have their own rule');
});

test('buildup: what is missing', () => {
  assert.ok(has(['D2950'], 'Core buildup placed.', 'buildup-reason'));
  assert.ok(!has(['D2950'], 'Core buildup: MB and DB cusps missing, about 60% of the crown lost.', 'buildup-reason'));
});

test('perio: SRP bone loss, perio maintenance history, D4346 inflammation, D4355 deposits', () => {
  assert.ok(has(['D4341'], 'Pockets 5-6 mm UR.', 'srp-bone'));
  assert.ok(!has(['D4341'], 'Pockets 5-6 mm UR; radiographic bone loss: generalized horizontal.', 'srp-bone'));
  assert.ok(has(['D4910'], 'Scaling, polish.', 'perio-maint'));
  assert.ok(!has(['D4910'], 'PERIODONTAL MAINTENANCE (history of periodontal therapy).', 'perio-maint'));
  assert.ok(has(['D4346'], 'Full-mouth scaling.', 'gingival-scaling'));
  assert.ok(!has(['D4346'], 'Generalized moderate gingival inflammation.', 'gingival-scaling'));
  assert.ok(has(['D4355'], 'Debridement done.', 'debridement'));
  assert.ok(!has(['D4355'], 'Heavy calculus; unable to do a full evaluation.', 'debridement'));
});

test('surgery: D7210 steps, graft plan, implant crown placement', () => {
  assert.ok(has(['D7210'], 'Extraction #30, non-restorable caries.', 'surgical-ext'));
  assert.ok(!has(['D7210'], 'Extraction #30: tooth sectioned, buccal bone removed with a bur.', 'surgical-ext'));
  assert.ok(has(['D7953'], 'Socket graft placed.', 'graft-plan'));
  assert.ok(!has(['D7953'], 'Ridge preservation graft to keep bone for a future implant.', 'graft-plan'));
  assert.ok(has(['D6058'], 'Implant crown #19 seated.', 'implant-crown'));
  assert.ok(!has(['D6058'], 'Implant crown #19 seated; implant placed 06/2026, integrated.', 'implant-crown'));
});

test('night guard, problem visits', () => {
  assert.ok(has(['D9944'], 'Night guard scanned.', 'nightguard'));
  assert.ok(!has(['D9944'], 'Night guard: occlusal wear facets.', 'nightguard'));
  assert.ok(has(['D0140'], 'Exam done.', 'limited-exam'));
  assert.ok(!has(['D0140'], 'Complaint: pain on biting #30.', 'limited-exam'));
});

test('board: nitrous vitals after; oral sedation dose, route and time (reminders only)', () => {
  const n = checkNote(['D9230'], 'Nitrous 30%. Vitals: BP 120/80.');
  assert.ok(n.some((x) => x.id === 'nitrous-vitals' && x.group === 'board'));
  assert.ok(!has(['D9230'], 'Vitals: BP 120/80. Post-op vitals: BP 118/78, pulse 72.', 'nitrous-vitals'));
  assert.ok(has(['D9244'], 'Triazolam 0.5 mg.', 'sedation-record'));
  assert.ok(!has(['D9244'], 'Triazolam 0.5 mg PO at 8:15 am.', 'sedation-record'));
});

test('Settings: checks grouped by kind, a check can move to Board, one empty row for the office\'s own', async () => {
  const { checksFromForm, cleanConfig } = require('../lib/checks');
  const form = new URLSearchParams();
  for (const r of require('../lib/checks').RULES) form.set(`on.${r.id}`, '1');
  form.set('kind.implant-crown', 'board');
  form.set('kind.anesthetic', 'insurance');
  const { config } = checksFromForm(form);
  assert.deepEqual(config.kind, { 'implant-crown': 'board', anesthetic: 'insurance' });
  const r = checkNote(['D6058'], 'Implant crown seated.', config);
  assert.equal(r.find((x) => x.id === 'implant-crown').group, 'board', 'now a board check: required');
  assert.deepEqual(cleanConfig({ kind: { 'implant-crown': 'board', nope: 'board', 'crown-reason': 'weird' } }).kind, { 'implant-crown': 'board' });

  const { startApp } = require('./helpers');
  const t = await startApp();
  try {
    const page = await t.request('GET', '/settings', t.as.owner);
    assert.match(page.text, /data-status="alert">Board<\/span> <span class="tdc-muted">required: holds Confirm/);
    assert.match(page.text, /data-status="info">Insurance<\/span> <span class="tdc-muted">reminds/);
    assert.ok(page.text.indexOf('required: holds Confirm') < page.text.indexOf('>reminds'), 'Board first');
    assert.equal((page.text.match(/aria-label="New check: procedure codes"/g) || []).length, 1, 'one empty row, not three');
    assert.doesNotMatch(page.text, /they never stop Confirm/);
  } finally { await t.close(); }
});
