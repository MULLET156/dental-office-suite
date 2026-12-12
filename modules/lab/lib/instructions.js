'use strict';
// Open Dental's lab case instructions as the case's shared record (Ryan, 2026-12-12).
//
// Staff type a few words into Open Dental's instructions ("crown #3 A2 emax", "NG upper",
// "TB NP 3.5 GH1 straumann blt 4.1x10"). read() finds the case type and details in that
// text, so a new case arrives in the tracker already sorted. summary() writes the tracker's
// view back as a tidy block at the top of the instructions, with what staff typed kept
// below "== Notes ==", so Open Dental shows how the case is doing without opening the module.
// Everything here is pure: no Open Dental calls, nothing logged.

const { SHADES, FIELDS } = require('./library');
const { parseTeeth, typeOf, types, teethLabel } = require('./extras');

const HEAD = '== Lab Tracker ==';
const NOTES = '== Notes ==';

/** What staff typed: everything except the tracker's own block. */
function notesOf(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n');
  const h = t.indexOf(HEAD);
  if (h < 0) return t.trim();
  const before = t.slice(0, h).trim();
  const n = t.indexOf(NOTES, h);
  const after = n < 0 ? '' : t.slice(n + NOTES.length).trim();
  return [before, after].filter(Boolean).join('\n');
}

// Words staff use for each standard case type, most specific first.
const TYPE_WORDS = [
  ['impcrown', /\bimplant\s*(crown|cr)\b|\bscrew[-\s]?retained\b|\bi[-\s]?crown\b|\bimp\s*cr\b/i],
  ['abut', /\b(custom\s*)?abut(ment)?\b/i],
  ['guide', /\bsurgical\s*guide\b|\bimplant\s*(plan|guide)\b|\bguide\b/i],
  ['healret', /\bhealing\s*retainer\b|\btemporary\s*smile\b/i],
  ['immdenture', /\bimmediate\s*denture\b|\bimm\.?\s*denture\b/i],
  ['fulldenture', /\b(full|complete)\s*denture\b|\bFU?D\b|\bFLD\b|\bdenture\b/i],
  ['partial', /\bpartial\b|\bflipper\b|\bvalplast\b|\bflex(ible)?\s*(base|partial)?\b|\bRPD\b/i],
  ['nightguard', /\bnight\s*-?\s*guard\b|\bNG\b|\bocclusal\s*guard\b|\bsplint\b|\bbite\s*guard\b/i],
  ['retainer', /\bretainer\b|\bessix\b/i],
  ['model', /\bmodel\b|\bprint(ed)?\s*model\b/i],
  ['mockup', /\bmock[-\s]?up\b|\btry[-\s]?in\b/i],
  ['smiledesign', /\bsmile\s*design\b|\bSD\b/i],
  ['temp', /\btemp(orary|orarie?s)?\b|\bprovisional\b|\bPMMA\b/i],
  ['bridge', /\bbridge\b|\bFPD\b|\b\d{1,2}\s*[x-]\s*\d{1,2}\s*bridge\b/i],
  ['crown', /\bcrown\b|\bcr\b|\bcerec\b|\bonlay\b|\binlay\b/i],
];

const MATERIALS = [
  [/\be\.?\s*max\b|\bemax\b/i, 'e.max CAD'],
  [/\bzirc(onia)?\b|\bkatana\b|\bcercon\b|\bmtl\b/i, 'Zirconia'],
  [/\bceltra\b/i, 'Celtra Duo'],
  [/\bempress\b/i, 'Empress CAD'],
  [/\btelio\b|\bpmma\b/i, 'Telio CAD (PMMA)'],
  [/\bsprint\s*ray\s*ceramic\b/i, 'SprintRay Ceramic Crown'],
  [/\bhard\b.*\bguard\b|\bfirm\b/i, 'NightGuard Firm'],
  [/\bsoft\b|\bflex\s*guard\b/i, 'NightGuard Flex'],
];

const SYSTEMS = [
  [/\bblue\s*sky\b|\bBSB\b/i, 'Blue Sky Bio'],
  [/\bnobel\b/i, 'Nobel Biocare'],
  [/\bstraumann\b.*\bTLX\b|\bTLX\b/i, 'Straumann TLX'],
  [/\bstraumann\b|\bBLT\b/i, 'Straumann BLT'],
  [/\bneodent\b/i, 'Neodent'],
  [/\bzimmer\b/i, 'Zimmer Biomet'],
  [/\bbiohorizons?\b/i, 'BioHorizons'],
  [/\bhiossen\b/i, 'Hiossen'],
  [/\bMIS\b/, 'MIS'],
  [/\bmegagen\b/i, 'Megagen'],
  [/\bdentium\b/i, 'Dentium'],
  [/\bimplant\s*direct\b/i, 'Implant Direct'],
];

