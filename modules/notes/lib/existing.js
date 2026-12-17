'use strict';
// Group notes already in Open Dental for a visit day (Ryan, 2026-12-16): someone may have written the
// note straight in Open Dental, so Smart Notes shows it and asks before adding a second one.
// Group notes are ~GRP~ procedures with status EC. Read fresh each time; nothing is stored.

const preview = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 140);

/** [{ procNum, signed, preview }] for that day's group notes that have text; null when Open Dental can't be read. */
async function groupNotesOn(od, patNum, day, { except = [] } = {}) {
  try {
    const r = await od.read('od_get_procedures', { pat_num: patNum, status: 'EC', date: day, max_rows: 100 });
    const groups = (r.results || []).filter((p) => String(p.procCode || p.ProcCode || '') === '~GRP~'
      && String(p.ProcDate || '').slice(0, 10) === day && !except.includes(Number(p.ProcNum)));
    if (!groups.length) return [];
    const n = await od.read('od_get_procedure_notes', { pat_num: patNum });
    const notes = n.results || [];
    const out = [];
    for (const g of groups) {
      const latest = notes.filter((x) => Number(x.ProcNum) === Number(g.ProcNum)).sort((a, b) => Number(b.ProcNoteNum) - Number(a.ProcNoteNum))[0];
      if (!latest || !String(latest.Note || '').trim()) continue;
      const signed = String(latest.isSigned) === 'true' || (typeof latest.Signature === 'string' && latest.Signature.trim() !== '');
      out.push({ procNum: Number(g.ProcNum), signed, preview: preview(latest.Note) });
    }
    return out;
  } catch { return null; }
}

module.exports = { groupNotesOn };
