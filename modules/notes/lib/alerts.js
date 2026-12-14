'use strict';
// Medical alerts for the note (Ryan, 2026-12-13): premedication and allergies from Open Dental's
// Chart patient info panel (od_get_medical_summary → /chartmodules/<PatNum>/PatientInfo, rows of
// { Field, Contents }). Pure functions; nothing is stored or logged.
//
// Premed is found in two places at TDC:
//  - a row whose Field names premedication (Open Dental's own "Premedicate" flag), and
//  - a "premed: <reason>" line in Med Urgent, Problems or Medical Summary (Flex patient forms
//    write "premed: Knee" into Med Urgent).
// "No", "None", "N/A" and empty mean no premed.

const NO = /^(no|none|n\/?a|false|n|0|-)?\.?$/i;
const SCAN_FIELDS = /^(med(ical)? urgent|problems|medical summary)$/i;

function clean(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** { premed: [reason...], allergies: [name...] } from the patient info rows. */
function medicalAlerts(rows) {
  const premed = [];
  const allergies = [];
  const add = (list, v) => { const c = clean(v); if (c && !list.some((x) => x.toLowerCase() === c.toLowerCase())) list.push(c); };
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r !== 'object') continue;
    const field = String(r.Field || '').trim();
    const contents = String(r.Contents ?? r.Content ?? '');
    if (/premed/i.test(field)) {
      const v = clean(contents);
      if (!NO.test(v)) add(premed, /^(y|yes|true|x)$/i.test(v) ? 'premedication flag set in Open Dental' : v);
      continue;
    }
    const allergy = field.match(/^allergy\s*-\s*(.+)$/i);
    if (allergy) { add(allergies, allergy[1]); continue; }
    if (SCAN_FIELDS.test(field)) {
      for (const m of contents.matchAll(/^\s*premed[a-z]*\s*[:=-]\s*(.+?)\s*$/gim)) {
        if (!NO.test(clean(m[1]))) add(premed, m[1]);
      }
    }
  }
  return { premed: premed.slice(0, 5), allergies: allergies.slice(0, 10) };
}

/** Reads the alerts for one patient; on any error, no alerts and a warning for the reviewer. */
async function readAlerts(od, patNum) {
  try {
    const r = await od.read('od_get_medical_summary', { pat_num: patNum });
    return { ...medicalAlerts(r && r.results), ok: true };
  } catch {
    return { premed: [], allergies: [], ok: false };
  }
}

module.exports = { medicalAlerts, readAlerts };
