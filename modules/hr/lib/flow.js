'use strict';
// How a form moves, who may see it, and the seal on each signature.
//
// status: 'draft' (a manager is filling it in) → 'open' (turn: 'person', 'manager', or 'paper' while a
//         signed paper copy is on its way back) → 'done'; or 'void'.
// A signature is sealed with SHA-256 over the form's wording, every answer so far, the signature and
// the seal before it. Changing any of them later breaks the seal, and the page says so.
const crypto = require('node:crypto');
const { getForm, fieldsOf, ownerOnly, LIBRARY_VERSION } = require('./forms');

const CONSENT = 'I agree to sign this form electronically. My electronic signature means the same as signing on paper. I can ask for a paper copy, or to sign on paper instead.';
const MANAGERS = ['owner', 'admin'];
const PHASES = ['m', 'e', 'd'];

class Refused extends Error {}
const no = (m) => { throw new Refused(m); };

const isManager = (who) => who.roles.some((r) => MANAGERS.includes(r));
const isOwner = (who) => who.roles.includes('owner');
const isPerson = (who, doc, store) => { const x = doc.personId && store.person(doc.personId); return Boolean(x && x.user && x.user === who.user); };
const unlocked = (who, now = Date.now()) => who.unlockedUntil === null || who.unlockedUntil === undefined || who.unlockedUntil * 1000 > now;

/**
 * 'full'   may open it
 * 'locked' an owner who must unlock pay first
 * null     doesn't know it exists. Office managers get this for pay and medical forms, except their own.
 */
function access(who, doc, store) {
  const mine = isPerson(who, doc, store);
  const def = doc.def;
  if (def.hidden && mine && !isOwner(who)) return null;
  if (mine && !def.hidden) return doc.status === 'draft' ? (isOwner(who) ? 'full' : null) : 'full';
  if (doc.createdBy === who.user && def.route && doc.origin === 'person') return 'full';
  if (!isManager(who)) return null;
  if (def.route && doc.route && !who.roles.includes(doc.route)) return null;
  if (ownerOnly(def) && !mine) { if (!isOwner(who)) return null; return def.pay && !unlocked(who) ? 'locked' : 'full'; }
  return 'full';
}
/** Managers act on other people's forms; only an owner may act for the office on their own. */
const canManage = (who, doc, store) => isManager(who) && access(who, doc, store) === 'full' && (isOwner(who) || !isPerson(who, doc, store));

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}
function sealOf(doc, i) {
  const { hash, ...sig } = doc.sigs[i];
  const values = Object.fromEntries(sig.covers.map((ph) => [ph, doc.values[ph] || {}]));
  const files = (doc.files || []).slice(0, sig.files || 0).map((x) => ({ n: x.n, sha256: x.sha256 }));
  return crypto.createHash('sha256').update(stable({ id: doc.id, formId: doc.formId, v: doc.v, practice: doc.practice, def: doc.def, person: { id: doc.personId, name: doc.personName }, route: doc.route || null, values, files, sig, prev: i ? doc.sigs[i - 1].hash : null })).digest('hex');
}
/** true when every signature still matches what was signed, and the check copy agrees. */
function verify(doc, store) {
  const log = store.seals(doc.id);
  return doc.sigs.every((s, i) => sealOf(doc, i) === s.hash && log.some((l) => l.i === i && l.hash === s.hash));
}

const has = (doc, ph) => fieldsOf(doc.def, ph).length > 0;
const event = (doc, who, what, note) => doc.events.push({ at: new Date().toISOString(), by: who.user, name: who.name, what, ...(note ? { note } : {}) });
const SSN = /(^|\D)\d{3}[- ]\d{2}[- ]\d{4}(\D|$)/;

