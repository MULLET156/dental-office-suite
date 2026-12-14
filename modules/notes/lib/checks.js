'use strict';
// Completeness checks before Confirm (design doc, plan #398). Plain rules, not AI guesses: each
// rule looks at today's procedure codes and the note text and says what's missing. They never
// Board items only remind; insurance items hold Confirm until the note has the reason (Ryan,
// 2026-12-13; app.js). Blanks ___(X) also hold Confirm.
//
// Board items: Oregon OAR 818-012-0070 (patient records). Insurance items: common reasons
// claims come back. Wording is for the provider, short.
//
// Editable in Settings → Smart Notes → Checks before Confirm (0.3.0):
// - each built-in rule below can be switched off (`off`: list of ids);
// - the office adds its own rules (`custom`): codes, words that count, the reminder.
// Stored in the module's settings as { off: [...], custom: [{ codes, words, text, group }] }.

const ANESTHETIC_NAMES = /lido|lidocaine|xylocaine|articaine|septocaine|orabloc|ubistesin|mepivacaine|carbocaine|polocaine|scandonest|bupivacaine|marcaine|vivacaine|prilocaine|citanest|oraverse/i;
const AMOUNT = /\b\d+(\.\d+)?\s*(carp|carps|carpules?|cartridges?|ml|cc)\b|\b(one|two|three|four|five|half)\s+(carp|carps|carpules?|cartridges?)\b/i;
const STRENGTH = /\d+(\.\d+)?\s*%|1\s*:\s*\d{2,3},?\d{3}|\bepi(nephrine)?\b|\bplain\b/i;

const any = (codes, test) => codes.some(test);

// Procedures that usually need local anesthetic.
const needsAnesthetic = (c) => /^D2[1-9]\d\d$/.test(c) && !['D2920', 'D2940', 'D2941'].includes(c)
  || /^D3\d{3}$/.test(c) || ['D4341', 'D4342', 'D4210', 'D4211', 'D4249', 'D4266'].includes(c)
  || /^D6(010|011|104)$/.test(c) || /^D7\d{3}$/.test(c);
const isTreatment = (c) => /^D[2-79]\d{3}/.test(c) && !/^D9(2[0-9]|31|43|44|99)/.test(c);
const isXray = (c) => /^D0(2[0-9]\d|3[0-9]\d)$/.test(c);
const isExam = (c) => ['D0120', 'D0140', 'D0150', 'D0180', 'D0160'].includes(c);
const isSurgery = (c) => /^D7\d{3}$/.test(c) || /^D6(010|011|104)$/.test(c) || c === 'D9244';

/**
 * The built-in rules. `when` is shown in Settings (plain words); `missing(codes, text)` is true
 * when the note lacks the item.
 */
