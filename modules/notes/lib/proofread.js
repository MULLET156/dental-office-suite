'use strict';
// A last proofread on Confirm (Ryan, 2026-12-14): grammar, incomplete sentences, wording that doesn't
// make sense, each with a suggested fix. One Claude call, no tools to Open Dental, nothing stored but
// the note's hash (so Confirm again with the same text goes through). A fix may never change a
// number, tooth, surface, drug or amount: those suggestions are dropped here, whatever Claude says.
const crypto = require('node:crypto');

const hashOf = (text) => crypto.createHash('sha256').update(String(text || '')).digest('hex');

// Everything a fix must keep exactly: numbers (doses, teeth, sizes, dates), tooth/surface marks,
// and words with capitals inside (brand names like OptiBond, G-aenial, RelyX).
function facts(s) {
  const t = String(s || '');
  return [...(t.match(/\d+(?:[.,/:]\d+)*/g) || []), ...(t.match(/#\s?[0-9A-T]+\b/g) || []).map((x) => x.replace(/\s/g, '')), ...(t.match(/\b[A-Za-z]*[a-z][A-Z][A-Za-z]*\b/g) || [])].sort();
}
const sameFacts = (a, b) => JSON.stringify(facts(a)) === JSON.stringify(facts(b));

const SYSTEM = `You proofread a dental chart note just before it is written to the patient's record.
Find only:
- grammar mistakes (agreement, tense, missing or doubled words, wrong word),
- incomplete sentences or fragments that read as broken (not ordinary chart shorthand like "Tolerated well." or "Shade A2."),
- wording that doesn't make sense or contradicts itself.
For each, give the exact text as it appears in the note ("original", copied character for character, short: the smallest span that fixes it) and the corrected text ("fix").
Rules:
- Never change clinical facts: numbers, teeth, surfaces, drugs, materials, brands, amounts, findings or what was done. Never add information.
- Chart shorthand, lists, "Label: value" lines and abbreviations are fine as they are.
- Leave ___(X) blanks alone.
- Random letters, keyboard mashing or words that aren't words: report them; the fix is an empty string (remove it) unless the meant word is obvious.
- If nothing needs fixing, return an empty list. At most 8 items.
Answer ONLY by calling report_issues.`;

const TOOL = { name: 'report_issues', description: 'Wording problems in the note with a fix for each.', input_schema: { type: 'object', properties: { issues: { type: 'array', items: { type: 'object', properties: { original: { type: 'string' }, fix: { type: 'string' }, why: { type: 'string', description: 'A few words, e.g. "incomplete sentence".' } }, required: ['original', 'fix', 'why'] } } }, required: ['issues'] } };

/** [{ original, fix, why }], only ones found verbatim in the note that keep every fact. */
async function proofread({ claude, text, model, timeoutMs = 20000 }) {
  const note = String(text || '');
  if (!note.trim() || !claude) return { ok: true, issues: [] };
  // Claude 5.5 refuses a forced tool choice (lib/claude.js), so ask with `auto` and the instruction to
  // answer with report_issues; one more turn if it didn't (like reviseNote).
  const messages = [{ role: 'user', content: `<note>\n${note.slice(0, 20000)}\n</note>` }];
  const ask = async () => {
    for (let turn = 0; turn < 2; turn++) {
      const r = await claude.message({ model, system: SYSTEM, tools: [TOOL], messages, maxTokens: 8000 });
      if ((r.content || []).some((c) => c.type === 'tool_use' && c.name === 'report_issues')) return r;
      messages.push({ role: 'assistant', content: r.content }, { role: 'user', content: 'Answer by calling report_issues (an empty list if nothing needs fixing).' });
    }
    throw new Error('no answer');
  };
  let res;
  try {
    let timer;
    try {
      res = await Promise.race([ask(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), timeoutMs); })]);
    } finally { clearTimeout(timer); }
  } catch (e) { return { ok: false, issues: [], why: e.message === 'timeout' ? 'took too long' : String(e.code || e.message || 'unavailable').slice(0, 40) }; }
  const use = (res.content || []).find((c) => c.type === 'tool_use' && c.name === 'report_issues');
  const raw = use && use.input && Array.isArray(use.input.issues) ? use.input.issues : [];
  const issues = [];
  for (const i of raw) {
    const original = String(i.original || ''), fix = String(i.fix || ''), why = String(i.why || '').slice(0, 80);
    if (!original || original === fix || !note.includes(original) || original.length > 400 || fix.length > 500) continue;
    // Removing gibberish is fine; otherwise the fix keeps every number, tooth and brand.
    if (/___\(/.test(original) || (fix && !sameFacts(original, fix)) || (!fix && facts(original).length)) continue;
    if (issues.some((x) => x.original === original)) continue;
    issues.push({ original, fix, why });
    if (issues.length >= 8) break;
  }
  return { ok: true, issues };
}

module.exports = { proofread, hashOf, facts, sameFacts };
