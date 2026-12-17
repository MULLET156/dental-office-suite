'use strict';
// Checks before Confirm, editable in Settings (0.3.0). Made-up notes only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkNote, checksFromForm, cleanConfig, RULES } = require('../lib/checks');
const { startApp, makeDraft } = require('./helpers');

const allOn = () => Object.fromEntries(RULES.map((r) => [`on.${r.id}`, '1']));

test('checks: a built-in rule switched off is not shown; the others still are', () => {
  const note = 'Crown prep on 30, temporized.';
  const ids = (cfg) => checkNote(['D2740'], note, cfg).map((c) => c.id);
  assert.ok(ids().includes('crown-reason'));
  assert.ok(!ids({ off: ['crown-reason'] }).includes('crown-reason'));
  assert.ok(ids({ off: ['crown-reason'] }).includes('consent'));
  assert.deepEqual(cleanConfig({ off: ['nope', 'consent'] }).off, ['consent'], 'unknown ids are dropped');
});

test("checks: the office's own rule shows for its codes until one of its words is in the note", () => {
  const cfg = { custom: [{ codes: ['D27*', 'N4119'], words: ['shade', 'stump'], text: 'Crown: note the stump shade.', group: 'insurance' }] };
  const hit = (codes, note) => checkNote(codes, note, cfg).some((c) => c.text === 'Crown: note the stump shade.');
  assert.ok(hit(['D2740'], 'Crown prep #30.'), 'D27* matches D2740');
  assert.ok(hit(['n4119'], 'Seated.'), 'codes are matched in capitals');
  assert.ok(!hit(['D2740'], 'Crown prep #30, Stump Shade ND3.'), 'any word counts, any case');
  assert.ok(!hit(['D2391'], 'Composite.'), 'other codes: not shown');
});

test('checks: the Settings form is checked; bad rows are refused with a reason', () => {
  const good = checksFromForm(new URLSearchParams({ ...allOn(), 'on.srp-pockets': '', 'c0.codes': 'd2950, D27*', 'c0.words': 'Ferrule,  retention ', 'c0.text': 'Buildup: ferrule', 'c0.group': 'board', 'c1.codes': '', 'c1.words': '', 'c1.text': '' }));
  assert.deepEqual(good.problems, []);
  assert.ok(good.config.off.includes('srp-pockets'));
  assert.equal(good.config.off.length, 1);
  assert.deepEqual(good.config.custom, [{ codes: ['D2950', 'D27*'], words: ['ferrule', 'retention'], text: 'Buildup: ferrule', group: 'board' }]);

  const bad = checksFromForm(new URLSearchParams({ ...allOn(), 'c0.codes': 'crown!!', 'c0.words': '', 'c0.text': '' }));
  assert.match(bad.problems.join(' '), /isn't a procedure code/);
  assert.match(bad.problems.join(' '), /at least one word/);
  assert.match(bad.problems.join(' '), /reminder/);
});

test('checks: saved in Settings (owner) and used on the note draft', async () => {
  const t = await startApp({ boardChecks: true });
  try {
    let s = await t.request('GET', '/settings', t.as.owner);
    assert.match(s.text, /Checks before Confirm/);
    assert.match(s.text, /name="on\.consent" value="1" checked/);
    // Switch consent off and add an office check for today's composite (made-up patient 8133 has D2391 today).
    const body = { ...allOn(), 'on.consent': '', action: 'checks', 'c0.codes': 'D2391', 'c0.words': 'occlusion', 'c0.text': 'Composite: occlusion checked.', 'c0.group': 'insurance' };
    s = await t.request('POST', '/settings', { ...t.as.owner, body });
    assert.equal(s.status, 200);
    assert.match(s.text, /Saved/);
    assert.match(s.text, /name="on\.consent" value="1" aria-label/, "consent now off");
    assert.match(s.text, /value="Composite: occlusion checked\."/);

    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'composite on thirty' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Composite: occlusion checked\./);
    assert.doesNotMatch(page.text, /Informed consent: note that consent/);

    // Doctors can't change them; a bad row saves nothing.
    assert.equal((await t.request('POST', '/settings', { ...t.as.doctor, body })).status, 403);
    const r = await t.request('POST', '/settings', { ...t.as.owner, body: { ...allOn(), action: 'checks', 'c0.codes': 'D2391' } });
    assert.equal(r.status, 400);
    s = await t.request('GET', '/settings', t.as.owner);
    assert.match(s.text, /value="Composite: occlusion checked\."/, 'the earlier checks are kept');
  } finally { await t.close(); }
});

test('board checks hold Confirm until the note has them; insurance ones only remind (Ryan, 2026-12-17)', async () => {
  const { formState } = require('./helpers');
  const t = await startApp();
  try {
    const body = { ...allOn(), action: 'checks', 'c0.codes': 'D2391', 'c0.words': 'occlusion', 'c0.text': 'Composite: occlusion checked.', 'c0.group': 'board',
      'c1.codes': 'D2391', 'c1.words': 'isolation', 'c1.text': 'Composite: isolation.', 'c1.group': 'insurance' };
    // Only the two office checks: the built-in ones off, so the made-up note can pass.
    for (const k of Object.keys(body)) if (k.startsWith('on.')) body[k] = '';
    assert.equal((await t.request('POST', '/settings', { ...t.as.owner, body })).status, 200);
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'composite on thirty' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /id="tip-board">[^<]*Composite: occlusion checked\./, 'the Board balloon says what it needs');
    let { version } = formState(page.text);
    const held = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'Composite placed. Shade A2.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(held.location, /#confirm-why$/);
    assert.equal(t.gateway.writes().length, 0, 'nothing written while a board item is missing');
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /id="confirm-why"[^>]*data-state="stop"/);
    assert.match(page.text, /data-kind="board"><span class="tdc-chip" data-status="alert">Board<\/span> <span class="tdc-cw-text">Composite: occlusion checked\./);
    assert.match(page.text, /data-kind="insurance"><span class="tdc-chip" data-status="info">Insurance reminder<\/span> <span class="tdc-cw-text">Composite: isolation\./);

    // With the board item in, Confirm writes even though the insurance reminder is still there.
    ({ version } = formState(page.text));
    const ok = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'Composite placed. Shade A2. Occlusion checked.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(ok.location, /done/);
  } finally { await t.close(); }
});