const RULES = [
  {
    id: 'anesthetic', group: 'board', when: 'Fillings, crowns, endo, SRP, implants, extractions',
    text: 'Local anesthetic: name, amount (carpules) and strength, or "no anesthetic".',
    missing: (c, t) => any(c, needsAnesthetic) && !/\b(no|without)\s+(local\s+)?(anesthetic|anesthesia)\b/i.test(t)
      && !(ANESTHETIC_NAMES.test(t) && AMOUNT.test(t) && STRENGTH.test(t)),
  },
  {
    id: 'drug', group: 'board', when: 'The note mentions a prescription or medication',
    text: 'Medication given or prescribed: add the strength and quantity.',
    missing: (c, t) => /\b(rx|prescri\w+|amoxicillin|clindamycin|ibuprofen|hydrocodone|acetaminophen|chlorhexidine|peridex|triazolam|halcion|valium|diazepam)\b/i.test(t) && !/\d+\s*(mg|ml|%)/i.test(t),
  },
  {
    id: 'consent', group: 'board', when: 'Any treatment',
    text: 'Informed consent: note that consent (PARQ) was given.',
    missing: (c, t) => any(c, isTreatment) && !/consent|PARQ|risks?,? benefits|alternatives|questions (were )?answered/i.test(t),
  },
  {
    id: 'complications', group: 'board', when: 'Extractions, implants, oral sedation',
    text: 'Complications: note the risks discussed and post-op instructions given.',
    missing: (c, t) => any(c, isSurgery) && !/risk|complication|post-?op|instructions/i.test(t),
  },
  {
    id: 'xrays', group: 'board', when: 'X-rays taken today',
    text: 'Radiographs taken today: name them and what they showed.',
    missing: (c, t) => any(c, isXray) && !/x-?ray|radiograph|BWX?|bitewing|FMX|full mouth|pano|panoramic|\bPA\b|periapical|CBCT|cone beam/i.test(t),
  },
  {
    id: 'perio', group: 'board', when: 'Perio charting (N0012) or D0180',
    text: 'Periodontal charting: note it was done.',
    missing: (c, t) => c.some((x) => x === 'N0012' || x === 'D0180') && !/perio|pocket|probing/i.test(t),
  },
  {
    id: 'history', group: 'board', when: 'Exams, or the medical history update (N0011)',
    text: 'Health history: note it was reviewed or updated.',
    missing: (c, t) => (c.some(isExam) || c.includes('N0011')) && !/medical history|health history|med(ical)? hx|\bHHX?\b|meds? (were )?reviewed|medications reviewed/i.test(t),
  },
  {
    id: 'diagnosis', group: 'board', when: 'Exams',
    text: 'Exam: findings and diagnosis.',
    missing: (c, t) => c.some(isExam) && !/diagnos|findings?|impression|\bdx\b|caries|decay|WNL|within normal/i.test(t),
  },
  {
    id: 'crown-reason', group: 'insurance', when: 'Crowns (D27xx) and implant crowns',
    text: 'Crown: why a crown (fracture, cracked cusp, large failing restoration, after RCT).',
    missing: (c, t) => c.some((x) => /^D27\d\d$|^D6(058|065|066)$/.test(x)) && !/fractur|crack|caries|decay|failing|large|cusp|broken|endodontic|root canal|RCT|recurrent|wear|missing tooth structure/i.test(t),
  },
  {
    id: 'buildup-reason', group: 'insurance', when: 'Buildups (D2950)',
    text: 'Buildup: that the remaining tooth structure can\'t retain the crown without it.',
    missing: (c, t) => c.includes('D2950') && !/insufficient|retention|support|missing (tooth )?structure|less than half|lost (tooth )?structure/i.test(t),
  },
  {
    id: 'srp-pockets', group: 'insurance', when: 'SRP (D4341, D4342)',
    text: 'SRP: pocket depths of 4 mm or more by quadrant, and the perio charting date.',
    missing: (c, t) => c.some((x) => x === 'D4341' || x === 'D4342') && !(/\b([4-9]|1[0-2])\s*(-\s*\d+\s*)?mm\b/i.test(t) && /pocket|probing|PD/i.test(t)),
  },
  {
    id: 'ext-reason', group: 'insurance', when: 'Extractions (D7140, D7210–D7250)',
    text: 'Extraction: the reason (non-restorable, fracture, infection, perio, impacted).',
    missing: (c, t) => c.some((x) => /^D7(140|210|220|230|240|250)$/.test(x)) && !/non-?restorable|caries|decay|fractur|perio|infection|abscess|impact|mobil|ortho|pain|crack/i.test(t),
  },
  {
    id: 'implant-reason', group: 'insurance', when: 'Implants (D6010)',
    text: 'Implant: when and why the tooth was lost.',
    missing: (c, t) => c.includes('D6010') && !/missing|extract|edentulous|lost|since/i.test(t),
  },
];
const RULE_IDS = new Set(RULES.map((r) => r.id));

const MAX_CUSTOM = 30;
const CODE_RE = /^[A-Z0-9.\-]{1,15}\*?$/; // D2740, or D27* for every code starting D27

