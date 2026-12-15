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
- If nothing needs fixing, return an empty list. At most 8 items.
Answer ONLY by calling report_issues.`;

const TOOL = { name: 'report_issues', description: 'Wording problems in the note with a fix for each.', input_schema: { type: 'object', properties: { issues: { type: 'array', items: { type: 'object', properties: { original: { type: 'string' }, fix: { type: 'string' }, why: { type: 'string', description: 'A few words, e.g. "incomplete sentence".' } }, required: ['original', 'fix', 'why'] } } }, required: ['issues'] } };

/** [{ original, fix, why }], only ones found verbatim in the note that keep every fact. */
async function proofread({ claude, text, model, timeoutMs = 12000 }) {
  const note = String(text || '');
  if (!note.trim() || !claude) return { ok: true, issues: [] };
  const call = claude.message({ model, system: SYSTEM, tools: [TOOL], toolChoice: { type: 'tool', name: 'report_issues' }, maxTokens: 2000, messages: [{ role: 'user', content: `<note>\n${note.slice(0, 20000)}\n</note>` }] });
  let res;
  try {
    res = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), timeoutMs))]);
  } catch (e) { return { ok: false, issues: [], why: e.message === 'timeout' ? 'took too long' : 'unavailable' }; }
  const use = (res.content || []).find((c) => c.type === 'tool_use' && c.name === 'report_issues');
  const raw = use && use.input && Array.isArray(use.input.issues) ? use.input.issues : [];
  const issues = [];
  for (const i of raw) {
    const original = String(i.original || ''), fix = String(i.fix || ''), why = String(i.why || '').slice(0, 80);
    if (!original || original === fix || !note.includes(original) || original.length > 400 || fix.length > 500) continue;
    if (/___\(/.test(original) || !sameFacts(original, fix)) continue;
    if (issues.some((x) => x.original === original)) continue;
    issues.push({ original, fix, why });
    if (issues.length >= 8) break;
  }
  return { ok: true, issues };
}

module.exports = { proofread, hashOf, facts, sameFacts };