/** Reads the answers for one phase out of a posted form. final = required fields must be there. */
function readValues(doc, ph, body, final) {
  const out = {};
  for (const b of fieldsOf(doc.def, ph)) {
    if (b.t === 'rows') {
      const table = [];
      for (let r = 0; r < b.n; r++) { const row = b.cols.map((_, c) => String(body.get(`${ph}.${b.key}.${r}.${c}`) || '').trim().slice(0, 1000)); if (row.some(Boolean)) table.push(row); }
      if (table.length) out[b.key] = table;
      continue;
    }
    let v = String(body.get(`${ph}.${b.key}`) || '').replace(/\r\n/g, '\n').trim().slice(0, b.max || (b.type === 'area' ? 10000 : 500));
    if (b.type === 'check') v = v ? 'yes' : '';
    if (b.type === 'select' && v && !b.opts.includes(v)) no(`Choose one of the listed answers for “${b.label}”.`);
    if (b.type === 'yesno' && v && !['Yes', 'No'].includes(v)) no(`Answer yes or no for “${b.label}”.`);
    if (b.type === 'date' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) no(`“${b.label}” needs a date.`);
    if (final && b.req && !v) no(`Please fill in “${b.label}”.`);
    if (v) out[b.key] = v;
  }
  if (SSN.test(JSON.stringify(out))) no('That looks like a Social Security number. Please take it out: those go only into payroll.');
  return out;
}

function create({ store, who, formId, personId, practice, route }) {
  const form = store.formOf ? store.formOf(formId) : getForm(formId); /* with the office's own wording */ if (!form) no('That form isn’t in the library.');
  const person = personId ? store.person(personId) : null;
  if (!form.noPerson && !person) no('Choose who the form is for.');
  const self = Boolean(person && person.user && person.user === who.user);
  const asStaff = form.start !== 'manager' && (self || !isManager(who));
  if (asStaff && !self) no('You can start this form only for yourself.');
  if (!asStaff && !isManager(who)) no('Only the owner or office manager can start this form.');
  if (!asStaff && form.start === 'staff' && person && person.user) no('This person has a login, so they start this one themselves.');
  if (!asStaff && self && !isOwner(who)) no('Someone else has to start this one for you.');
  if (!asStaff && ownerOnly(form) && !isOwner(who)) no('Only the owner can start this form.');
  if (!asStaff && form.pay && fieldsOf(form, 'm').length && !unlocked(who)) no('Show owner numbers first: this form includes pay.');
  if (form.route && !['owner', 'admin'].includes(route)) no('Choose who should receive this.');
  if (form.route && !asStaff && !who.roles.includes(route)) no('You can only file this with yourself. The other person can start their own.');
  const doc = {
    id: store.newId(), formId, v: LIBRARY_VERSION, def: form, practice, personId: person ? person.id : null, personName: person ? person.name : 'Whole office',
    route: form.route ? route : null, origin: asStaff ? 'person' : 'manager', createdBy: who.user, created: new Date().toISOString(), values: {}, sigs: [], files: [], events: [], step: 0,
  };
  const needsDraft = !asStaff && (fieldsOf(form, 'm').length > 0 || form.signers[0] === 'manager');
  if (needsDraft) { doc.status = 'draft'; event(doc, who, 'Started'); } else { doc.status = 'open'; doc.turn = form.signers[0]; event(doc, who, asStaff ? 'Started' : 'Sent to sign'); }
  return store.saveDoc(doc);
}

const signsOnDraft = (doc) => doc.def.signers[0] === 'manager' && (doc.def.signers.length > 1 || !has(doc, 'd'));
function covers(doc) { return PHASES.filter((ph) => has(doc, ph) && doc.values[ph]); }
function advance(doc, who) {
  doc.step += 1;
  if (doc.step >= doc.def.signers.length) { doc.status = 'done'; doc.turn = null; doc.doneAt = new Date().toISOString(); event(doc, who, 'Completed'); } else { doc.status = 'open'; doc.turn = doc.def.signers[doc.step]; }
}
/** Which answers can be typed in right now, by whoever's turn it is. */
const phaseNow = (doc) => (doc.status === 'draft' ? 'm' : doc.status === 'open' && doc.turn !== 'paper' ? (doc.turn === 'person' ? 'e' : (has(doc, 'd') ? 'd' : null)) : null);

