'use strict';
// Confirm: the ONLY place this module writes to Open Dental. It runs the
// shared core/ clinical tools (which check the patient, validate every input,
// never sign, and read back what they wrote), then reads the result back again
// for the person who confirmed. Progress is saved before the read-back so a retry
// never writes the same note twice. Smart Notes writes clinical notes only.
const { NOTE } = require('./drafting');

const CONFIRM_ROLES = ['owner', 'doctor', 'hygienist'];
// Who may Confirm (write) a note: assistants too (Ryan, 2026-12-17: "assistants can confirm the draft;
// the doctor checks when he signs"). The note goes in unsigned; signing stays the note's own provider's.
const WRITE_ROLES = [...CONFIRM_ROLES, 'assistant'];

class ConfirmError extends Error {}

/**
 * Who may be written to right now.
 * - The shared demo Open Dental ("opendental": "demo"): any invented patient.
 * - The practice's real Open Dental: any patient (Ryan, 2026-12-02, #22), unless WRITE_PATNUMS
 *   lists patient numbers (e.g. 8133 while testing a new write change).
 * Anything not known to be demo counts as real.
 */
function writeAllowed({ openDental, gatewayFake, writePatNums }, patNum) {
  if (openDental === 'demo' || (openDental === undefined && gatewayFake === true)) return { ok: true };
  if (writePatNums === 'all') return { ok: true };
  if (Array.isArray(writePatNums) && writePatNums.includes(Number(patNum))) return { ok: true };
  const list = Array.isArray(writePatNums) ? writePatNums : [];
  return { ok: false, why: `Testing: writes go only to the test patient${list.length > 1 ? 's' : ''} (PatNum ${list.join(', ')}). This draft is for PatNum ${patNum}, so nothing was written. Make a draft for the test patient to try Confirm.` };
}

/** WRITE_PATNUMS: "all", or patient numbers separated by commas. Empty means all (#22). */
function parseWritePatNums(text) {
  const t = String(text ?? '').trim();
  if (!t) return 'all';
  if (t.toLowerCase() === 'all') return 'all';
  const nums = t.split(/[\s,]+/).filter(Boolean).map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n <= 0)) throw new Error('WRITE_PATNUMS must be patient numbers (e.g. 8133) or "all".');
  return nums;
}

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

async function todaysCompleted(od, patNum, today) {
  const r = await od.read('od_get_procedures', { pat_num: patNum, status: 'C', date: today, max_rows: 100 });
  return (r.results || []).filter((p) => String(p.ProcDate || '').slice(0, 10) === today && String(p.procCode || p.ProcCode || '') !== '~GRP~');
}

async function confirmNote({ od, draft, today, save, provNum = null }) {
  const patNum = draft.patNum;
  const text = String(draft.note.text || '').trim();
  if (!text) throw new ConfirmError('The note is empty.');
  if (text.length > 20000) throw new ConfirmError('The note is too long.');
  let noteProcNum;
  let covered = [];
  if (draft.note.written) {
    // Already written on an earlier try; only read back.
    noteProcNum = draft.note.written.procNum;
    covered = draft.note.written.covered || [];
  } else if (draft.note.type === 'addendum') {
    noteProcNum = Number(draft.note.procNum);
    if (!noteProcNum) throw new ConfirmError('Pick the procedure the addendum goes on.');
    await od.write('od_append_procedure_note', { pat_num: patNum, proc_num: noteProcNum, note: text });
  } else {
    const done = await todaysCompleted(od, patNum, today);
    const available = new Set(done.map((p) => Number(p.ProcNum)));
    const chosen = (Array.isArray(draft.note.procNums) ? draft.note.procNums : [...available]).map(Number).filter((n) => available.has(n));
    if (!chosen.length) throw new ConfirmError(`This patient has no completed procedures on the visit's day (${today}), so there is nothing for a group note to cover. Set that day's procedures complete in Open Dental first, then Confirm.`);
    const args = { pat_num: patNum, proc_nums: chosen, note: text };
    if (Number.isInteger(provNum) && provNum > 0) args.prov_num = provNum; // whose name it goes under (else the patient's primary)
    const r = await od.write('od_add_group_note', args);
    noteProcNum = Number(r.results && r.results.ProcNum);
    covered = chosen;
  }
  if (!draft.note.written) {
    draft.note.written = { procNum: noteProcNum || null, covered };
    await save(draft);
  }
  // Read back: the newest note on that procedure must contain the text, unsigned.
  let ok = false; let signed = null; let readBackError = '';
  try {
    if (!noteProcNum) throw new Error('Open Dental did not return the note\'s procedure number.');
    const r = await od.read('od_get_procedure_notes', { pat_num: patNum, proc_num: noteProcNum });
    const notes = (Array.isArray(r.results) ? r.results : []).sort((a, b) => Number(b.ProcNoteNum || 0) - Number(a.ProcNoteNum || 0));
    const latest = notes[0];
    ok = !!latest && norm(latest.Note).includes(norm(text));
    signed = latest ? String(latest.isSigned) === 'true' : null;
  } catch (e) {
    readBackError = `The note was sent, but reading it back failed (${e.message}). Check the chart in Open Dental.`;
  }
  return { kind: NOTE, noteType: draft.note.type, procNum: noteProcNum, covered, ok, signed, readBackError, allOk: ok && signed !== true };
}

/** Runs Confirm. `save` persists progress. Returns the read-back. */
async function confirmDraft({ od, draft, who, policy, save, today, provNum = null }) {
  if (!who.roles.some((r) => WRITE_ROLES.includes(r))) throw new ConfirmError('Only a doctor, hygienist, assistant or owner can Confirm.');
  const allowed = writeAllowed(policy, draft.patNum);
  if (!allowed.ok) throw new ConfirmError(allowed.why);
  if (draft.kind === NOTE) return confirmNote({ od, draft, today, save, provNum });
  throw new ConfirmError('Unknown draft type.');
}

module.exports = { confirmDraft, writeAllowed, parseWritePatNums, todaysCompleted, ConfirmError, CONFIRM_ROLES, WRITE_ROLES };
