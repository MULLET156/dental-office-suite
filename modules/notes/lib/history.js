'use strict';
// Predictions from the patient's own history (Ryan, 2026-12-14): what earlier notes already say
// that today's note can reuse, so fewer blanks are left. Pure functions over Open Dental's
// procedures and procedure notes for the one patient; nothing is stored or logged.
//
// Each prediction says where it came from ("Mar 2, 2026 note, #3") and is shown in the draft as
// a pick the reviewer can change with one tap. Never a guess beyond what a note says.
//
//   Shade        last shade written for the same tooth (then for the same arch, then any tooth)
//   Implant      the implant placed on this tooth ("Bio|Max 4.0 x 10 mm" or "4.0 x 10 mm")
//   Abutment     the Ti-base on this tooth (TrueBase GH2, SkyBase 2.8 mm)
//   Dx           the diagnosis written for this procedure or tooth before today (plan note, exam)
//   ImplantPlaced  when the implant on this tooth was placed (chart: completed D6010)            (0.28.0)
//   DxCrown        why a crown: Treatment Planner's exam diagnosis for the tooth, or "replacement
//                  of a failing crown" when the chart has an older crown on it
//   CrownFindings  "replacing the crown placed about 2015" from the chart
//   SrpDate        (patient) the last SRP or perio surgery in the chart
//   Anesthetic / Topical: a deviation from the usual the patient needed before (plain anesthetic,
//                no epinephrine, no topical), as a pick plus a warning

const SHADE_RE = /\bshade\s*[:=]?\s*((?:[A-D][1-4](?:\.5)?)|(?:BL\s?\d)|(?:OM\d)|(?:0M\d)|(?:[1-5]M[1-3](?:\.5)?))\b/i;
const IMPLANT_RE = /\b(\d(?:\.\d{1,2})?)\s*(?:mm\s*)?x\s*(\d{1,2}(?:\.\d)?)\s*mm\b/i;
const TIBASE_RE = /\b(true\s?base[^.\n,;]{0,20}?GH\s?\d|GH\s?\d[^.\n,;]{0,10}true\s?base|sky\s?base[^.\n,;]{0,12}?\d(?:\.\d)?\s*mm|\d(?:\.\d)?\s*mm\s*sky\s?base)/i;
const DX_RE = /\b(?:dx|diagnosis)\s*[:\-]\s*([^\n]{3,120}?)(?=\.\s|\.$|\n|$)/i;
const PLAIN_RE = /\b(citanest plain|prilocaine[^.\n]{0,20}plain|mepivacaine|carbocaine|without epi(?:nephrine)?|no epi(?:nephrine)?|plain (?:local|anesthetic))\b/i;
const NO_TOPICAL_RE = /\b(no topical|topical (?:not used|declined|omitted))\b/i;
const IMPLANT_CODES = /^D6010/;

const ymd = (s) => String(s || '').slice(0, 10);
const shiftYears = (d, y) => `${Number(d.slice(0, 4)) + y}${d.slice(4, 10)}`;
// Kinds of work, so a filling's diagnosis isn't offered for a crown (and the other way round).
function family(code) {
  const c = String(code || '');
  if (/^D2(1|3[39]|4)\d\d$|^D23\d\d$/.test(c)) return 'filling';
  if (/^D295[0-4]$/.test(c)) return 'buildup';
  if (/^D2(5|6|7|8)\d\d$|^N27\d\d$|^D6(2[0-9]|7[0-9])\d$/.test(c)) return 'crown';
  if (/^D7(1|2)\d\d$/.test(c)) return 'extraction';
  if (/^D60\d\d$/.test(c)) return 'implant';
  if (/^D3\d\d\d$/.test(c)) return 'endo';
  if (/^D9944$|^D994[56]$/.test(c)) return 'guard';
  return '';
}
/** The "Dx:" for this tooth in a note: from the note's part that names #tooth; a note naming no tooth
 *  at all counts as one part. A part naming other teeth but not this one never counts. */