/** Who may act now: 'draft' | 'person' | 'in-person' | 'manager' | null */
function actor(who, doc, store) {
  if (doc.status === 'draft') return canManage(who, doc, store) ? 'draft' : null;
  if (doc.status !== 'open') return null;
  if (doc.turn === 'person') {
    if (isPerson(who, doc, store)) return 'person';
    const x = store.person(doc.personId);
    return x && !x.user && canManage(who, doc, store) ? 'in-person' : null;
  }
  if (doc.turn === 'paper') return canManage(who, doc, store) ? 'paper' : null;
  return canManage(who, doc, store) ? 'manager' : null;
}

function save({ store, who, doc, body }) {
  const a = actor(who, doc, store); const ph = phaseNow(doc);
  if (!a || !ph) no('This form can’t be changed now.');
  doc.values[ph] = readValues(doc, ph, body, false);
  return store.saveDoc(doc);
}

function strokesOf(raw) {
  if (!raw) return [];
  let s; try { s = JSON.parse(raw); } catch { no('The drawn signature didn’t come through. Please draw it again.'); }
  if (!Array.isArray(s) || s.length > 60) no('The drawn signature is too long. Please draw it again.');
  let n = 0;
  return s.map((line) => { if (!Array.isArray(line)) no('Please draw the signature again.'); return line.map((pt) => { n += 1; if (n > 6000 || !Array.isArray(pt) || pt.length !== 2) no('Please draw the signature again.'); return pt.map((x) => Math.max(0, Math.min(600, Math.round(Number(x)) || 0))); }); }).filter((l) => l.length);
}

/** Sends a form to one person, with a manager's part (m) already filled in. Skips people who have one waiting. */
function push({ store, who, formId, person, practice, m }) {
  if (store.docs().some((d) => d.personId === person.id && d.formId === formId && ['open', 'draft'].includes(d.status))) return null;
  let doc = create({ store, who, formId, personId: person.id, practice });
  if (doc.status === 'draft') {
    try { doc = send({ store, who, doc, body: m || new URLSearchParams() }); } catch (e) { store.deleteDoc(doc.id); throw e; }
  }
  return doc;
}
/** Send without signing (the office signs last, or not at all). */
function send({ store, who, doc, body }) {
  if (actor(who, doc, store) !== 'draft') no('This form was already sent.');
  if (signsOnDraft(doc)) no('Sign this one to send it.');
  doc.values.m = readValues(doc, 'm', body, true);
  doc.status = 'open'; doc.turn = doc.def.signers[0]; event(doc, who, 'Sent to sign');
  return store.saveDoc(doc);
}

