'use strict';
// The tracker's own fields on a case (lib/store.js), checked and changed here. Same
// shape as the old Hostinger app's cases:
//   type, teeth[], fields{}, steps[{ l, done, by, at }], notes, rush, hold, remake, remakeReason,
//   labNo, tracking, comms[{ at, by, text }], log[{ at, by, what }]

const { FIELDS, DEFAULT_TYPES, DEFAULT_OUT, matCfg } = require('./library');
const { MAX_TEXT } = require('./store');

// Labs made here, until Settings → Labs made here says otherwise: "In-House", "IN-HOUSE NIGHTGUARD", "TDC IMPLANT CROWN"…
const IN_HOUSE = /in[\s-]?house|cerec|^tdc\b/i;
/** Outside-lab steps that Open Dental doesn't already keep (it has sent, received, checked). */
const OUT_DEFAULT = DEFAULT_OUT.filter((s) => !/shipped|back in office|checked/i.test(s));

const types = (settings) => (Array.isArray(settings.types) && settings.types.length ? settings.types : DEFAULT_TYPES);
const outSteps = (settings) => (Array.isArray(settings.outSteps) ? settings.outSteps : OUT_DEFAULT);
const isInHouse = (labName, settings = {}) => (Array.isArray(settings.inHouseLabs) ? settings.inHouseLabs.includes(String(labName || '')) : IN_HOUSE.test(String(labName || '')));

/** Where a case stands, the Hostinger app's way: cases made here go by their steps; outside-lab
 * cases by Open Dental's sent / received / checked. Ready wins over late. */
function caseState(c, e, settings, today) {
  const inHouse = isInHouse(c.lab, settings);
  const steps = (e && e.steps) || [];
  const allDone = steps.length > 0 && steps.every((x) => x.done);
  const ready = Boolean(c.checked) || (inHouse && allDone);
  const late = !ready && Boolean(c.due) && c.due < today && (inHouse || !c.received);
  const group = ready ? 'ready' : late ? 'late' : inHouse ? (steps.some((x) => x.done) ? 'making' : 'tostart') : c.received ? 'tocheck' : c.sent ? 'atlab' : 'notsent';
  return { inHouse, ready, late, group, allDone };
}
const typeOf = (settings, id) => types(settings).find((t) => t.id === id) || null;

const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

// Tooth numbers (Ryan, 2026-12-16): teeth are kept as Universal (1-32, primary A-T) and shown and
// typed in the office's numbering from Dashboard → Settings → Office → Tooth numbers (CONTRACT §8
// TDC_TEETH): "fdi" shows FDI (ISO) two-digit numbers; "universal" and "match" (Open Dental's own,
// Universal at TDC; it can't be read yet) show Universal. server.js sets it from module.env.
let NUMBERING = 'universal';
const setNumbering = (v) => { NUMBERING = v === 'fdi' ? 'fdi' : 'universal'; };
const numbering = () => NUMBERING;
const PRIMARY = 'ABCDEFGHIJKLMNOPQRST';
/** Universal → FDI: 1→18 … 8→11, 9→21 … 16→28, 17→38 … 24→31, 25→41 … 32→48; A→55 … E→51, F→61 … J→65, K→75 … O→71, P→81 … T→85. */
function toFdi(t) {
  if (typeof t === 'number') return t <= 8 ? 19 - t : t <= 16 ? 12 + t : t <= 24 ? 55 - t : 16 + t;
  const i = PRIMARY.indexOf(t);
  return i < 5 ? 55 - i : i < 10 ? 56 + i : i < 15 ? 85 - i : 66 + i;
}
const FROM_FDI = new Map();
for (let n = 1; n <= 32; n++) FROM_FDI.set(toFdi(n), n);
for (const c of PRIMARY) FROM_FDI.set(toFdi(c), c);