function dxForTooth(text, tooth) {
  const parts = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  const names = (p) => [...p.matchAll(/#\s?(\d{1,2}|[A-T])\b/g)].map((m) => m[1]);
  const anyTooth = parts.some((p) => names(p).length);
  for (const p of parts) {
    const n = names(p);
    if (anyTooth && !n.includes(String(tooth))) continue;
    const m = p.match(DX_RE);
    if (m) return clean(m[1]).replace(/[.;,\s]+$/, '');
  }
  return '';
}
const DONE = new Set(['C', 'EC', 'EO', '2', '3', '4']); // complete, existing current, existing other
const realDate = (s) => /^(19|20)\d{2}-\d{2}-\d{2}/.test(ymd(s));
const monthYear = (s) => new Date(`${ymd(s)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
// A diagnosis in words → the Reason for the crown option it matches, or '' (not a crown reason).
function crownOption(said) {
  const t = String(said || '').toLowerCase();
  if (/crack/.test(t)) return 'cracked tooth';
  if (/fractur|broken|missing cusp|lost cusp/.test(t)) return 'fractured cusp';
  if (/recurrent|under (an |the )?(existing |old )?(filling|restoration|crown)/.test(t)) return 'recurrent caries under an existing restoration';
  if (/failing|defective|open margin|leaking/.test(t)) return /crown/.test(t) ? 'replacement of a failing crown' : 'large failing restoration';
  if (/root canal|rct|endodontic/.test(t)) return 'endodontically treated tooth needing cuspal coverage';
  if (/caries|decay/.test(t) && /crown|extensive|large|cusp/.test(t)) return 'extensive caries';
  return '';
}
/** Treatment Planner's exam notes in the plans' notes, newest first: [{ date, text }] on or before `day`. */
function examNotes(plans, day) {
  const out = [];
  for (const p of Array.isArray(plans) ? plans : []) {
    const lines = String((p && p.Note) || '').replace(/\r\n?/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].trim().match(/^Exam note \(Treatment Planner, (\d{4}-\d{2}-\d{2})\):$/);
      if (!m || (day && m[1] > day)) continue;
      const body = [];
      for (let j = i + 1; j < lines.length && !/^\s*Treatment plan drafted with Treatment Planner/i.test(lines[j]) && !/^Exam note \(Treatment Planner,/.test(lines[j].trim()); j++) body.push(lines[j]);
      out.push({ date: m[1], text: body.join('\n') });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
const nice = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'an earlier');
const arch = (t) => { const n = Number(t); return n >= 1 && n <= 16 ? 'upper' : n >= 17 && n <= 32 ? 'lower' : ''; };
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * history: { procs: od_get_procedures results (any status), notes: od_get_procedure_notes results }
 * today: [{ code, tooth, surfaces, ProcNum? }] today's procedures; day: 'YYYY-MM-DD'.
 * Returns { byTooth: Map(tooth → {Shade, Implant, Abutment, Dx}), patient: {Anesthetic, Topical}, warnings }.
 * Each value is { value, from }.
 */
function predict(history = {}, today = [], day = '') {
  const procs = Array.isArray(history.procs) ? history.procs : [];
  const notes = Array.isArray(history.notes) ? history.notes : [];
  const byProc = new Map(procs.map((p) => [Number(p.ProcNum), p]));
  // Earlier notes only (never today's own drafts), newest first.
  const past = notes
    .map((n) => {
      const p = byProc.get(Number(n.ProcNum)) || {};
      return { text: String(n.Note || ''), date: ymd(n.EntryDateTime || p.ProcDate), procNum: Number(n.ProcNum), tooth: String(p.ToothNum || '').trim(), code: String(p.procCode || p.ProcCode || '') };
    })
    .filter((n) => n.text && (!day || n.date < day))
    .sort((a, b) => b.date.localeCompare(a.date));

  // Treatment Planner's exam diagnoses by tooth (newest exam first, on or before the visit day).
  const examDx = new Map();
  for (const ex of examNotes(history.plans, day).filter((e) => !day || e.date >= shiftYears(day, -1))) {
    for (const m of ex.text.matchAll(/^\s*-\s*#\s?(\d{1,2}|[A-T])\b[^:\n]*:\s*([^\n]+)$/gim)) {
      const tooth = m[1]; const said = clean(m[2]);
      if (examDx.has(tooth) || /^plan:/i.test(said)) continue;
      const opt = crownOption(said);
      if (opt) examDx.set(tooth, { value: `${opt} (${said.replace(/\.$/, '')})`, from: `Treatment Planner exam, ${nice(ex.date)}` });
    }
  }

  const byTooth = new Map();
  for (const t of today) {
    const tooth = String(t.tooth || '').trim();
    if (!tooth) continue;
    const out = {};
    const mentions = (n) => n.tooth === tooth || new RegExp(`#\\s?${tooth}\\b`).test(n.text);
    const sameTooth = past.filter(mentions);
    // Shade: same tooth, then same arch, then any (most recent).
    const shadeIn = (list) => { for (const n of list) { const m = n.text.match(SHADE_RE); if (m) return { value: m[1].replace(/\s/g, '').toUpperCase(), from: `${nice(n.date)} note, #${n.tooth || tooth}` }; } return null; };
    out.Shade = shadeIn(sameTooth) || shadeIn(past.filter((n) => n.tooth && arch(n.tooth) === arch(tooth))) || shadeIn(past);
    if (out.Shade && !sameTooth.some((n) => SHADE_RE.test(n.text))) out.Shade.from += ' (another tooth)';
    // Implant and Ti-base on this tooth.
    for (const n of sameTooth) {
      if (!out.Implant && (IMPLANT_CODES.test(n.code) || /implant/i.test(n.text))) {
        const m = n.text.match(IMPLANT_RE);
        if (m) out.Implant = { value: `${/bio\s?\|?\s?max/i.test(n.text) ? 'Blue Sky Bio Bio|Max, ' : ''}${m[1]} x ${m[2]} mm`, from: `${nice(n.date)} note, #${tooth}` };
      }
      if (!out.Abutment) {
        const m = n.text.match(TIBASE_RE);
        if (m) out.Abutment = { value: clean(m[1]).replace(/\s?GH\s?(\d)/i, ' GH$1'), from: `${nice(n.date)} note, #${tooth}` };
      }
    }
    // Diagnosis written before today (Ryan, 2026-12-17: a wrong one showed for a #5): the procedure's
    // own earlier note, then the tooth's notes for the same kind of work in the last 2 years. Only the
    // part of a note about THIS tooth counts: a group note covering several teeth is copied onto each
    // of their procedures, and its first "Dx:" may be another tooth's.
    const own = t.ProcNum ? past.filter((n) => n.procNum === Number(t.ProcNum)) : [];
    const fam = family(t.code);
    const recent = (n) => !day || n.date >= shiftYears(day, -2);
    const related = sameTooth.filter((n) => !own.includes(n) && recent(n) && fam && family(n.code) === fam);
    for (const n of [...own, ...related]) {
      const dx = dxForTooth(n.text, tooth);
      if (dx) { out.Dx = { value: dx, from: `${nice(n.date)} note, #${tooth}` }; if (fam) out[`Dx:${fam}`] = out.Dx; break; }
    }
    // From the chart (0.28.0, claims): the implant's placement, an older crown on this tooth.
    const doneBefore = (re) => procs
      .filter((p) => String(p.ToothNum || '').trim() === tooth && re.test(String(p.procCode || p.ProcCode || '')) && DONE.has(String(p.ProcStatus)) && (!day || ymd(p.ProcDate) < day))
      .sort((a, b) => ymd(b.ProcDate).localeCompare(ymd(a.ProcDate)));
    if (/^D60(5[6-9]|6[0-6])$|^N60(58|68)$/.test(String(t.code || ''))) {
      const imp = doneBefore(/^D601[03]$/)[0];
      if (imp) out.ImplantPlaced = { value: realDate(imp.ProcDate) ? monthYear(imp.ProcDate) : 'at another office', from: `chart: ${String(imp.procCode || imp.ProcCode)} on #${tooth}${realDate(imp.ProcDate) ? `, ${nice(ymd(imp.ProcDate))}` : ''}` };
    }
    if (/^D601[03]$/.test(String(t.code || '')) && !today.some((q) => q !== t && String(q.tooth || '').trim() === tooth && /^D7(140|210|220|230|240|250)$/.test(String(q.code || '')))) {
      // Delayed implant: when (and why) the tooth was taken out here.
      const ext = doneBefore(/^D7(140|210|220|230|240|250)$/)[0];
      if (ext && realDate(ext.ProcDate)) {
        const n = past.find((x) => x.procNum === Number(ext.ProcNum) && dxForTooth(x.text, tooth));
        const why = n ? dxForTooth(n.text, tooth) : '';
        out.ToothLoss = { value: `extracted ${monthYear(ext.ProcDate)}${why ? ` (${why})` : ''}`, from: `chart: ${String(ext.procCode || ext.ProcCode)} on #${tooth}, ${nice(ymd(ext.ProcDate))}` };
      }
    }
    if (/^D27\d\d$/.test(String(t.code || ''))) {
      const old = doneBefore(/^D27\d\d$|^N27\d\d$/)[0];
      if (old) {
        const when = realDate(old.ProcDate) ? `about ${ymd(old.ProcDate).slice(0, 4)}` : 'before our records';
        out.CrownFindings = { value: `replacing the crown placed ${when}`, from: `chart: ${String(old.procCode || old.ProcCode)} on #${tooth}` };
        out.DxCrown = { value: 'replacement of a failing crown', from: out.CrownFindings.from };
      }
      const ex = examDx.get(tooth);
      if (ex) out.DxCrown = { value: ex.value, from: ex.from };
    }
    for (const k of Object.keys(out)) if (!out[k]) delete out[k];
    // Several procedures on one tooth (a crown and its buildup): keep what each found; the first wins
    // a shared key, and each kind of work keeps its own diagnosis (Dx:crown, Dx:buildup...).
    if (Object.keys(out).length) byTooth.set(tooth, { ...out, ...(byTooth.get(tooth) || {}) });
  }

  const patient = {};
  const warnings = [];
  // The last SRP or perio surgery in the chart (perio maintenance needs it on the claim).
  const perio = procs.filter((p) => /^D4(34[12]|2[46]\d)$/.test(String(p.procCode || p.ProcCode || '')) && DONE.has(String(p.ProcStatus)) && (!day || ymd(p.ProcDate) < day) && realDate(p.ProcDate))
    .sort((a, b) => ymd(b.ProcDate).localeCompare(ymd(a.ProcDate)))[0];
  // The last perio chart (N0012 or D0180) before today: SRP claims want one within 12 months.
  const chart = procs.filter((p) => /^(N0012|D0180)$/.test(String(p.procCode || p.ProcCode || '')) && DONE.has(String(p.ProcStatus)) && (!day || ymd(p.ProcDate) < day) && realDate(p.ProcDate))
    .sort((a, b) => ymd(b.ProcDate).localeCompare(ymd(a.ProcDate)))[0];
  if (chart) {
    const months = day ? (Number(day.slice(0, 4)) - Number(ymd(chart.ProcDate).slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(ymd(chart.ProcDate).slice(5, 7)) : 0;
    patient.PerioChart = { value: `perio charting current (last full chart ${monthYear(chart.ProcDate)})`, from: `chart: ${String(chart.procCode || chart.ProcCode)}, ${nice(ymd(chart.ProcDate))}`, months };
  }
  if (perio) {
    const code = String(perio.procCode || perio.ProcCode);
    patient.SrpDate = { value: `${/^D434/.test(code) ? 'SRP' : 'periodontal surgery'} ${monthYear(perio.ProcDate)}`, from: `chart: ${code}, ${nice(ymd(perio.ProcDate))}` };
  }
  const plain = past.find((n) => PLAIN_RE.test(n.text));
  if (plain) {
    const what = plain.text.match(PLAIN_RE)[1];
    patient.Anesthetic = { value: 'prilocaine 4% plain (Citanest Plain)', from: `${nice(plain.date)} note: "${clean(what)}"` };
    warnings.push(`Earlier note (${nice(plain.date)}) used a plain anesthetic ("${clean(what)}"). The draft suggests Citanest Plain; change it if not.`);
  }
  const noTop = past.find((n) => NO_TOPICAL_RE.test(n.text));
  if (noTop) {
    patient.Topical = { value: 'none', from: `${nice(noTop.date)} note: "${clean(noTop.text.match(NO_TOPICAL_RE)[1])}"` };
    warnings.push(`Earlier note (${nice(noTop.date)}) says no topical. The draft leaves topical out; change it if not.`);
  }
  return { byTooth, patient, warnings };
}

/** Reads the patient's procedures and notes (two reads). On any error: no predictions. */
async function readHistory(od, patNum) {
  try {
    const [p, n, tp] = await Promise.all([
      od.read('od_get_procedures', { pat_num: patNum, max_rows: 500 }),
      od.read('od_get_procedure_notes', { pat_num: patNum }),
      od.read('od_get_treatment_plans', { pat_num: patNum, include_items: false }).catch(() => null),
    ]);
    return { procs: (p && p.results) || [], notes: (n && n.results) || [], plans: (tp && tp.results) || [], ok: true };
  } catch {
    return { procs: [], notes: [], ok: false };
  }
}

// A short list for Claude: what this patient's earlier notes suggest for today (Ryan, 2026-12-14).
function hintsFor(h) {
  const out = [];
  if (!h) return out;
  for (const [tooth, f] of h.byTooth) {
    for (const [k, v] of Object.entries(f)) out.push({ tooth, field: k, value: v.value, from: v.from });
  }
  for (const [k, v] of Object.entries(h.patient || {})) out.push({ field: k, value: v.value, from: v.from });
  return out.slice(0, 40);
}

module.exports = { predict, readHistory, hintsFor, _test: { SHADE_RE, IMPLANT_RE, TIBASE_RE, PLAIN_RE, crownOption, examNotes, dxForTooth, family } };
