'use strict';
// Today's procedures in a sensible order, add-on codes under their main one (Ryan, 2026-12-14:
// "seat codes go below and tabbed in from the crown. same for other combo codes").
// Exams, x-rays and cleanings first; then by tooth; then the rest (sedation, nitrous, notes).

// Add-on code → the main codes it belongs under (same tooth).
const SUBS = [
  { sub: /^(N2740|N4119|D2950|D2954)$/, main: /^D27\d\d$/ }, // crown: seat, buildup, post
  { sub: /^N2962$/, main: /^D296[0-2]$/ }, // veneer seat
  { sub: /^(N6058|D6056|D6057)$/, main: /^D60(5[89]|6\d|85)$/ }, // implant crown: seat, abutment
  { sub: /^N6740$/, main: /^D6(2[0-4]\d|7[0-9]\d)$/ }, // bridge seat under its retainer/pontic
  { sub: /^N6068$/, main: /^D60(6[8-9]|7\d)$/ }, // implant bridge seat
  { sub: /^(D7953|D7952|D6104)$/, main: /^(D601[03]|D71\d\d|D72\d\d)$/ }, // graft / sinus under implant or extraction
];

const codeOf = (p) => String(p.procCode || p.ProcCode || p.code || '');
const toothOf = (p) => String(p.ToothNum || p.tooth || '').trim().toUpperCase();
const toothRank = (t) => (/^\d+$/.test(t) ? Number(t) : /^[A-T]$/.test(t) ? 100 + t.charCodeAt(0) : 999);
// 0: exams, x-rays, cleanings and other whole-mouth care first; 1: by tooth; 2: the rest.
const bandOf = (p) => (toothOf(p) ? 1 : /^(D0|D1|N0)/.test(codeOf(p)) ? 0 : 2);

/** [{ p, subs: [p…] }] in order. */
function orderProcs(list) {
  const items = (list || []).slice();
  const used = new Set();
  const groups = [];
  const mains = items.filter((p) => !SUBS.some((r) => r.sub.test(codeOf(p)) && items.some((m) => m !== p && r.main.test(codeOf(m)) && toothOf(m) === toothOf(p))));
  for (const m of mains) {
    used.add(m);
    const subs = items.filter((p) => !used.has(p) && p !== m && toothOf(p) === toothOf(m) && SUBS.some((r) => r.sub.test(codeOf(p)) && r.main.test(codeOf(m))));
    subs.forEach((p) => used.add(p));
    subs.sort((a, b) => codeOf(a).localeCompare(codeOf(b)));
    groups.push({ p: m, subs });
  }
  for (const p of items) if (!used.has(p)) groups.push({ p, subs: [] });
  groups.sort((a, b) => bandOf(a.p) - bandOf(b.p) || toothRank(toothOf(a.p)) - toothRank(toothOf(b.p)) || codeOf(a.p).localeCompare(codeOf(b.p)));
  return groups;
}

module.exports = { orderProcs, SUBS };
