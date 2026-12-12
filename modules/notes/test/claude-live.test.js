'use strict';
// The real Anthropic API, one invented dictation (no patient data). Runs only when
// ANTHROPIC_API_KEY is set (CI: the repo secret), so a model change can't break Draft silently (#15).
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft, fakeGateway, formState, TODAY } = require('./helpers');
const { createClaude } = require('../lib/claude');

const KEY = process.env.ANTHROPIC_API_KEY;
const skip = KEY ? false : 'set ANTHROPIC_API_KEY to test against the real Claude API';

// Speed for the PR (#18): seconds and Claude calls, no content.
function report(name, started, t, id) {
  let calls = '?';
  try { calls = JSON.parse(require('node:fs').readFileSync(require('node:path').join(t.dir, 'drafts.json'), 'utf8'))[id].claudeCalls; } catch { /* only for the log */ }
  console.log(`# timing ${name}: ${((Date.now() - started) / 1000).toFixed(1)} s, ${calls} Claude call(s)`);
}

test('real Claude API: a note draft that starts from an Auto Note', { skip, timeout: 240000 }, async () => {
  const t = await startApp({ claudeClient: createClaude({ apiKey: KEY, timeoutMs: 120000 }) });
  try {
    const started = Date.now();
    const id = await makeDraft(t, { who: t.as.doctor, kind: 'note', noteStart: 'autonote', dictation: 'Crown prep on thirty, temp with TempBond.' });
    report('note, Auto Note', started, t, id);
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Started from: (Auto Note · Crown prep|Dictation only)/);
    assert.match(page.text, /TempBond/i);
    assert.equal(t.gateway.writes().length, 0, 'nothing written');
  } finally { await t.close(); }
});

test('the hand-in tool is strict on every kind of draft', () => {
  const { claudeTools } = require('../lib/drafting');
  for (const [kind, noteStart] of [['note', 'autonote'], ['note', 'both']]) {
    const s = claudeTools(kind, { noteStart }).find((x) => x.name === 'submit_draft');
    assert.equal(s.strict, true);
    assert.ok(!/minItems|maxItems/.test(JSON.stringify(s.input_schema)));
  }
});

test('real Claude API: Smart Notes drafts with nothing dictated, leaves the anesthetic blank, then fills it from what was said', { skip, timeout: 300000 }, async () => {
  const gateway = fakeGateway();
  gateway.appointments = [{ AptNum: 70, PatNum: 8133, AptDateTime: `${TODAY} 09:00:00`, AptStatus: 'Scheduled', ProcDescript: 'Crn #30' }];
  gateway.procs.push({ ProcNum: 950, PatNum: 8133, CodeNum: 1, ProcStatus: 'TP', ProcDate: TODAY, ToothNum: '30', Surf: '', Priority: 0, ProcFee: 1200, AptNum: 70 });
  const t = await startApp({ gateway, claudeClient: createClaude({ apiKey: KEY, timeoutMs: 120000 }) });
  try {
    let started = Date.now();
    const r = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '8133', kind: 'note' } });
    assert.equal(r.status, 303, r.text);
    const id = r.location.split('/').pop();
    report('note, nothing dictated', started, t, id);
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    const note = () => page.text.match(/<textarea id="note-text"[^>]*>([^<]*)</)[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    assert.match(note(), /___\(/, 'blanks for what was not said');
    assert.doesNotMatch(note(), /articaine|lidocaine/i, 'no anesthetic from habit');
    started = Date.now();
    const u = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version: formState(page.text).version, noteText: note(), noteType: 'group', action: 'revise', additions: 'two carps of articaine four percent with one to one hundred thousand epi' }) });
    assert.equal(u.status, 303);
    console.log(`# timing Update the note: ${((Date.now() - started) / 1000).toFixed(1)} s`);
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(note(), /articaine/i);
    assert.match(note(), /4\s*%/);
    assert.equal(t.gateway.writes().length, 0, 'nothing written');
  } finally { await t.close(); }
});
