'use strict';
// Treatment Planner's exam note (#91): at Confirm, Treatment Planner adds a block to the end of the
// plan's note in Open Dental, starting "Exam note (Treatment Planner, YYYY-MM-DD):" and ending with
// "Treatment plan drafted with Treatment Planner; reviewed by the provider." Smart Notes offers it as
// the start of the visit's note. Read fresh each time; never stored apart from the draft itself.

const END = /^\s*Treatment plan drafted with Treatment Planner; reviewed by the provider\.?\s*$/i;
const MAX = 6000;

/** The exam-note blocks for `day` (YYYY-MM-DD) in the plans' notes, joined; '' when none. */
function findExamNote(plans, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) return '';
  const head = `Exam note (Treatment Planner, ${day}):`;
  const blocks = [];
  for (const p of Array.isArray(plans) ? plans : []) {
    const lines = String((p && p.Note) || '').replace(/\r\n?/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() !== head) continue;
      const body = [];
      for (let j = i + 1; j < lines.length; j++) {
        if (END.test(lines[j]) || lines[j].trim().startsWith('Exam note (Treatment Planner,')) break;
        body.push(lines[j].replace(/\s+$/, ''));
      }
      const text = body.join('\n').replace(/^\n+|\n+$/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
      if (text && !blocks.includes(text)) blocks.push(text);
    }
  }
  return blocks.join('\n\n').slice(0, MAX);
}

/** Reads the patient's plans through the gateway and returns today's exam note, or '' (also on errors). */
async function readExamNote(od, patNum, day) {
  try {
    const r = await od.read('od_get_treatment_plans', { pat_num: patNum, include_items: false });
    return findExamNote(r.results || r, day);
  } catch { return ''; }
}

/** The note with the exam note put first (once). */
function startFromExam(noteText, exam) {
  const e = String(exam || '').trim();
  const n = String(noteText || '').trim();
  if (!e || n.includes(e)) return n;
  return n ? `${e}\n\n${n}` : e;
}

module.exports = { findExamNote, readExamNote, startFromExam };