/** The case type these words point to, among the office's case types that are on. */
function findType(text, settings) {
  const list = types(settings).filter((t) => !t.off);
  // 1. the office's own type names, longest first ("Implant crown (Ti-base)" before "Crown")
  const byName = [...list].sort((a, b) => b.name.length - a.name.length).find((t) => {
    const name = t.name.replace(/\s*\(.*\)\s*$/, '').trim();
    return name.length >= 4 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')}\\b`, 'i').test(text);
  });
  if (byName) return byName;
  // 2. the usual words for the standard types
  for (const [id, re] of TYPE_WORDS) {
    const t = list.find((x) => x.id === id);
    if (t && re.test(text)) return t;
  }
  return null;
}

function findTeeth(text) {
  // Only numbers marked as teeth: "#3", "#14-15", "#14, 15", "tooth 30", "teeth 6-11"
  const out = [];
  const re = /(?:#|\btooth\s*#?|\bteeth\s*#?|\bon\s*#)\s*(\d{1,2}(?:\s*[-,&/]\s*#?\d{1,2})*)/gi;
  let m;
  while ((m = re.exec(text))) {
    const t = parseTeeth(m[1].replace(/[&/]/g, ',').replace(/#/g, ''));
    if (t) out.push(...t);
  }
  return [...new Set(out)].slice(0, 32);
}

function findShade(text) {
  const m = /\bshade\s*[:\-]?\s*([A-D][1-4](?:\.5)?|BL[1-4]|OM[1-3])\b/i.exec(text)
    || /\b([A-D][1-4](?:\.5)?|BL[1-4]|OM[1-3])\b/.exec(text);
  if (!m) return '';
  const v = m[1].toUpperCase();
  return SHADES.includes(v) ? v : '';
}

function findArch(text) {
  const up = /\b(upper|maxillary|max|UA|U)\b/i.test(text) && !/\bmax\s*\d/i.test(text);
  const low = /\b(lower|mandibular|mand|LA|L)\b/i.test(text);
  if ((up && low) || /\bboth\s*arch(es)?\b/i.test(text)) return 'Both';
  return up ? 'Upper' : low ? 'Lower' : '';
}

/** "TB NP 3.5 GH 1.0": the size words right after Ti-base, nothing past them (not the shade). */
function findTibase(text) {
  const m = /\b(?:ti[-\s]?base|tibase|TB)\b\s*[:\-]?\s*([^,;\n]{1,60})/i.exec(text);
  if (!m) return '';
  const SIZE = /^(NP|RP|WP|SP|NC|RC|GH|H|post|mm|\d{1,2}(\.\d{1,2})?(mm)?|GH\d(\.\d)?|H\d(\.\d)?|[·/-])$/i;
  const words = [];
  for (const w of m[1].trim().split(/\s+/)) { if (!SIZE.test(w)) break; words.push(w); }
  return words.join(' ');
}

/**
 * What the instructions say, for a case type's fields.
 * Returns { type, teeth, fields, rush, due, found: [labels] } (only what was found).
 */
function read(text, settings) {
  const notes = notesOf(text).replace(/^CANCELLED\b[:\s-]*/i, '');
  const out = { type: null, teeth: [], fields: {}, rush: false, due: '', found: [] };
  if (!notes) return out;
  const t = findType(notes, settings);
  if (t) { out.type = t.id; out.found.push('case type'); }
  out.teeth = findTeeth(notes);
  if (out.teeth.length) out.found.push('teeth');
  const want = t ? t.fields : ['shade', 'material'];
  const put = (k, v) => { if (v && want.includes(k) && FIELDS[k]) { out.fields[k] = v; out.found.push(FIELDS[k].label.replace(/ \(mm\)$/, '').toLowerCase()); } };
  put('shade', findShade(notes));
  put('material', (MATERIALS.find(([re]) => re.test(notes)) || [])[1]);
  put('implantSystem', (SYSTEMS.find(([re]) => re.test(notes)) || [])[1]);
  const size = /\b(\d(?:\.\d)?)\s*(?:mm)?\s*[x×]\s*(\d{1,2}(?:\.\d)?)\s*(?:mm)?\b/i.exec(notes);
  if (size) { put('implantDia', size[1]); put('implantLen', size[2]); }
  put('tibase', findTibase(notes));
  put('arch', want.includes('arch') ? findArch(notes) : '');
  put('sleeve', ((/\b(\d(?:\.\d)?\s*mm\s*sleeve[^,;\n]{0,30})/i.exec(notes) || [])[1] || '').trim());
  put('mold', ((/\bmold\s*[:\-]?\s*([A-Z0-9/ ]{1,12})\b/i.exec(notes) || [])[1] || '').trim());
  if (/\b(rush|asap|stat|urgent)\b/i.test(notes)) { out.rush = true; out.found.push('rush'); }
  const due = /\b(?:due|need(?:ed)?\s*by|seat(?:ing)?|by)\s*[:\-]?\s*((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?(?:\s+\d{1,2}\/\d{1,2})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i.exec(notes);
  if (due) out.due = due[1];
  return out;
}

/**
 * The tracker's fields, filled in from the instructions where nothing is set yet. Never
 * overwrites what staff set; fromOd lists what came from the instructions, for the case page.
 */
function fill(extras, text, settings) {
  const e = extras ? { ...extras } : {};
  if (e.readOd) return e; // already looked at once; staff own it from then on
  const r = read(text, settings);
  if (!r.found.length) return e;
  const from = [];
  if (!e.type && r.type) { e.type = r.type; from.push('case type'); }
  if ((!e.teeth || !e.teeth.length) && r.teeth.length) { e.teeth = r.teeth; from.push('teeth'); }
  const t = typeOf(settings, e.type);
  const allowed = t ? t.fields : ['shade', 'material'];
  const fields = { ...(e.fields || {}) };
  for (const [k, v] of Object.entries(r.fields)) {
    if (allowed.includes(k) && !fields[k]) { fields[k] = v; from.push(FIELDS[k].label.replace(/ \(mm\)$/, '').toLowerCase()); }
  }
  e.fields = fields;
  if (r.rush && e.rush === undefined) { e.rush = true; from.push('rush'); }
  if (from.length) e.fromOd = from;
  return e;
}

const DONE = '[x]';
const TODO = '[ ]';

/**
 * The tidy block for Open Dental: type, teeth and details; where the case is; its steps
 * and what's next; then staff's own notes. Plain text, short lines, no patient details
 * (Open Dental already knows whose case it is).
 */
function summary({ c, e, st, list, settings, today, dayLabel }) {
  const t = typeOf(settings, e.type);
  const lines = [HEAD];
  const what = [t ? t.name : 'Case type not set', e.teeth && e.teeth.length ? teethLabel(e.teeth) : ''];
  for (const k of (t ? t.fields : ['shade', 'material'])) {
    const v = e.fields && e.fields[k];
    if (v && FIELDS[k]) what.push(k === 'shade' ? `Shade ${v}` : k === 'tibase' ? `Ti-base ${v}` : k === 'implantDia' ? `${v} mm wide` : k === 'implantLen' ? `${v} mm long` : v);
  }
  lines.push(what.filter(Boolean).join(' | '));
  const flags = [e.rush ? 'RUSH' : '', e.hold ? 'ON HOLD' : '', e.remake ? `REMAKE${e.remakeWhy ? ': ' + e.remakeWhy : ''}` : ''].filter(Boolean);
  const done = list.filter((s) => s.done).length;
  const state = st.ready ? 'Ready to deliver' : st.late ? 'Overdue' : st.inHouse ? (done ? 'Being made here' : 'Not started') : c.received ? 'Back from the lab' : c.sent ? 'At the lab' : 'Not sent yet';
  const when = c.due ? `${st.inHouse ? 'Ready by' : 'Due back'} ${dayLabel(c.due, today)}` : '';
  lines.push([...flags, state, when, list.length ? `${done}/${list.length} steps` : ''].filter(Boolean).join(' | '));
  if (list.length) {
    lines.push(...list.map((s) => `${s.done ? DONE : TODO} ${s.l}`));
    let k = -1; list.forEach((s, i) => { if (s.done) k = i; }); // the case page's "Next": first not done after the last done
    const next = list.slice(k + 1).find((s) => !s.done) || list.find((s) => !s.done);
    if (next && !st.ready) lines.push(`Next: ${next.l}`);
  }
  const notes = notesOf(c.instructions);
  lines.push(NOTES);
  if (notes) lines.push(notes);
  // Plain ASCII where we can: Open Dental's database may not keep other characters.
  return lines.join('\n').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u00b7/g, '|').slice(0, 4800);
}

module.exports = { read, fill, summary, notesOf, HEAD, NOTES };
