'use strict';
// Code bundles (Settings): "when this code is planned, also plan these codes", e.g.
//   D2740 -> N4119
//   D6010 -> D6056, D6058
//   D2740 -> N2740, D2950?     (a "?" makes it a checkbox on the draft, checked by default)
// One bundle per line. "->", "→", ":" or "=" between the main code and the added codes.

const CODE_RE = /^[A-Z0-9.\-]{1,15}$/;
const MAX_TEXT = 3000;

/**
 * Returns { bundles: [{ code, add: [codes], optional: [codes] }], problems: [text] }.
 * optional: codes shown as a checkbox on the draft (checked unless the dictation leaves them out).
 */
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
    const words = m[2].split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean);
    const add = [...new Set(words.map((c) => c.replace(/\?$/, '')))];
    const optional = [...new Set(words.filter((c) => c.endsWith('?')).map((c) => c.slice(0, -1)))];
    const bad = [code, ...add].filter((c) => !CODE_RE.test(c));
    if (bad.length) { problems.push(`Line ${i + 1}: "${bad[0].slice(0, 20)}" is not a procedure code.`); return; }
    if (add.includes(code)) { problems.push(`Line ${i + 1}: ${code} can't add itself.`); return; }
    if (add.length > 6) { problems.push(`Line ${i + 1}: at most 6 added codes.`); return; }
    const same = bundles.find((b) => b.code === code);
    if (same) { same.add = [...new Set([...same.add, ...add])].slice(0, 6); same.optional = [...new Set([...same.optional, ...optional])]; } else bundles.push({ code, add, optional });
  });
  return { bundles: bundles.slice(0, 50), problems };
}

/**
 * Code bundles from the office's procedure buttons (Connector report `procedure_buttons`).
 * The office's seat and delivery codes are N-codes named after their procedure
 * (N2740 = Crown Seat for D2740, N6058 for D6058, N5225 for D5225). When a button adds both
 * D<x> and N<x>, planning D<x> also plans N<x>.
 * Combo buttons (Ryan, 2026-12-12): when D<x> is the button's FIRST code, its other codes come
 * along too as checkboxes, checked by default ("+ Crown + buildup" = D2740 D2950 N2740: a crown
 * brings D2950 checked; saying "crown only" or unticking it leaves it out).
 */
function bundlesFromButtons(buttons) {
  const out = new Map();
  for (const b of Array.isArray(buttons) ? buttons : []) {
    const codes = (b.Codes || []).map((c) => String(c).toUpperCase());
    for (const n of codes) {
      const m = n.match(/^N(\d{4})$/);
      if (!m || !codes.includes(`D${m[1]}`)) continue;
      const main = `D${m[1]}`;
      if (!out.has(main)) out.set(main, { add: new Set(), optional: new Set() });
      out.get(main).add.add(n);
      if (codes[0] === main) {
        for (const c of codes) if (c !== main && !/^N\d{4}$/.test(c)) { out.get(main).add.add(c); out.get(main).optional.add(c); }
      }
    }
  }
  return [...out].map(([code, v]) => ({ code, add: [...v.add], optional: [...v.optional] }));
}

/** Two bundle lists as one (Settings first, then buttons), no repeats. */
function mergeBundles(...lists) {
  const m = new Map();
  const req = new Set(); // codes some list adds for sure: never a checkbox
  for (const l of lists) for (const b of l || []) {
    if (!m.has(b.code)) m.set(b.code, { add: [], optional: new Set() });
    const e = m.get(b.code);
    for (const a of b.add) {
      if (!e.add.includes(a)) e.add.push(a);
      if ((b.optional || []).includes(a)) e.optional.add(a); else req.add(`${b.code}>${a}`);
    }
  }
  return [...m].map(([code, e]) => {
    const add = e.add.slice(0, 6);
    return { code, add, optional: add.filter((a) => e.optional.has(a) && !req.has(`${code}>${a}`)) };
  });
}

/** The checkbox extras as short text for Claude, e.g. "D2740: D2950". */
function optionalText(bundles) {
  return (bundles || []).filter((b) => (b.optional || []).length).map((b) => `- with ${b.code}: ${b.optional.join(' ')}`).join('\n');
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

module.exports = { optionalText, parseBundles, unknownCodes, bundlesFromButtons, mergeBundles, buttonsText, MAX_TEXT };
