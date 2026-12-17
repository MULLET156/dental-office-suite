'use strict';
// Safety holds before Confirm (Ryan, 2026-12-13 rules `child-anesthetic-max` and
// `dictation-vs-chart`; built 2026-12-14). Plain rules on the note text, never AI guesses.
// Each item: { group: 'hold' | 'board', id, text }. 'hold' stops Confirm until the note (or the
// chart) is fixed; 'board' only reminds. No patient data is kept.

// Maximum recommended doses (AAPD reference: mg per kg, and an absolute cap) and mg per cartridge
// as sold in the US (articaine 1.7 mL, the others 1.8 mL).
const ANESTHETICS = [
  { name: 'articaine 4%', test: /articaine|septocaine|orabloc|ubistesin/i, mgKg: 7, maxMg: 500, mgCart: 68 },
  { name: 'lidocaine 2%', test: /lidocaine|xylocaine|\blido\b/i, mgKg: 4.4, maxMg: 300, mgCart: 36 },
  { name: 'mepivacaine 3%', test: /mepivacaine|carbocaine|polocaine|scandonest/i, mgKg: 4.4, maxMg: 300, mgCart: 54 },
  { name: 'prilocaine 4%', test: /prilocaine|citanest/i, mgKg: 6, maxMg: 400, mgCart: 72 },
  { name: 'bupivacaine 0.5%', test: /bupivacaine|marcaine|vivacaine/i, mgKg: 1.3, maxMg: 90, mgCart: 9 },
];
const WORD_NUM = { half: 0.5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const CARPS = /(\d+(?:\.\d+)?|half|one|two|three|four|five|six)\s*(?:\(\s*\d+\s*\)\s*)?(?:carp|carps|carpules?|cartridges?)\b/i;
const WEIGHT = /\b(?:weight|weighs|wt)\b\s*[:\-]?\s*(?:of\s*)?(\d{1,3}(?:\.\d+)?)\s*(lbs?|pounds?|kg|kilograms?)\b/i;

/** Carpules per anesthetic named on the same line as a carpule count. */
function carpulesByAnesthetic(text) {
  const out = new Map();
  for (const line of String(text || '').split('\n')) {
    const m = line.match(CARPS);
    if (!m) continue;
    const a = ANESTHETICS.find((x) => x.test.test(line));
    if (!a) continue;
    const n = WORD_NUM[m[1].toLowerCase()] ?? Number(m[1]);
    if (n > 0) out.set(a, (out.get(a) || 0) + n);
  }
  return out;
}

function weightKg(text) {
  const m = String(text || '').match(WEIGHT);
  if (!m) return null;
  const v = Number(m[1]);
  return /kg|kilo/i.test(m[2]) ? v : v * 0.4536;
}

/** Children (under 18): weight needed; over the weight-based maximum holds Confirm. */
function doseCheck(text, age) {
  if (age == null || age >= 18) return [];
  const given = carpulesByAnesthetic(text);
  if (!given.size) return [];
  const kg = weightKg(text);
  if (!kg) return [{ group: 'board', id: 'child-weight', text: 'Child: add the weight (for example "Weight: 52 lb") so the anesthetic maximum can be checked.' }];
  let share = 0;
  const parts = [];
  for (const [a, n] of given) {
    const maxCarts = Math.min(a.mgKg * kg, a.maxMg) / a.mgCart;
    share += n / maxCarts;
    parts.push(`${n} carpule${n === 1 ? '' : 's'} of ${a.name} (maximum ${Math.floor(maxCarts * 10) / 10} for this weight)`);
  }
  if (share <= 1) return [];
  const lb = Math.round(kg / 0.4536);
  return [{ group: 'hold', id: 'child-dose', text: `Above the maximum dose for a ${lb} lb child: ${parts.join(' + ')}. Check the weight and carpules in the note.` }];
}

// "#30 MO", "#K DO" in the note vs today's charted fillings.
const TOOTH_SURF = /#\s?(\d{1,2}|[A-T])\s+([MODBFLI]{1,5})\b/g;
const FUTURE = /\b(next visit|next appt|next appointment|nv\s*:|return (for|to|in)|rtc|recommend\w*|planned for|treatment plan|tx plan|future|refer\w*|watch|monitor|to be done|pending)\b/i;
const normSurf = (s) => [...new Set(String(s || '').toUpperCase().replace(/F/g, 'B').replace(/I/g, 'O').split(''))].sort().join('');

/** The note names a tooth/surfaces that today's chart doesn't have: show both and hold Confirm. */
function mismatchCheck(text, procs) {
  const all = (procs || []).filter((p) => String(p.ToothNum || '').trim());
  const done = all.filter((p) => !p.planned);
  const charted = done.length ? done : all;
  if (!charted.length) return [];
  const byTooth = new Map();
  for (const p of charted) {
    const t = String(p.ToothNum).trim().toUpperCase();
    if (!byTooth.has(t)) byTooth.set(t, []);
    byTooth.get(t).push({ n: normSurf(p.Surf || p.surf || ''), raw: String(p.Surf || p.surf || '').toUpperCase() });
  }
  const shown = (ss) => ss.map((x) => x.raw).filter(Boolean).join('/');
  const chartList = [...byTooth].map(([t, ss]) => `#${t}${shown(ss) ? ` ${shown(ss)}` : ''}`).join(', ');
  const out = [];
  const seen = new Set();
  // Only today's work counts: lines about the next visit or the plan name teeth that aren't
  // charted today (Ryan, 2026-12-14: "#5 DO is in the next visit").
  const today = String(text || '').split('\n').filter((l) => !FUTURE.test(l)).join('\n');
  for (const m of today.matchAll(TOOTH_SURF)) {
    const tooth = m[1].toUpperCase();
    const surf = normSurf(m[2]);
    const key = `${tooth} ${surf}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const there = byTooth.get(tooth);
    if (!there) out.push({ group: 'hold', id: 'mismatch-tooth', text: `The note says #${tooth} ${m[2]}, but today's chart has ${chartList}. Fix the note or the chart.` });
    else if (there.some((x) => x.n) && !there.some((x) => x.n === surf)) out.push({ group: 'hold', id: 'mismatch-surfaces', text: `The note says #${tooth} ${m[2]}, but the chart has #${tooth} ${shown(there)}. Fix the note or the chart.` });
  }
  return out.slice(0, 5);
}

// "No buildup needed" (Ryan, 2026-12-14): the note says so, but the chart still has the buildup.
const NO_BUILDUP = /No core buildup needed on #\s?(\d{1,2}|[A-T])\b/gi;
function buildupCheck(text, procs) {
  const out = [];
  for (const m of String(text || '').matchAll(NO_BUILDUP)) {
    const tooth = m[1].toUpperCase();
    const p = (procs || []).find((x) => String(x.ToothNum || '').trim().toUpperCase() === tooth && /^D2950$/.test(String(x.procCode || x.ProcCode || x.code || '')));
    if (p) out.push({ group: 'hold', id: 'buildup-charted', text: `The note says no buildup on #${tooth}, but today's chart still has the buildup (D2950). Take it off today's procedures in Open Dental first, so it isn't billed.` });
  }
  return out;
}

// Deep caries but "Liner: no liner" in the same filling (Ryan, 2026-12-14): a reminder ('tip'), not a
// board rule, so it never holds Confirm.
function linerCheck(text) {
  const out = [];
  for (const block of String(text || '').split(/\n\s*\n/)) {
    if (!/deep dentin|close to the pulp|near (the )?pulp/i.test(block) || !/Liner:\s*no liner/i.test(block)) continue;
    const t = (block.match(/#\s?(\d{1,2}|[A-T])\b/) || [])[1];
    out.push({ group: 'tip', id: 'deep-no-liner', text: `Deep caries${t ? ` on #${t}` : ''}: add a liner (TheraCal LC), or say why not.` });
  }
  return out.slice(0, 4);
}

function safetyChecks({ text, age, procs }) {
  return [...doseCheck(text, age), ...mismatchCheck(text, procs), ...buildupCheck(text, procs), ...linerCheck(text)];
}

module.exports = { safetyChecks, doseCheck, mismatchCheck, buildupCheck, linerCheck, weightKg, carpulesByAnesthetic };
