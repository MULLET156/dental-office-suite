'use strict';
// Code bundles (Settings): "when this code is planned, also plan these codes", e.g.
//   D2740 -> N4119
//   D6010 -> D6056, D6058
// One bundle per line. "->", "→", ":" or "=" between the main code and the added codes.

const CODE_RE = /^[A-Z0-9.\-]{1,15}$/;
const MAX_TEXT = 3000;

/** Returns { bundles: [{ code, add: [codes] }], problems: [text] }. */
function parseBundles(text) {
  const bundles = [];
  const problems = [];
  const lines = String(text ?? '').slice(0, MAX_TEXT).split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const m = line.match(/^([^\s:=→>-][^:=→>]*?)\s*(?:->|→|=>|:|=)\s*(.+)$/);
    if (!m) { problems.push(`Line ${i + 1}: write it as "main code -> added codes", e.g. D2740 -> N4119.`); return; }
    const code = m[1].trim().toUpperCase();
    const add = [...new Set(m[2].split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))];
    const bad = [code, ...add].filter((c) => !CODE_RE.test(c));
    if (bad.length) { problems.push(`Line ${i + 1}: "${bad[0].slice(0, 20)}" is not a procedure code.`); return; }
    if (add.includes(code)) { problems.push(`Line ${i + 1}: ${code} can't add itself.`); return; }
    if (add.length > 6) { problems.push(`Line ${i + 1}: at most 6 added codes.`); return; }
    const same = bundles.find((b) => b.code === code);
    if (same) same.add = [...new Set([...same.add, ...add])].slice(0, 6);
    else bundles.push({ code, add });
  });
  return { bundles: bundles.slice(0, 50), problems };
}

/**
 * Code bundles from the office's procedure buttons (Connector report `procedure_buttons`).
 * The office's seat and delivery codes are N-codes named after their procedure
 * (N2740 = Crown Seat for D2740, N6058 for D6058, N5225 for D5225). When a button adds both
 * D<x> and N<x>, planning D<x> also plans N<x>. Other pairs stay in Settings.
 */
function bundlesFromButtons(buttons) {
  const out = new Map();
  for (const b of Array.isArray(buttons) ? buttons : []) {
    const codes = (b.Codes || []).map((c) => String(c).toUpperCase());
    for (const n of codes) {
      const m = n.match(/^N(\d{4})$/);
      if (!m || !codes.includes(`D${m[1]}`)) continue;
      const main = `D${m[1]}`;
      if (!out.has(main)) out.set(main, new Set());
      out.get(main).add(n);
    }
  }
  return [...out].map(([code, add]) => ({ code, add: [...add] }));
}

/** Two bundle lists as one (Settings first, then buttons), no repeats. */
function mergeBundles(...lists) {
  const m = new Map();
  for (const l of lists) for (const b of l || []) {
    if (!m.has(b.code)) m.set(b.code, []);
    for (const a of b.add) if (!m.get(b.code).includes(a)) m.get(b.code).push(a);
  }
  return [...m].map(([code, add]) => ({ code, add: add.slice(0, 6) }));
}

/**
 * The buttons as short text for Claude: the office's packages (what each button plans).
 * Auto codes are named with their codes; Open Dental picks one by tooth and surfaces.
 */
function buttonsText(buttons, max = 6000) {
  const lines = [];
  let cat = null;
  for (const b of Array.isArray(buttons) ? buttons : []) {
    if (b.Category !== cat) { cat = b.Category; lines.push(`${cat}:`); }
    const auto = (b.AutoCodes || []).map((a) => `${a.Description} (one of ${(a.Codes || []).join(' ')}, by tooth and surfaces)`);
    const what = [...(b.Codes || []), ...auto].join(' + ');
    if (what) lines.push(`- ${b.Description}: ${what}`);
  }
  let text = lines.join('\n');
  if (text.length > max) text = `${text.slice(0, max)}\n…`;
  return text;
}

/** Codes in the bundles that the office's Open Dental doesn't have. */
async function unknownCodes(od, bundles) {
  const all = [...new Set(bundles.flatMap((b) => [b.code, ...b.add]))];
  const missing = [];
  for (const c of all) if (!(await od.lookupCode(c))) missing.push(c);
  return missing;
}

module.exports = { parseBundles, unknownCodes, bundlesFromButtons, mergeBundles, buttonsText, MAX_TEXT };
