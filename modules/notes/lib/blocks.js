'use strict';
// TDC visit blocks (Ryan's review, 2026-12-13): one visit note = Open + Local anesthesia once
// (+ nitrous / sedation) + one block per completed procedure + Close, from the office's reviewed
// Auto Notes (lib/tdc-autonotes.json; review record in docs/tdc-autonotes/). Pure functions, no patient data:
// the caller passes today's completed procedures and a few facts (age, who is writing).
//
// Each prompt is filled one of four ways (`fill` in the draft):
//   proc  - from the procedure (tooth, surfaces, side, quadrant, impaction)
//   usual - the office's usual, unless a rule picks another
//   chart - from Open Dental or the login (provider, hygienist); otherwise left blank
//   visit - left as a blank ___(Label) for the dictation or the reviewer
// Rules by tooth, surface and patient are in `applyRules` (the draft's `rules`).

const fs = require('node:fs');
const path = require('node:path');

const DRAFT_FILE = path.join(__dirname, 'tdc-autonotes.json');
const PROMPT_RE = /\[Prompt:"([^"\]]{1,100})"\]/g;

let cached = null;
function load(file = DRAFT_FILE) {
  if (cached && cached.file === file) return cached.data;
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const data = {
    version: d.version,
    prompts: new Map(d.prompts.map((p) => [p.Descript, { ...p, options: String(p.ControlOptions || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean) }])),
    notes: new Map(d.autonotes.map((a) => [a.key, a])),
    codeMap: d.code_map,
  };
  cached = { file, data };
  return data;
}

// Block order in a note. Procedure blocks keep the order the procedures were done.
const FIRST = ['open_dr', 'open_hyg'];
const SEDATION = ['la', 'n2o', 'sedation'];
const LAST = ['close_dr', 'close_hyg'];
const HYG_OPEN = 'open_hyg';

const ANTERIOR = new Set([6, 7, 8, 9, 10, 11, 22, 23, 24, 25, 26, 27]);
const isPrimary = (t) => /^[A-T]$/i.test(String(t || '').trim());
const toothNum = (t) => Number(String(t || '').trim()) || 0;
const isUpper = (t) => { const n = toothNum(t); return n >= 1 && n <= 16; };
const isLowerMolar = (t) => [17, 18, 19, 30, 31, 32].includes(toothNum(t));
const sideOf = (t) => {
  const n = toothNum(t);
  if (!n) return '';
  return (n <= 8 || n >= 25) ? 'right' : 'left';
};
const quadrantOf = (t) => {
  const n = toothNum(t);
  if (!n) return '';
  if (n <= 8) return 'UR'; if (n <= 16) return 'UL'; if (n <= 24) return 'LL'; return 'LR';
};

/** Blocks for today's procedures, in order: [{ key, proc }] (proc only on per-procedure blocks). */
function blocksFor(procs, data = load(), opts = {}) {
  const keyed = [];
  const once = new Set();
  let hygiene = false;
  let doctorWork = false;
  for (const p of procs) {
    const code = String(p.code || '').trim();
    let keys = data.codeMap[code] || [];
    if (!keys.length) continue;
    // D2740: CEREC same day about 99% of the time (Ryan); seat later is picked by hand.
    if (keys.includes('crown_cerec') && keys.includes('crown_prep_lab')) keys = keys.filter((k) => k !== 'crown_prep_lab');
    for (let k of keys) {
      if (k === 'open_hyg') { hygiene = true; continue; }
      if (k === 'close_hyg') continue;
      if (SEDATION.includes(k)) { once.add(k); continue; }
      if (k === 'implant_immediate_or_delayed') {
        // An implant with an extraction of the same tooth today is immediate; otherwise delayed (healed site).
        const ext = procs.some((q) => q !== p && /^D7(140|210|220|230|240|250)$/.test(String(q.code)) && String(q.tooth) === String(p.tooth));
        if (code === 'D7952') { once.add('sinus'); continue; }
        k = ext ? 'implant_immediate' : 'implant_delayed';
      }
      // Hygiene restorative (Ryan, 2026-12-13): a hygienist's note uses the restorative hygienist's composite block.
      if (k === 'composite' && opts.rdh && data.notes.has('composite_rdh')) k = 'composite_rdh';
      if (!data.notes.has(k)) continue;
      doctorWork = doctorWork || !['prophy', 'prophy_child', 'perio_maint', 'srp', 'ging_scaling', 'fluoride', 'sealant', 'sdf', 'hydroxyapatite', 'laser', 'perio_chart', 'imaging'].includes(k);
      keyed.push({ key: k, proc: p });
    }
  }
  // Implant blocks replace the same tooth's extraction block (the implant note covers the extraction).
  const implantTeeth = new Set(keyed.filter((b) => b.key === 'implant_immediate').map((b) => String(b.proc.tooth)));
  const body = keyed.filter((b) => !(/^ext_/.test(b.key) && implantTeeth.has(String(b.proc.tooth))));
  const open = hygiene && !doctorWork ? 'open_hyg' : 'open_dr';
  const close = hygiene && !doctorWork ? 'close_hyg' : 'close_dr';
  const out = [{ key: open }];
  for (const k of SEDATION) if (once.has(k)) out.push({ key: k, procs: k === 'la' ? body.map((b) => b.proc) : [] });
  out.push(...body);
  if (body.length || procs.length) out.push({ key: close });
  return { blocks: out, hygiene: open === HYG_OPEN, sinus: once.has('sinus') };
}