/** FDI "16, 26, 31-33" → Universal [3, 14, 24, 25, 26]; a range stays in one quadrant. */
function parseFdi(text) {
  const out = [];
  for (const part of String(text || '').split(/[\s,;#]+/).filter(Boolean)) {
    const r = /^(\d)(\d)-(\d)?(\d)$/.exec(part);
    if (r) {
      const q = r[1]; const a = Number(r[2]); const b = Number(r[4]);
      if ((r[3] && r[3] !== q) || a > b) return null;
      for (let n = a; n <= b; n++) { const u = FROM_FDI.get(Number(q + n)); if (u === undefined) return null; out.push(u); }
    } else if (/^\d\d$/.test(part) && FROM_FDI.has(Number(part))) out.push(FROM_FDI.get(Number(part)));
    else return null;
  }
  return [...new Set(out)].slice(0, 32);
}

/** Teeth typed in the office's numbering → Universal; null when something isn't a tooth. */
function parseTeeth(text, system = NUMBERING) {
  if (system === 'fdi') return parseFdi(text);
  return parseUniversal(text);
}

/** "3, 14-15, A" → [3, 14, 15, "A"]; Universal numbers 1–32 and primary A–T only. */
function parseUniversal(text) {
  const out = [];
  for (const part of String(text || '').split(/[\s,;#]+/).filter(Boolean)) {
    const r = /^(\d{1,2})-(\d{1,2})$/.exec(part);
    if (r) {
      const a = Number(r[1]); const b = Number(r[2]);
      if (a < 1 || b > 32 || a > b || b - a > 31) return null;
      for (let n = a; n <= b; n++) out.push(n);
    } else if (/^\d{1,2}$/.test(part) && Number(part) >= 1 && Number(part) <= 32) out.push(Number(part));
    else if (/^[A-Ta-t]$/.test(part)) out.push(part.toUpperCase());
    else return null;
  }
  return [...new Set(out)].slice(0, 32);
}
/** For showing: "#3, #14" in Universal, "16, 26" in FDI. */
const teethLabel = (teeth, system = NUMBERING) => (Array.isArray(teeth) ? teeth.map((t) => (system === 'fdi' ? String(toFdi(t)) : typeof t === 'number' ? `#${t}` : t)).join(', ') : '');
/** For a Teeth field: "3, 14" in Universal, "16, 26" in FDI. */
const teethInput = (teeth, system = NUMBERING) => (Array.isArray(teeth) ? teeth.map((t) => (system === 'fdi' ? String(toFdi(t)) : String(t))).join(', ') : '');
const teethHint = (system = NUMBERING) => (system === 'fdi' ? 'e.g. 16, 21-23 (FDI)' : 'e.g. 3, 14-15');

/** The checklist a case should have: its type's steps in-house, the outside list otherwise. Done steps are kept by name. */
function stepsFor(extras, settings, inHouse) {
  const t = typeOf(settings, extras.type);
  const names = inHouse ? (t ? t.steps : []) : outSteps(settings);
  const old = new Map((extras.steps || []).map((s) => [s.l, s]));
  return names.map((l) => {
    const s = old.get(l);
    return s && s.done ? { l, done: true, by: s.by || '', at: s.at || 0 } : { l, done: false };
  });
}

/** A case's extras ready to show: steps filled in even if never saved. */
function view(extras, settings, inHouse) {
  const e = extras ? { ...extras } : {};
  e.steps = Array.isArray(e.steps) && e.steps.length ? e.steps : stepsFor(e, settings, inHouse);
  e.fields = e.fields || {};
  e.comms = e.comms || [];
  e.teeth = e.teeth || [];
  return e;
}

/** Save the Case details form. Returns { extras, changed[] } or throws { code: 'bad_input' }. */
function applyDetails(extras, form, { settings, inHouse, by, at }) {
  const bad = (m) => { throw Object.assign(new Error(m), { code: 'bad_input' }); };
  const e = { ...extras };
  const changed = [];
  const set = (k, v, label) => { if (JSON.stringify(e[k] ?? '') !== JSON.stringify(v ?? '')) { e[k] = v; changed.push(label); } };

  const typeId = clean(form.get('type'), 40);
  if (typeId && !typeOf(settings, typeId)) bad('Unknown case type.');
  const typeChanged = (e.type || '') !== typeId;
  set('type', typeId || undefined, 'case type');
  const t = typeOf(settings, typeId);

  const teeth = parseTeeth(form.get('teeth'));
  if (teeth === null) bad('Teeth: use tooth numbers 1–32 or letters A–T, like "3, 14-15".');
  set('teeth', teeth, 'teeth');

  const fields = {};
  for (const k of (t ? t.fields : ['shade', 'material'])) {
    if (!FIELDS[k]) continue;
    const v = clean(form.get('f_' + k), 120);
    if (!v) continue;
    if (FIELDS[k].opts && !FIELDS[k].opts.includes(v)) bad(`${FIELDS[k].label}: pick one of the choices.`);
    if (FIELDS[k].num && !/^\d{1,2}(\.\d{1,2})?$/.test(v)) bad(`${FIELDS[k].label}: a number, like 4.1.`);
    fields[k] = v;
  }
  // A new case type fills in its usual material if none was chosen (as the Hostinger app does).
  if (typeChanged && t && !fields.material && t.fields.includes('material') && matCfg(t).def) fields.material = matCfg(t).def;
  set('fields', fields, 'details');

  set('rush', form.get('rush') === 'on' || undefined, 'rush');
  set('hold', form.get('hold') === 'on' || undefined, 'on hold');
  const remake = form.get('remake') === 'on';
  set('remake', remake || undefined, 'remake');
  set('remakeReason', remake ? clean(form.get('remakeReason'), 200) || undefined : undefined, 'remake reason');
  // Cases made here have no lab case # or tracking # (Ryan, 2026-12-16): the form leaves them out, so keep what's there.
  if (form.has('labNo')) set('labNo', clean(form.get('labNo'), 60) || undefined, 'lab case #');
  if (form.has('tracking')) set('tracking', clean(form.get('tracking'), 80) || undefined, 'tracking #');
  set('notes', clean(form.get('notes'), MAX_TEXT) || undefined, 'notes');

  if (typeChanged) e.steps = stepsFor(e, settings, inHouse);
  if (changed.length) e.log = [...(e.log || []), { at, by, what: `Changed ${changed.join(', ')}` }].slice(-200);
  return { extras: e, changed };
}

/** Tick or untick step i. */
function setChecked(extras, i, done, { settings, inHouse, by, at }) {
  const e = { ...extras };
  e.steps = Array.isArray(e.steps) && e.steps.length ? e.steps.map((s) => ({ ...s })) : stepsFor(e, settings, inHouse);
  const s = e.steps[i];
  if (!s) throw Object.assign(new Error('No such step.'), { code: 'bad_input' });
  if (Boolean(s.done) === done) return { extras: e, changed: false };
  e.steps[i] = done ? { l: s.l, done: true, by, at } : { l: s.l, done: false };
  e.log = [...(e.log || []), { at, by, what: `${done ? 'Checked' : 'Unchecked'} "${s.l}"` }].slice(-200);
  return { extras: e, changed: true };
}

/**
 * This case's own steps from the Edit steps box (Ryan, 2026-12-16): one per line, to add,
 * remove, rename or reorder them for this case only (its case type keeps its steps). A step
 * that keeps its name keeps its tick. Empty = back to the case type's steps.
 */
function setSteps(extras, text, { settings, inHouse, by, at }) {
  const cur = view(extras, settings, inHouse).steps;
  const ticks = new Map(cur.filter((s) => s.done).map((s) => [s.l.toLowerCase(), s]));
  const seen = new Set();
  let names = String(text || '').split(/\r?\n/).map((l) => clean(l, 120)).filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
  if (names.length > 60) throw Object.assign(new Error('A case can have 60 steps at most.'), { code: 'bad_input' });
  const back = !names.length;
  if (back) names = stepsFor({ ...extras, steps: [] }, settings, inHouse).map((s) => s.l);
  const steps = names.map((l) => { const t = ticks.get(l.toLowerCase()); return t ? { l, done: true, by: t.by || '', at: t.at || 0 } : { l, done: false }; });
  const before = cur.map((s) => s.l);
  if (JSON.stringify(before) === JSON.stringify(names)) return { extras: { ...extras, steps: cur }, changed: false };
  const added = names.filter((l) => !before.some((b) => b.toLowerCase() === l.toLowerCase()));
  const removed = before.filter((l) => !names.some((n) => n.toLowerCase() === l.toLowerCase()));
  const what = back ? 'Steps back to the case type\'s' : ['Changed the steps', added.length ? `added ${added.map((l) => `"${l}"`).join(', ')}` : '', removed.length ? `removed ${removed.map((l) => `"${l}"`).join(', ')}` : ''].filter(Boolean).join(': ').replace(/: (removed)/, '; $1');
  return { extras: { ...extras, steps, log: [...(extras.log || []), { at, by, what }].slice(-200) }, changed: true };
}

/** Add a lab message (a call, an email, what the lab said). */
function addComm(extras, text, { by, at }) {
  const t = clean(text, 2000);
  if (!t) throw Object.assign(new Error('Write the message first.'), { code: 'bad_input' });
  return { ...extras, comms: [...(extras.comms || []), { at, by, text: t }].slice(-200) };
}

module.exports = { caseState, IN_HOUSE, types, typeOf, outSteps, isInHouse, parseTeeth, teethLabel, teethInput, teethHint, setNumbering, numbering, toFdi, stepsFor, view, applyDetails, setChecked, setSteps, addComm, OUT_DEFAULT };