/** "D2740, d27*  N4119" → ['D2740', 'D27*'], or bad tokens. */
function parseCodes(text) {
  const codes = []; const bad = [];
  for (const raw of String(text || '').split(/[,\s]+/)) {
    const c = raw.trim().toUpperCase();
    if (!c) continue;
    if (CODE_RE.test(c)) { if (!codes.includes(c)) codes.push(c); } else bad.push(raw.slice(0, 20));
  }
  return { codes: codes.slice(0, 20), bad };
}
/** "fracture, cracked cusp, RCT" → ['fracture', 'cracked cusp', 'rct'] (any one counts). */
const parseWords = (text) => [...new Set(String(text || '').split(',').map((w) => w.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 20).map((w) => w.slice(0, 40));
const codeMatches = (code, pattern) => (pattern.endsWith('*') ? code.startsWith(pattern.slice(0, -1)) : code === pattern);

/**
 * The Settings form → { config, problems }. Fields: `on.<id>` checkboxes for the built-in rules,
 * and rows `c<i>.codes`, `c<i>.words`, `c<i>.text`, `c<i>.group` for the office's own.
 * A row with every box empty is dropped.
 */
function checksFromForm(form) {
  const off = RULES.filter((r) => form.get(`on.${r.id}`) !== '1').map((r) => r.id);
  const custom = []; const problems = [];
  for (let i = 0; i < MAX_CUSTOM + 5; i++) {
    const codesText = form.get(`c${i}.codes`); const wordsText = form.get(`c${i}.words`); const text = String(form.get(`c${i}.text`) || '').trim().replace(/\s+/g, ' ');
    if (codesText === null && wordsText === null && !text) continue;
    if (!String(codesText || '').trim() && !String(wordsText || '').trim() && !text) continue;
    const n = custom.length + 1;
    const { codes, bad } = parseCodes(codesText);
    const words = parseWords(wordsText);
    if (bad.length) problems.push(`Row ${n}: “${bad.join(', ')}” isn't a procedure code (for example D2740, or D27* for every code starting D27).`);
    if (!codes.length) problems.push(`Row ${n}: add at least one procedure code.`);
    if (!words.length) problems.push(`Row ${n}: add at least one word that shows the note covers it.`);
    if (!text) problems.push(`Row ${n}: add the reminder to show.`);
    custom.push({ codes, words, text: text.slice(0, 160), group: form.get(`c${i}.group`) === 'board' ? 'board' : 'insurance' });
  }
  if (custom.length > MAX_CUSTOM) problems.push(`At most ${MAX_CUSTOM} of the office's own checks.`);
  return { config: { off, custom: custom.slice(0, MAX_CUSTOM) }, problems };
}

/** A saved config, cleaned (settings.json could be old or hand-edited). */
function cleanConfig(config) {
  const c = config && typeof config === 'object' ? config : {};
  return {
    off: (Array.isArray(c.off) ? c.off : []).filter((id) => RULE_IDS.has(id)),
    custom: (Array.isArray(c.custom) ? c.custom : []).slice(0, MAX_CUSTOM).map((r) => ({
      codes: (Array.isArray(r.codes) ? r.codes : []).map((x) => String(x).toUpperCase()).filter((x) => CODE_RE.test(x)),
      words: (Array.isArray(r.words) ? r.words : []).map((w) => String(w).toLowerCase()).filter(Boolean),
      text: String(r.text || '').slice(0, 160),
      group: r.group === 'board' ? 'board' : 'insurance',
    })).filter((r) => r.codes.length && r.words.length && r.text),
  };
}

/**
 * @param {string[]} codes today's completed (or planned) procedure codes
 * @param {string} note the note text
 * @param {object} [config] Settings: { off, custom } (see above)
 * @returns {{ id, group: 'board'|'insurance', text }[]} what's missing, empty when complete
 */
function checkNote(codes, note, config) {
  const text = String(note || '');
  const lower = text.toLowerCase();
  const c = [...new Set((codes || []).map((x) => String(x || '').toUpperCase()))];
  const { off, custom } = cleanConfig(config);
  const out = [];
  for (const r of RULES) {
    if (off.includes(r.id)) continue;
    if (r.missing(c, text)) out.push({ id: r.id, group: r.group, text: r.text });
  }
  custom.forEach((r, i) => {
    if (c.some((code) => r.codes.some((p) => codeMatches(code, p))) && !r.words.some((w) => lower.includes(w))) {
      out.push({ id: `office-${i + 1}`, group: r.group, text: r.text });
    }
  });
  return out;
}

module.exports = { checkNote, checksFromForm, cleanConfig, RULES, MAX_CUSTOM };
