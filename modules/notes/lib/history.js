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
    // Diagnosis written before today: the procedure's own earlier note (plan note), then the tooth's.
    const own = t.ProcNum ? past.filter((n) => n.procNum === Number(t.ProcNum)) : [];
    for (const n of [...own, ...sameTooth]) {
      const m = n.text.match(DX_RE);
      if (m) { out.Dx = { value: clean(m[1]).replace(/[.;,\s]+$/, ''), from: `${nice(n.date)} note, #${tooth}` }; break; }
    }
    for (const k of Object.keys(out)) if (!out[k]) delete out[k];
    if (Object.keys(out).length) byTooth.set(tooth, out);
  }

  const patient = {};
  const warnings = [];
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
    const [p, n] = await Promise.all([
      od.read('od_get_procedures', { pat_num: patNum, max_rows: 500 }),
      od.read('od_get_procedure_notes', { pat_num: patNum }),
    ]);
    return { procs: (p && p.results) || [], notes: (n && n.results) || [], ok: true };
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

module.exports = { predict, readHistory, hintsFor, _test: { SHADE_RE, IMPLANT_RE, TIBASE_RE, PLAIN_RE } };
