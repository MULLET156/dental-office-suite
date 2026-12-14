'use strict';
// Learning usuals (Ryan, 2026-12-13, lib/tdc-autonotes.json `learning`): Smart Notes counts which
// option ends up in each confirmed note, per login. When another option wins most of the last
// 30 days, the provider is asked "make it your usual?" (Yes / Keep). Never switches on its own.
// Counts only: label, option, time. No patients, no note text.

const WINDOW_DAYS = 30;
const MIN_PICKS = 5;

/** Which option of each single-choice pick is in the confirmed note. */
function observe(fields, text) {
  const t = String(text || '');
  const out = [];
  const seen = new Set();
  for (const f of fields || []) {
    if (!f || f.many || !Array.isArray(f.options) || f.options.length < 2) continue;
    if (!['usual', 'learned'].includes(f.source)) continue; // blanks are findings; rules by tooth and history aren't habits
    if (seen.has(f.label)) continue;
    const found = f.options.filter((o) => o && t.includes(o));
    // Longest match wins ("Garrison sectional matrix" over "Garrison"); several unrelated: skip.
    const best = found.sort((a, b) => b.length - a.length)[0];
    if (!best || found.some((o) => !best.includes(o))) continue;
    seen.add(f.label);
    out.push({ label: f.label, choice: best });
  }
  return out;
}

/** Suggestions: an option that won most of the last month and isn't the usual already. */
function suggestions({ picks = [], usuals = {}, kept = {} }, defaults = {}, now = Date.now()) {
  const cutoff = now - WINDOW_DAYS * 86400 * 1000;
  const byLabel = new Map();
  for (const p of picks) {
    if (p.at < cutoff) continue;
    if (!byLabel.has(p.label)) byLabel.set(p.label, new Map());
    const m = byLabel.get(p.label);
    m.set(p.choice, (m.get(p.choice) || 0) + 1);
  }
  const out = [];
  for (const [label, m] of byLabel) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    if (total < MIN_PICKS) continue;
    const [choice, n] = [...m].sort((a, b) => b[1] - a[1])[0];
    const usual = usuals[label] || defaults[label] || '';
    if (n * 2 <= total || choice === usual || kept[label] === choice) continue;
    out.push({ label, choice, count: n, total, usual });
  }
  return out.slice(0, 5);
}

module.exports = { observe, suggestions, WINDOW_DAYS, MIN_PICKS };
