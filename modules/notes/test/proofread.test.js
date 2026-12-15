'use strict';
// The wording check on Confirm (Ryan, 2026-12-14). Made-up notes only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { proofread, sameFacts } = require('../lib/proofread');
const { startApp, makeDraft, formState } = require('./helpers');

const fakeClaude = (issues) => ({ message: async () => ({ content: [{ type: 'tool_use', name: 'report_issues', input: { issues } }] }) });

test('a fix may never change numbers, teeth or brand names; it must be in the note', async () => {
  assert.equal(sameFacts('2 carpules lidocaine on #30', '2 carpules of lidocaine on #30'), true);
  assert.equal(sameFacts('2 carpules', '3 carpules'), false);
  assert.equal(sameFacts('#30 O', '#31 O'), false);
  assert.equal(sameFacts('OptiBond Solo Plus', 'Optibond Solo Plus'), false);
  const note = 'Patient tolerated procedure good. Placed 2 carpules lidocaine on #30. The the matrix removed.';
  const r = await proofread({ text: note, claude: fakeClaude([
    { original: 'tolerated procedure good', fix: 'tolerated the procedure well', why: 'grammar' },
    { original: 'Placed 2 carpules', fix: 'Placed 3 carpules', why: 'grammar' },
    { original: 'The the matrix removed.', fix: 'The matrix was removed.', why: 'doubled word' },
    { original: 'not in the note', fix: 'x', why: 'grammar' },
  ]) });
  assert.deepEqual(r.issues.map((i) => i.original), ['tolerated procedure good', 'The the matrix removed.']);
  const slow = { message: () => new Promise(() => {}) };
  assert.deepEqual(await proofread({ text: note, claude: slow, timeoutMs: 50 }), { ok: false, issues: [], why: 'took too long' });
});

test('Confirm: wording suggestions first; Confirm again with the same text writes it', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'composite on thirty' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const text = 'COMPOSITE #30 O. Shade A2. 2 carpules lidocaine 2% with epi. Occlusion checked. Patient tolerated procedure good.';
    t.claude.proofIssues = [{ original: 'Patient tolerated procedure good.', fix: 'Patient tolerated the procedure well.', why: 'grammar' }];
    let { version } = formState(page.text);
    let r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: text, noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(r.location, /#proof$/);
    assert.equal(t.gateway.writes().length, 0, 'nothing written yet');
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Wording check before Confirm/);
    assert.match(page.text, /data-orig="Patient tolerated procedure good\."/);
    ({ version } = formState(page.text));
    r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: text, noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(r.location, /done/, 'Confirm again keeps it as is');
    assert.equal(t.claude.requests.filter((q) => q.body.tools[0].name === 'report_issues').length, 1, 'checked once per version of the text');
  } finally { await t.close(); }
});