/**
 * The value for one prompt in one block, or '' to leave a blank.
 * ctx: { proc, laProcs, age, who: { name, roles }, sinus, hygiene }
 */
function valueFor(name, prompt, ctx) {
  const p = ctx.proc || {};
  const tooth = String(p.tooth || '').trim();
  switch (name) {
    case 'TDC Tooth': return tooth;
    case 'TDC Surfaces': return String(p.surfaces || '').trim();
    case 'TDC Quadrant': return quadrantOf(tooth);
    case 'TDC Side': {
      const sides = new Set((ctx.laProcs || []).map((q) => sideOf(q.tooth)).filter(Boolean));
      return sides.size === 1 ? [...sides][0] : sides.size > 1 ? 'bilateral' : '';
    }
    case 'TDC Impaction': return { D7220: 'soft tissue impaction', D7230: 'partially bony impaction', D7240: 'completely bony impaction' }[p.code] || '';
    case 'TDC Post op Area': return tooth ? `#${tooth}` : '';
    case 'TDC Provider': {
      const roles = ctx.who.roles || [];
      if (!roles.includes('doctor') && !roles.includes('owner')) return '';
      const name = String(ctx.who.name || '').trim();
      return prompt.options.find((o) => name && o.toLowerCase().startsWith(name.toLowerCase())) || name;
    }
    case 'TDC Hygienist': return (ctx.who.roles || []).includes('hygienist') ? ctx.who.name || '' : '';
    case 'TDC Sinus': return ctx.sinus ? prompt.options[1] || '' : prompt.usual || '';
    default: break;
  }
  if (prompt.fill === 'usual') return prompt.usual || '';
  return '';
}

/** Rules by tooth, surface and patient (Ryan, 2026-12-13). Returns the value to use, or undefined to keep. */
function applyRules(name, value, ctx) {
  const p = ctx.proc || {};
  const tooth = String(p.tooth || '').trim();
  const surfaces = String(p.surfaces || '').toUpperCase();
  const proximal = /[MD]/.test(surfaces);
  switch (name) {
    case 'TDC Matrix':
      if (!surfaces) return value;
      if (!proximal) return 'no matrix';
      return ANTERIOR.has(toothNum(tooth)) ? 'Mylar strip' : 'Garrison sectional matrix';
    case 'TDC Composite':
      return value; // Bulk Fill for deep back fillings depends on caries depth, which is dictated.
    case 'TDC Injection': {
      const ts = (ctx.laProcs || []).map((q) => q.tooth).filter(Boolean);
      if (!ts.length) return value;
      const kinds = new Set(ts.map((t) => (isLowerMolar(t) ? 'inferior alveolar nerve block' : 'buccal infiltration')));
      return [...kinds].join(' and ');
    }
    case 'TDC Consent':
      return ctx.age !== null && ctx.age < 18 ? 'consent given by parent or guardian' : value;
    case 'TDC Recare':
      return ctx.perio ? '' : value; // perio maintenance or SRP: 3 or 4 months, asked
    case 'TDC Intaglio':
      return ANTERIOR.has(toothNum(tooth)) ? 'zirconia, bonded: sandblasted, cleaned with Katana Cleaner, Monobond Plus applied' : value;
    case 'TDC Cementation':
      return ANTERIOR.has(toothNum(tooth)) ? 'bonded: tooth etched (Ultra-Etch), Scotchbond Universal Plus applied, cemented with RelyX Universal' : value;
    default: return value;
  }
}

