'use strict';
/**
 * Order of treatment (Ryan, 2026-12-15): plan lines grouped into visits, in order.
 * The doctor drags groups and visit dividers on the draft page, or taps Suggest order.
 * A line's visit also sets its office priority: visit 1 → the office's first priority,
 * visit 2 → the second, and so on (the last priority for any visit past the list).
 * Universal tooth numbers only here (lines are stored in Universal).
 */

const FINDING = 'finding';

/** Lines that take part in the order: planned, not written, not Option B, not findings. */
function orderable(l) {
  return l.kind !== FINDING && !l.written && l.option !== 'B';
}

/** Tooth/area key a line belongs to, as on the by-tooth view. */
function keyOf(l) {
  return l.toothRange ? `r:${l.toothRange}` : l.tooth ? `t:${l.tooth}` : 'mouth';
}

/**
 * The groups to drag: lines on the same tooth (or teeth) in the same visit move together,
 * so a crown keeps its buildup and seat code. Returns [{ visit, ids, lines }] in plan order.
 */
function groups(items) {
  const out = [];
  const at = new Map();
  for (const l of items) {
    if (!orderable(l)) continue;
    const k = `${l.visit || 0}|${keyOf(l)}`;
    if (!at.has(k)) { const g = { visit: l.visit || 0, key: keyOf(l), ids: [], lines: [] }; at.set(k, g); out.push(g); }
    at.get(k).ids.push(l.id);
    at.get(k).lines.push(l);
  }
  // Unvisited lines (visit 0) go after the numbered ones; numbered ones by visit, stable.
  return out.map((g, i) => [g, i]).sort((a, b) => ((a[0].visit || 999) - (b[0].visit || 999)) || a[1] - b[1]).map(([g]) => g);
}

/**
 * Applies a dragged order: tokens are "visit" dividers and groups of line ids ("id1+id2").
 * Lines before the first divider are visit 1; empty visits close up. Lines not named keep
 * their visit. The plan's items are put in the new order (findings and others stay first).
 * Returns true when anything changed.
 */
function applyOrder(plan, tokens, priorities) {
  const byId = new Map(plan.items.map((l) => [l.id, l]));
  const seq = [];
  let visit = 1;
  let sawGroup = false;
  let first = true;
  for (const t of tokens) {
    if (/^visit/.test(t)) {
      if (!first && sawGroup) { visit += 1; sawGroup = false; }
      first = false;
      continue;
    }
    first = false;
    const ls = String(t).split('+').map((id) => byId.get(id)).filter((l) => l && orderable(l));
    if (!ls.length) continue;
    for (const l of ls) seq.push([l, visit]);
    sawGroup = true;
  }
  if (!seq.length) return false;
  return setVisits(plan, seq, priorities);
}

/** [line, visit] pairs in order → visits, priorities and item order. */
function setVisits(plan, seq, priorities) {
  let changed = false;
  const placed = new Set(seq.map(([l]) => l.id));
  for (const [l, v] of seq) {
    const pri = priorityFor(v, priorities);
    if (l.visit !== v) { l.visit = v; changed = true; }
    if (pri && l.priorityDefNum !== pri.defNum) { l.priorityDefNum = pri.defNum; changed = true; }
  }
  const before = plan.items.map((l) => l.id).join(',');
  plan.items = [...plan.items.filter((l) => !placed.has(l.id)), ...seq.map(([l]) => l)];
  if (plan.items.map((l) => l.id).join(',') !== before) changed = true;
  return changed;
}

/**
 * Only the office's numbered priorities stand for visits (1, 2, 3 …), in number order: the list
 * also holds words such as "Declined" or "Watch" (Ryan's office, 2026-12-17), never used for a visit.
 */
function numbered(priorities) {
  return (priorities || []).filter((d) => /^\s*\d+\s*$/.test(String(d.name))).sort((a, b) => Number(a.name) - Number(b.name));
}
function priorityFor(visit, priorities) {
  const list = numbered(priorities);
  if (!list.length || !visit) return null;
  return list[Math.min(visit, list.length) - 1];
}

/**
 * Lines with no visit yet take one from their numbered priority (priority 2 → visit 2), so the
 * order list matches the priorities Claude or the doctor gave (Ryan's test, 2026-12-17).
 */
function fillVisits(items, priorities) {
  const list = numbered(priorities);
  for (const l of items) {
    if (!orderable(l) || l.visit) continue;
    const i = list.findIndex((d) => d.defNum === l.priorityDefNum);
    if (i >= 0) l.visit = i + 1;
  }
}

// ------------------------------------------------------------------ Suggest order

const ANTERIOR = new Set([6, 7, 8, 9, 10, 11, 22, 23, 24, 25, 26, 27]);
const URGENT_DX = /abscess|pulp|pain|fractur|crack|infect|swell|necro|periapical/i;

