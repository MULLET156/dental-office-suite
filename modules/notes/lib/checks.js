'use strict';
// Completeness checks before Confirm (design doc, plan #398). Plain rules, not AI guesses: each
// rule looks at today's procedure codes and the note text and says what's missing. They never
// Board items hold Confirm until the note has them; insurance items only remind (Ryan, 2026-12-17;
// before that the other way round:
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
const isCrown = (c) => /^D27\d\d$/.test(c);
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
    id: 'crown-reason', group: 'insurance', when: 'Crowns (D27xx)',
    text: 'Crown: why a crown (fracture, cracked cusp, decay, large failing restoration, after RCT). Wear alone is usually denied.',
    missing: (c, t) => c.some(isCrown) && !/fractur|crack|caries|decay|failing|large (existing |old )?(restoration|filling|amalgam|composite)|cusp|broken|endodontic|root canal|RCT|recurrent|missing tooth structure|tooth structure remains/i.test(t),
  },
  {
    // Plans don't pay for craze lines; they want how the crack was confirmed (Delta Dental, DentistryIQ).
    id: 'crown-crack', group: 'insurance', when: 'Crowns (D27xx) for a cracked tooth',
    text: 'Cracked tooth: how it was confirmed (pain on biting, Tooth Slooth, crack seen with magnification or transillumination).',
    missing: (c, t) => c.some(isCrown) && /\bcrack(ed|s)?\b/i.test(t)
      && !/bit(e|ing)|chew|tooth ?slooth|transillumin|magnif|visible|seen|stain(ed)? (crack|line)|into dentin|symptom|pain on|sensitiv|extends/i.test(t),
  },
  {
    // A replacement crown: plans ask when the old one was placed (Aetna, Delta Dental).
    id: 'crown-replace', group: 'insurance', when: 'Crowns (D27xx) replacing an old crown',
    text: 'Replacement crown: about when the old crown was placed, and why it failed.',
    missing: (c, t) => c.some(isCrown) && /replac\w*\s+(of\s+)?(a |the |an )?(failing |old |existing |previous )?crown|re-?crown|existing crown|old crown|previous crown/i.test(t)
      && !/\b(19|20)\d{2}\b|\d+\+?\s*(years?|yrs?)\b|unknown (date|age)|placed elsewhere|before (our|the office.s) records|another office/i.test(t),
  },
  {
    id: 'buildup-reason', group: 'insurance', when: 'Buildups (D2950)',
    text: 'Buildup: what\'s missing (which cusps or walls, or how much) and that the crown can\'t be retained without it.',
    missing: (c, t) => c.includes('D2950') && !/insufficient|retention|retain|support|missing (tooth )?structure|less than half|lost (tooth )?structure|\d+\s*%|cusps? (missing|lost|fractured)|walls? (missing|lost)/i.test(t),
  },
  {
    id: 'srp-pockets', group: 'insurance', when: 'SRP (D4341, D4342)',
    text: 'SRP: pocket depths of 4 mm or more by quadrant, and the perio charting date.',
    missing: (c, t) => c.some((x) => x === 'D4341' || x === 'D4342') && !(/\b([4-9]|1[0-2])\s*(-\s*\d+\s*)?mm\b/i.test(t) && /pocket|probing|PD/i.test(t)),
  },
  {
    id: 'srp-bone', group: 'insurance', when: 'SRP (D4341, D4342)',
    text: 'SRP: radiographic bone loss or clinical attachment loss.',
    missing: (c, t) => c.some((x) => x === 'D4341' || x === 'D4342') && !/bone loss|attachment loss|\bCAL\b|horizontal bone|vertical bone|crestal bone/i.test(t),
  },
  {
    id: 'perio-maint', group: 'insurance', when: 'Perio maintenance (D4910)',
    text: 'Perio maintenance: the history of SRP or perio surgery.',
    missing: (c, t) => c.includes('D4910') && !/\bSRP\b|scaling and root planing|periodontal (therapy|surgery|treatment)|perio (therapy|surgery|treatment|history)|osseous|history of perio/i.test(t),
  },
  {
    id: 'gingival-scaling', group: 'insurance', when: 'Scaling with inflammation (D4346)',
    text: 'D4346: generalized moderate or severe gingival inflammation.',
    missing: (c, t) => c.includes('D4346') && !/inflam|gingivitis/i.test(t),
  },
  {
    id: 'debridement', group: 'insurance', when: 'Full-mouth debridement (D4355)',
    text: 'Debridement: heavy deposits kept a full evaluation from being done.',
    missing: (c, t) => c.includes('D4355') && !/calculus|deposits|plaque|unable to|could not|couldn't|cannot|not possible/i.test(t),
  },
  {
    id: 'ext-reason', group: 'insurance', when: 'Extractions (D7140, D7210–D7250)',
    text: 'Extraction: the reason (non-restorable, fracture, infection, perio, impacted).',
    missing: (c, t) => c.some((x) => /^D7(140|210|220|230|240|250)$/.test(x)) && !/non-?restorable|caries|decay|fractur|perio|infection|abscess|impact|mobil|ortho|pain|crack/i.test(t),
  },
  {
    // Plans downgrade D7210 to D7140 without the surgical steps (ADA, Delta Dental, eAssist).
    id: 'surgical-ext', group: 'insurance', when: 'Surgical extractions (D7210)',
    text: 'Surgical extraction: flap, bone removal or sectioning, and why. With none of them it is a simple extraction (D7140).',
    // Positive evidence only: "no flap", "Sectioning: none" and "Bone removal: none" don't count.
    missing: (c, t) => c.includes('D7210') && !/envelope flap|flap with vertical|flap (was )?(raised|reflected|elevated|laid)|mucoperiosteal|sectioned|bone (was )?removed|removed bone|osteotomy|trough(ed|ing)?/i.test(t),
  },
  {
    id: 'graft-plan', group: 'insurance', when: 'Bone grafts and sinus lifts (D7953, D7952, D7950)',
    text: 'Graft: the material used and the planned implant or prosthesis for the site.',
    missing: (c, t) => c.some((x) => /^D795[0-3]$/.test(x)) && !/implant|bridge|prosthe|crown/i.test(t),
  },
  {
    id: 'implant-crown', group: 'insurance', when: 'Implant crowns and abutments (D6056–D6066)',
    text: 'Implant crown: when the implant was placed (and that it has integrated).',
    missing: (c, t) => c.some((x) => /^D60(5[6-9]|6[0-6])$/.test(x)) && !/implant (was )?placed|placed (on|in)\b|placement|osseointegrat|integrated|\b(19|20)\d{2}\b|\d+\s*(months?|weeks?|mo)\s*(ago|post|after|of healing|healing)/i.test(t),
  },
  {
    id: 'nightguard', group: 'insurance', when: 'Night guards (D9944–D9946)',
    text: 'Night guard: the signs of bruxism (wear facets, fractures, reported grinding) and the arch.',
    missing: (c, t) => c.some((x) => /^D994[4-6]$/.test(x)) && !/brux|grind|clench|wear|attrition|facet/i.test(t),
  },
  {
    id: 'limited-exam', group: 'insurance', when: 'Limited and palliative visits (D0140, D9110)',
    text: 'Problem visit: the chief complaint and the area or tooth.',
    missing: (c, t) => c.some((x) => x === 'D0140' || x === 'D9110') && !/complaint|\bCC\b|c\/o|presents? with|pain|swelling|sensitiv|broke|fractur|lost (a )?(filling|crown)|emergency/i.test(t),
  },
  {
    // OAR 818-026-0040(6): vital signs before and after nitrous.
    id: 'nitrous-vitals', group: 'board', when: 'Nitrous oxide (D9230)',
    text: 'Nitrous: vital signs before and after.',
    missing: (c, t) => c.includes('D9230') && !/(post-?op(erative)?|after|dismissal|end)[^.\n]{0,30}(vitals|BP|blood pressure|pulse)|(vitals|BP|blood pressure)[^.\n]{0,40}(post-?op|after|at dismissal|at the end)/i.test(t),
  },
  {
    // OAR 818-026-0050(6): every medication with its dose, time and route.
    id: 'sedation-record', group: 'board', when: 'Oral sedation (D9244, D9248)',
    text: 'Oral sedation: drug, dose, route and time given; vital signs before and after.',
    missing: (c, t) => c.some((x) => x === 'D9244' || x === 'D9248') && !(/\d+(\.\d+)?\s*mg/i.test(t) && /\b(PO|by mouth|orally|oral(ly)?|sublingual|SL)\b/i.test(t) && /\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*(am|pm)\b/i.test(t)),
  },
  {
    id: 'implant-reason', group: 'insurance', when: 'Implants (D6010)',
    text: 'Implant: when and why the tooth was lost.',
    missing: (c, t) => c.includes('D6010') && !/missing|extract|edentulous|lost|since/i.test(t),
  },
];
const RULE_IDS = new Set(RULES.map((r) => r.id));
const MOVABLE = new Set(RULES.filter((r) => r.group === 'board' || r.group === 'insurance').map((r) => r.id));
/** A built-in check's kind with the office's choice: 'board' holds Confirm, 'insurance' reminds. */
const groupOf = (r, config) => (cleanConfig(config).kind[r.id] || r.group);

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
  // A built-in check can move between Board (holds Confirm) and Insurance (a reminder) (Ryan, 2026-12-17).
  const kind = {};
  for (const r of RULES) {
    const k = form.get(`kind.${r.id}`);
    if ((k === 'board' || k === 'insurance') && k !== r.group) kind[r.id] = k;
  }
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
  return { config: { off, kind, custom: custom.slice(0, MAX_CUSTOM) }, problems };
}

/** A saved config, cleaned (settings.json could be old or hand-edited). */
function cleanConfig(config) {
  const c = config && typeof config === 'object' ? config : {};
  return {
    off: (Array.isArray(c.off) ? c.off : []).filter((id) => RULE_IDS.has(id)),
    kind: Object.fromEntries(Object.entries(c.kind && typeof c.kind === 'object' ? c.kind : {})
      .filter(([id, k]) => RULE_IDS.has(id) && (k === 'board' || k === 'insurance') && MOVABLE.has(id))),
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
  const { off, kind, custom } = cleanConfig(config);
  const out = [];
  for (const r of RULES) {
    if (off.includes(r.id)) continue;
    if (r.missing(c, text)) out.push({ id: r.id, group: kind[r.id] || r.group, text: r.text });
  }
  custom.forEach((r, i) => {
    if (c.some((code) => r.codes.some((p) => codeMatches(code, p))) && !r.words.some((w) => lower.includes(w))) {
      out.push({ id: `office-${i + 1}`, group: r.group, text: r.text });
    }
  });
  return out;
}

module.exports = { checkNote, checksFromForm, cleanConfig, groupOf, RULES, MAX_CUSTOM };