/** Risk lines by jaw: nerve numbness only for lower back teeth, sinus only for upper back teeth. */
function trimRisks(text, tooth) {
  const n = toothNum(tooth);
  if (!n) return text;
  const lowerBack = (n >= 17 && n <= 21) || (n >= 28 && n <= 32);
  const upperBack = (n >= 1 && n <= 5) || (n >= 12 && n <= 16);
  let s = text;
  if (!lowerBack) s = s.replace(/,? ?nerve injury( with numbness)?( \(lower\))?/g, '');
  if (!upperBack) s = s.replace(/,? ?sinus (involvement|exposure)( \(upper\))?/g, '');
  return s.replace(/ \((lower|upper)\)/g, '');
}

// Prompts that are never offered as picks (who is writing, the tooth itself).
const NOT_PICKS = new Set(['TDC Provider', 'TDC Hygienist', 'TDC Tooth', 'TDC Surfaces', 'TDC Quadrant', 'TDC Side', 'TDC Impaction', 'TDC Post op Area', 'TDC Med Hx Notes', 'TDC Complication Detail']);
// History wins over the office's usual for these (the patient's own earlier note is more specific).
const HISTORY_OVERRIDES = new Set(['TDC Abutment', 'TDC Anesthetic', 'TDC Topical']);
/** The history prediction for one prompt, or null. */
function histFor(name, tooth, patient) {
  if (name === 'TDC Shade') return tooth.Shade || null;
  if (name === 'TDC Implant') return tooth.Implant || null;
  if (name === 'TDC Abutment' && tooth.Abutment) return { value: `screw-retained Cercon 4D abutment crown on a ${tooth.Abutment.value}`, from: tooth.Abutment.from };
  // Each Dx prompt takes the diagnosis written for the same kind of work on this tooth (Ryan,
  // 2026-12-17: a wrong diagnosis showed when another procedure's was used).
  if (name === 'TDC Dx Crown') return tooth.DxCrown || tooth['Dx:crown'] || null;
  if (name === 'TDC Dx Buildup') return tooth['Dx:buildup'] || null;
  if (name === 'TDC Dx Filling') return tooth['Dx:filling'] || null;
  if (name === 'TDC Dx Ext') return tooth['Dx:extraction'] || null;
  if (/^TDC Dx\b/.test(name)) return null;
  if (name === 'TDC Implant Placed') return tooth.ImplantPlaced || null;
  if (name === 'TDC Crown Findings') return tooth.CrownFindings || null;
  if (name === 'TDC SRP Date') return patient.SrpDate || null;
  if (name === 'TDC Tooth Loss') return tooth.ToothLoss || null;
  if (name === 'TDC Perio Chart' && patient.PerioChart && !patient.chartedToday) return patient.PerioChart;
  if (name === 'TDC Anesthetic') return patient.Anesthetic || null;
  if (name === 'TDC Topical') return patient.Topical || null;
  return null;
}

/**
 * Build the note from the blocks. Returns { text, names, blanks, prompts } where `prompts` lists each
 * blank with its question and options (for Claude to fill from the dictation).
 * facts: { age (years or null), who: { name, roles } }
 */