function quadrant(n) { return n <= 8 ? 1 : n <= 16 ? 2 : n <= 24 ? 3 : 4; }
function toothNums(l) {
  const s = l.toothRange || l.tooth || '';
  return String(s).split(',').flatMap((x) => {
    const m = String(x).match(/^(\d+)-(\d+)$/);
    if (m) { const out = []; for (let n = Number(m[1]); n <= Number(m[2]); n++) out.push(n); return out; }
    return /^\d+$/.test(x) ? [Number(x)] : [];
  });
}
/** Area of a line: "ant" for anterior teeth, "q1".."q4" by quadrant, "mouth" without a tooth. */
function area(l) {
  const t = toothNums(l);
  if (!t.length) return 'mouth';
  if (t.every((n) => ANTERIOR.has(n))) return 'ant';
  return `q${quadrant(t.find((n) => !ANTERIOR.has(n)) || t[0])}`;
}
/** How deep the work is: crown/onlay/endo 4, 3+ surfaces 3, 2 surfaces 2, else 1. */
function depth(l) {
  const c = String(l.procCode || '').toUpperCase();
  if (/^D2[5-7]\d\d$|^D3\d\d\d$|^D295\d$/.test(c)) return 4;
  const s = String(l.surfaces || '').replace(/[^A-Z5]/gi, '').length;
  return s >= 3 ? 3 : s === 2 ? 2 : 1;
}
function kindOf(l, dxName) {
  const c = String(l.procCode || '').toUpperCase();
  if (/^D0|^D1/.test(c) && !toothNums(l).length) return 'first';
  if (/^D71|^D72|^D9110|^D31|^D33/.test(c) || URGENT_DX.test(dxName || '')) return 'urgent';
  if (/^D4/.test(c)) return 'perio';
  if (/^D997[2-5]|^D296[0-2]/.test(c)) return 'elective';
  if (/^D5|^D6/.test(c)) return 'prosth';
  return 'restore';
}

/**
 * Suggested order (Ryan, 2026-12-15): the chief complaint and urgent work first (with the
 * mouth-wide diagnostics), with a neighbouring tooth that also needs work; then perio; then
 * fillings and crowns one area per visit (anterior teeth together, else by quadrant), the
 * area with the deepest lesions first; then prosthetic and implant work by area; then elective.
 * `chief` is the chief-complaint teeth (Universal). Returns [line, visit] pairs.
 */
function suggest(items, { diagnoses = [], chief = [] } = {}) {
  const lines = items.filter(orderable);
  if (!lines.length) return [];
  const dxName = (l) => (diagnoses.find((d) => d.defNum === l.dxDefNum) || {}).name || '';
  const chiefSet = new Set((chief || []).map(Number).filter(Boolean));
  const kind = new Map(lines.map((l) => [l, toothNums(l).some((n) => chiefSet.has(n)) ? 'urgent' : kindOf(l, dxName(l))]));
  // Everything on a tooth goes where that tooth's main work goes (a buildup with its crown).
  const rank = { urgent: 0, first: 1, perio: 2, restore: 3, prosth: 4, elective: 5 };
  const byTooth = new Map();
  // (Single-tooth work only: a perio range or a bridge doesn't pull the teeth it covers.)
  for (const l of lines) for (const n of (l.toothRange ? [] : toothNums(l))) {
    const k = kind.get(l);
    if (k !== 'first' && k !== 'perio' && (!byTooth.has(n) || rank[k] < rank[byTooth.get(n)])) byTooth.set(n, k);
  }
  for (const l of lines) {
    const t = l.toothRange ? [] : toothNums(l);
    if (t.length && kind.get(l) !== 'perio') kind.set(l, t.map((n) => byTooth.get(n)).filter(Boolean).sort((a, b) => rank[a] - rank[b])[0] || kind.get(l));
  }
  // A neighbouring tooth in the same quadrant with fillings or crowns joins the urgent visit.
  const urgentTeeth = new Set(lines.filter((l) => kind.get(l) === 'urgent').flatMap(toothNums));
  for (const l of lines) {
    if (kind.get(l) !== 'restore') continue;
    const t = toothNums(l);
    if (t.length === 1 && [t[0] - 1, t[0] + 1].some((n) => urgentTeeth.has(n) && quadrant(n) === quadrant(t[0]))) kind.set(l, 'urgent');
  }
  const visits = [];
  const urgent = lines.filter((l) => kind.get(l) === 'urgent');
  const first = lines.filter((l) => kind.get(l) === 'first');
  if (urgent.length || first.length) visits.push([...first, ...urgent]);
  const perio = lines.filter((l) => kind.get(l) === 'perio');
  if (perio.length) visits.push(perio);
  for (const k of ['restore', 'prosth']) {
    const areas = new Map();
    for (const l of lines.filter((x) => kind.get(x) === k)) {
      const a = area(l);
      if (!areas.has(a)) areas.set(a, []);
      areas.get(a).push(l);
    }
    const order = [...areas.entries()].sort((x, y) => Math.max(...y[1].map(depth)) - Math.max(...x[1].map(depth))
      || ['q1', 'q2', 'q3', 'q4', 'ant', 'mouth'].indexOf(x[0]) - ['q1', 'q2', 'q3', 'q4', 'ant', 'mouth'].indexOf(y[0]));
    for (const [, ls] of order) visits.push(ls.sort((a, b) => depth(b) - depth(a) || (toothNums(a)[0] || 0) - (toothNums(b)[0] || 0)));
  }
  const elective = lines.filter((l) => kind.get(l) === 'elective');
  if (elective.length) visits.push(elective);
  // Lines on the same tooth stay next to each other, main work first.
  const out = [];
  visits.forEach((ls, i) => {
    const seen = new Set();
    for (const l of ls) {
      if (seen.has(l)) continue;
      const k = keyOf(l);
      for (const m of ls.filter((x) => keyOf(x) === k)) { seen.add(m); out.push([m, i + 1]); }
    }
  });
  return out;
}

function applySuggestion(plan, priorities, opts) {
  const seq = suggest(plan.items, opts);
  return seq.length ? setVisits(plan, seq, priorities) : false;
}

module.exports = { numbered, fillVisits, orderable, groups, applyOrder, applySuggestion, suggest, priorityFor, area, depth };
