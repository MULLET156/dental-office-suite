'use strict';
// The real Anthropic API, one invented dictation (no patient data). Runs only when
// ANTHROPIC_API_KEY is set (CI: the repo secret), so a model change can't break Draft silently (#15).
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft } = require('./helpers');
const { createClaude } = require('../lib/claude');

const KEY = process.env.ANTHROPIC_API_KEY;
const skip = KEY ? false : 'set ANTHROPIC_API_KEY to test against the real Claude API';

// Speed for the PR (#18): seconds and Claude calls, no content.
function report(name, started, t, id) {
  let calls = '?';
  try { calls = JSON.parse(require('node:fs').readFileSync(require('node:path').join(t.dir, 'drafts.json'), 'utf8'))[id].claudeCalls; } catch { /* only for the log */ }
  console.log(`# timing ${name}: ${((Date.now() - started) / 1000).toFixed(1)} s, ${calls} Claude call(s)`);
}

test('real Claude API: a plan draft from an invented dictation', { skip, timeout: 240000 }, async () => {
  const t = await startApp({ claudeClient: createClaude({ apiKey: KEY, timeoutMs: 120000 }) });
  try {
    const started = Date.now();
    const id = await makeDraft(t, { who: t.as.doctor, dictation: 'Crown on thirty, phase two.' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    report('plan, crown', started, t, id);
    assert.match(page.text, /D2740/, 'Claude planned a crown');
    assert.equal(t.gateway.writes().length, 0, 'nothing written');
  } finally { await t.close(); }
});

test('the hand-in tool is strict', () => {
  const { claudeTools } = require('../lib/drafting');
  const s = claudeTools('plan').find((x) => x.name === 'submit_draft');
  assert.equal(s.strict, true);
  assert.ok(!/minItems|maxItems/.test(JSON.stringify(s.input_schema)));
});

test('real Claude API: several procedures with surfaces and x-rays', { skip, timeout: 240000 }, async () => {
  const t = await startApp({ claudeClient: createClaude({ apiKey: KEY, timeoutMs: 120000 }) });
  try {
    const started = Date.now();
    const id = await makeDraft(t, { who: t.as.doctor, dictation: 'MOD composite on three, crown on thirty, four bitewings. Phase one.' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    report('plan, three lines', started, t, id);
    for (const code of ['D2393', 'D2740', 'D0274']) assert.ok(page.text.includes(code), code);
    assert.equal(t.gateway.writes().length, 0);
  } finally { await t.close(); }
});

test('real Claude API: "priority two" is kept (#179)', { skip, timeout: 240000 }, async () => {
  const real = createClaude({ apiKey: KEY, timeoutMs: 120000 });
  const said = [];
  // Log only what Claude handed in for priority (invented dictation, no patient data).
  const claudeClient = { ...real, message: async (req) => {
    const res = await real.message(req);
    // Invented dictation and fake Open Dental data only: the shape of each answer, for debugging.
    console.log(`# answer: stop=${res.stop_reason} ${(res.content || []).map((c) => c.type === 'tool_use' ? `${c.name}(${JSON.stringify(c.input).slice(0, 700)})` : c.type).join(' | ')}`);
    for (const c of res.content || []) if (c.type === 'tool_use' && c.name === 'submit_draft') {
      // Invented dictation only: show the shape when the list comes back as text.
      if (typeof c.input.items === 'string') said.push(`ITEMS-AS-TEXT(${c.input.items.length}): ${c.input.items.slice(0, 400)}`);
      else for (const i of c.input.items || []) said.push(`${i.proc_code}:${JSON.stringify(i.priority)}`);
    }
    return res;
  } };
  const t = await startApp({ claudeClient });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, dictation: 'Crown on thirty, cracked tooth, priority two.' });
    console.log(`# claude priorities: ${said.join(' ')}`);
    const d = JSON.parse(require('node:fs').readFileSync(require('node:path').join(t.dir, 'drafts.json'), 'utf8'))[id];
    const crown = d.plan.items.find((l) => l.procCode === 'D2740');
    assert.equal(crown.priorityDefNum, 502, 'the crown has priority 2');
  } finally { await t.close(); }
});