function assemble(procs, facts = {}, data = load()) {
  const list = (Array.isArray(procs) ? procs : []).filter((p) => p && p.code && String(p.code) !== '~GRP~');
  const roles = (facts.who && facts.who.roles) || [];
  const rdh = roles.includes('hygienist') && !roles.includes('doctor');
  const { blocks, hygiene, sinus } = blocksFor(list, data, { rdh });
  const perio = list.some((p) => ['D4910', 'D4341', 'D4342'].includes(String(p.code)));
  const alerts = facts.alerts || {};
  const premed = Array.isArray(alerts.premed) ? alerts.premed : [];
  const allergies = Array.isArray(alerts.allergies) ? alerts.allergies : [];
  const warnings = [];
  if (premed.length) warnings.push(`Premed alert in Open Dental: ${premed.join('; ')}. Say whether it was taken.`);
  const hist = facts.history || {};
  if (Array.isArray(hist.warnings)) warnings.push(...hist.warnings);
  // Charted today: "completed today" is right, not the last chart's date.
  if (hist.patient) hist.patient.chartedToday = list.some((p) => ['N0012', 'D0180'].includes(String(p.code)));
  const pc = hist.patient && hist.patient.PerioChart;
  if (pc && pc.months > 12 && !hist.patient.chartedToday && list.some((p) => ['D4341', 'D4342'].includes(String(p.code)))) {
    warnings.push(`The last full perio chart is ${pc.months} months old. SRP claims want one within 12 months.`);
  }
  const parts = [];
  const names = [];
  const asks = new Map();
  const fields = [];
  for (const b of blocks) {
    const note = data.notes.get(b.key);
    if (!note) continue;
    names.push(note.AutoNoteName);
    const ctx = { proc: b.proc, laProcs: b.procs, age: Number.isFinite(facts.age) ? facts.age : null, who: facts.who || {}, sinus, hygiene, perio };
    let text = String(note.MainText).replace(/\r\n/g, '\n');
    if (b.proc && /^ext_|^implant_/.test(b.key)) text = trimRisks(text, b.proc.tooth);
    // Nitrous with oral sedation: one "Vitals after" line (in the sedation block).
    if (b.key === 'n2o' && blocks.some((x) => x.key === 'sedation')) text = text.replace(/ Vitals after: \[Prompt:"TDC Postop Vitals"\]\./, '');
    if (b.proc && isPrimary(b.proc.tooth)) text = text.replace(/#\[Prompt:"TDC Tooth"\]/g, 'primary tooth #[Prompt:"TDC Tooth"]');
    const where = b.proc && b.proc.tooth ? `#${b.proc.tooth}` : '';
    const toothHist = (b.proc && hist.byTooth instanceof Map && hist.byTooth.get(String(b.proc.tooth).trim())) || {};
    text = text.replace(PROMPT_RE, (all, name) => {
      const prompt = data.prompts.get(name) || { fill: 'visit', options: [], ControlLabel: name };
      const label = name.replace(/^TDC /, '');
      const field = (value, source, from = '') => {
        // Picks the reviewer can change with one tap (Ryan, 2026-12-14). Facts from the procedure aren't picks.
        if (prompt.fill === 'proc' || NOT_PICKS.has(name)) return;
        if (!value && !(prompt.options || []).length && prompt.ControlType !== 'Text') return;
        if (prompt.od === false) return;
        let options = prompt.ControlType === 'Text' ? (prompt.picks || []) : (prompt.options || []);
        // Next visit: what's next on the treatment plan, then Hygiene recare (Ryan, 2026-12-14).
        if (name === 'TDC NV' && facts.nextPlan) options = [facts.nextPlan, ...options.filter((o) => o !== facts.nextPlan)];
        fields.push({ id: `f${fields.length + 1}`, label, question: prompt.ControlLabel || label, where, value, options: options.slice(0, 12), many: prompt.ControlType === 'MultiResponse', source, from });
      };
      // Premed alert in Open Dental (Ryan, 2026-12-13): never the "not indicated" default; ask, and show the alert.
      if (name === 'TDC Premed' && premed.length) {
        if (!asks.has('Premed')) asks.set('Premed', { blank: 'Premed', question: prompt.ControlLabel || 'Premedication', options: ['taken as prescribed before the visit', 'indicated but not taken (see note)'], many: false });
        fields.push({ id: `f${fields.length + 1}`, label: 'Premed', question: 'Premedication (Open Dental alert)', where: '', value: '', options: ['taken as prescribed before the visit', 'indicated but not taken (see note)'], many: false, source: 'alert', from: premed.join('; ') });
        return `___(Premed) (Open Dental premed alert: ${premed.join('; ')})`;
      }
      // The patient's own history (Ryan, 2026-12-14): an earlier note on this tooth, or a deviation the patient needed.
      const h = histFor(name, toothHist, hist.patient || {});
      // The provider's own usual (learning usuals: they said Yes), in place of the office usual.
      let base = valueFor(name, prompt, ctx);
      const mine = facts.usuals && facts.usuals[label];
      const learned = mine && base === prompt.usual && (prompt.options || prompt.picks || []).includes(mine);
      if (learned) base = mine;
      const ruled = applyRules(name, base, ctx);
      if (h && (!ruled || HISTORY_OVERRIDES.has(name))) { field(h.value, 'history', h.from); return h.value; }
      if (ruled) { field(ruled, learned && ruled === mine ? 'learned' : ruled === prompt.usual ? 'usual' : 'rule'); return ruled; }
      if (prompt.optional) return ''; // optional and nothing to say: left out
      if (!asks.has(label)) asks.set(label, { blank: label, question: prompt.ControlLabel || label, options: prompt.options || [], many: prompt.ControlType === 'MultiResponse' });
      field('', 'blank');
      return `___(${label})`;
    });
    // No complication: the detail blank goes (Ryan, 2026-12-13).
    text = text.replace(/(No complications\.) ___\(Complication Detail\)/, '$1');
    // Restorative hygienist: the close names both, as on the office's Allie_Restorative note.
    if (rdh && blocks.some((x) => x.key === 'composite_rdh') && /^close_/.test(b.key)) {
      text = text.replace(/^.*; assisted by .*$/m, `${facts.who.name || '___(Hygienist)'}, RDH / Ryan Millet, DDS`);
    }
    parts.push(text.replace(/[ \t]+\n/g, '\n').trim());
  }
  let text = parts.join('\n\n');
  // Surfaces of each composite, changeable from the note (Ryan, 2026-12-14); written by the surfaces route.
  const { COMPOSITE, lettersFor } = require('./surfaces');
  for (const b of blocks) {
    const p = b.proc;
    if (!p || !COMPOSITE.test(String(p.code)) || !p.tooth) continue;
    const surf = String(p.surfaces || '').toUpperCase();
    fields.push({ id: `s${p.tooth}`, label: 'Surfaces', question: 'Surfaces', where: `#${p.tooth}`, value: surf, options: lettersFor(p.tooth), many: true, source: 'chart', kind: 'surfaces', tooth: String(p.tooth), mark: `#${p.tooth} ${surf}`.trim() });
  }
  // Children with local anesthesia: the weight, for the maximum-dose check (Ryan's rule
  // child-anesthetic-max; Open Dental's vitals aren't readable through the gateway).
  if (facts.age != null && facts.age < 18 && /carpule/i.test(text) && !/^Weight:/m.test(text)) {
    text = /^Vitals: .*$/m.test(text) ? text.replace(/^(Vitals: .*)$/m, '$1\nWeight: ___(Weight) lb') : `Weight: ___(Weight) lb\n${text}`;
    fields.unshift({ id: 'fw', label: 'Weight', question: 'Weight in pounds (for the anesthetic maximum)', where: '', value: '', options: [], many: false, source: 'blank' });
  }
  // Penicillin allergy with amoxicillin in the note (implant preop antibiotic usual): flag it.
  if (allergies.some((a) => /penicillin|amoxicillin/i.test(a)) && /amoxicillin/i.test(text)) {
    warnings.push(`Allergy in Open Dental: ${allergies.filter((a) => /penicillin|amoxicillin/i.test(a)).join(', ')}. The note says amoxicillin: check the antibiotic.`);
  }
  return { text, names, prompts: [...asks.values()], fields: fields.slice(0, 60), warnings, version: data.version };
}

module.exports = { assemble, blocksFor, load, applyRules, DRAFT_FILE, _test: { sideOf, quadrantOf, trimRisks, applyRules } };