const norm = (s) => String(s).normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
function sign({ store, who, doc, body }) {
  const a = actor(who, doc, store);
  if (!a || a === 'paper') no('It isn’t your turn to sign this form.');
  if (a === 'draft' && !signsOnDraft(doc)) no('Send this form first.');
  if (String(body.get('rev')) !== String(doc.rev)) no('This form changed since you opened it. Please read it again, then sign.');
  const ph = phaseNow(doc);
  if (ph) doc.values[ph] = readValues(doc, ph, body, true);
  // The office signs with one tap: they're on their own login, and the button says whose signature it is.
  const tap = ['draft', 'manager'].includes(a) && body.get('tap') === 'yes';
  if (!tap && !body.get('consent')) no('Tick the box to agree to sign electronically, or ask for a paper copy.');
  const typed = tap ? who.name : String(body.get('typed') || '').trim().slice(0, 120);
  const party = a === 'person' || a === 'in-person' ? 'person' : 'manager';
  const expect = party === 'person' ? doc.personName : who.name;
  if (norm(typed) !== norm(expect)) no(`Type the full name exactly as shown: ${expect}.`);
  const strokes = strokesOf(body.get('strokes'));
  if (a === 'in-person' && !strokes.length) no('Please draw the signature: it’s needed when signing in person.');
  const sig = { party, name: typed, user: a === 'in-person' ? null : who.user, at: new Date().toISOString(), how: a === 'in-person' ? 'in person' : 'own login', ...(a === 'in-person' ? { witness: who.user, witnessName: who.name } : {}), strokes, consent: tap ? 'Signed with one tap, on their own login.' : CONSENT, covers: covers(doc), files: doc.files.length };
  doc.sigs.push(sig);
  finishSig(store, doc);
  event(doc, who, a === 'in-person' ? `Signed in person by ${typed}` : 'Signed');
  advance(doc, who);
  return store.saveDoc(doc);
}
function finishSig(store, doc) {
  const i = doc.sigs.length - 1;
  doc.sigs[i].hash = sealOf(doc, i);
  store.logSeal({ at: doc.sigs[i].at, doc: doc.id, i, hash: doc.sigs[i].hash });
}
/** The person will sign a printed copy: hold the form open for the scan. off = back to signing on screen. */
function toPaper({ store, who, doc, off }) {
  if (doc.status !== 'open' || doc.turn !== (off ? 'paper' : 'person') || !canManage(who, doc, store)) no('This form can’t be switched now.');
  doc.turn = off ? doc.def.signers[doc.step] : 'paper'; if (!off) doc.paperFrom = doc.files.length;
  event(doc, who, off ? 'Back to signing on screen' : 'Signing on paper');
  return store.saveDoc(doc);
}
/** Files the signed paper copy. The scan carries the signatures, so the form is finished. */
function filePaper({ store, who, doc, body, now = new Date() }) {
  if (actor(who, doc, store) !== 'paper') no('This form isn’t waiting for a paper copy.');
  if (String(body.get('rev')) !== String(doc.rev)) no('This form changed since you opened it. Please look again.');
  if (doc.files.length <= (doc.paperFrom || 0)) no('Attach the scan of the signed paper first.');
  const on = String(body.get('signedOn') || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) no('Give the date written on the paper.');
  if (on > new Date(now.getTime() + 864e5).toISOString().slice(0, 10)) no('That date is in the future.');
  if (!body.get('checked')) no('Tick the box once you’ve checked the scan is complete and signed.');
  doc.sigs.push({ party: 'paper', name: doc.personName, signedOn: on, user: who.user, by: who.name, at: now.toISOString(), how: 'on paper', strokes: [], covers: covers(doc), files: doc.files.length });
  finishSig(store, doc); event(doc, who, 'Signed paper copy filed');
  doc.status = 'done'; doc.turn = null; doc.doneAt = now.toISOString(); event(doc, who, 'Completed');
  return store.saveDoc(doc);
}
/** The person won't sign: recorded by a manager, and the form carries on. */
function decline({ store, who, doc, note }) {
  if (!doc.def.decline || doc.status !== 'open' || doc.turn !== 'person' || !canManage(who, doc, store) || isPerson(who, doc, store)) no('That can’t be recorded on this form.');
  const n = String(note || '').trim().slice(0, 1000); if (!n) no('Say what happened, for example “Given a copy on Monday; preferred not to sign.”');
  doc.sigs.push({ party: 'person', declined: true, name: doc.personName, note: n, user: who.user, by: who.name, at: new Date().toISOString(), how: 'recorded by the office', strokes: [], covers: covers(doc), files: doc.files.length });
  finishSig(store, doc);
  event(doc, who, 'Recorded: would not sign', n); advance(doc, who);
  return store.saveDoc(doc);
}
function voidDoc({ store, who, doc, note }) {
  if (doc.status === 'void' || doc.status === 'draft' || !canManage(who, doc, store)) no('This form can’t be cancelled.');
  const n = String(note || '').trim().slice(0, 500); if (!n) no('Say why it’s being cancelled.');
  doc.status = 'void'; doc.turn = null; event(doc, who, 'Cancelled', n);
  return store.saveDoc(doc);
}
/** Files a paper that was signed somewhere else, with its scan, as a finished record. */
function fileRecord({ store, who, formId, person, practice, what, date, buf, now = new Date() }) {
  if (!isManager(who)) no('Only the office can file records.'); const form = getForm(formId); if (!form || !/^scan/.test(formId)) no('Choose what kind of record it is.');
  if (ownerOnly(form) && !isOwner(who)) no('Only the owner can file pay and medical papers.'); if (!person) no('Choose whose record it is.'); if (person.user && person.user === who.user && !isOwner(who)) no('Someone else has to file yours.');
  const w = String(what || '').trim().slice(0, 200); if (!w) no('Say what it is.'); const kind = MAGIC.find((k) => k[2](buf)); if (!kind) no('Use a PDF, JPG or PNG.');
  const at = now.toISOString(); const id = store.newId(); store.saveFile(id, 1, buf);
  const doc = { id, formId, v: LIBRARY_VERSION, def: { ...form, title: w }, practice, personId: person.id, personName: person.name, route: null, origin: 'manager', createdBy: who.user, created: at, values: { m: { what: w, ...(date ? { date } : {}) } }, sigs: [], step: 1, status: 'done', turn: null, doneAt: at, events: [],
    files: [{ n: 1, type: kind[0], ext: kind[1], size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), at, by: who.user, name: who.name }] };
  doc.sigs.push({ party: 'paper', name: person.name, signedOn: date || at.slice(0, 10), user: who.user, by: who.name, at, how: 'on paper', strokes: [], covers: covers(doc), files: 1 }); event(doc, who, 'Filed from a scan'); finishSig(store, doc); return store.saveDoc(doc);
}
function removeDraft({ store, who, doc }) {
  const unsigned = !doc.sigs.length;
  const mine = doc.origin === 'person' && doc.createdBy === who.user && doc.status === 'open' && doc.turn === 'person';
  const back = doc.origin === 'manager' && doc.status === 'open' && ['person', 'paper'].includes(doc.turn) && !doc.files.length && canManage(who, doc, store);
  if (!unsigned || !(mine || back || (doc.status === 'draft' && canManage(who, doc, store)))) no('Signed forms are kept. Cancel it instead.');
  store.deleteDoc(doc.id);
}

const MAGIC = [['application/pdf', 'pdf', (b) => b.subarray(0, 5).toString('latin1') === '%PDF-'], ['image/jpeg', 'jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff], ['image/png', 'png', (b) => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a']];
function attach({ store, who, doc, buf }) {
  if (doc.status === 'void' || (doc.status === 'done' && !canManage(who, doc, store)) || !(canManage(who, doc, store) || (actor(who, doc, store) === 'person'))) no('You can’t attach a file to this form.');
  if (doc.files.length >= 10) no('A form can hold 10 files.');
  const kind = MAGIC.find((k) => k[2](buf)); if (!kind) no('Attach a PDF, JPG or PNG.');
  const n = doc.files.length + 1;
  store.saveFile(doc.id, n, buf);
  doc.files.push({ n, type: kind[0], ext: kind[1], size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), at: new Date().toISOString(), by: who.user, name: who.name });
  event(doc, who, `Attached file ${n}`);
  return store.saveDoc(doc);
}

module.exports = { MAGIC, fileRecord, Refused, no, isManager, isOwner, isPerson, access, canManage, unlocked, create, save, send, sign, decline, voidDoc, removeDraft, toPaper, filePaper, push, attach, actor, phaseNow, signsOnDraft, verify, CONSENT };
