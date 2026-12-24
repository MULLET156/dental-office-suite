'use strict';
// Which forms every employee must have on file, and where each person stands.
// The list is the office's own (HR → Required → Change the list). These are the starting choices.
const { FORMS, getForm, fieldsOf, ownerOnly } = require('./forms');

// Papers kept outside this app (payroll or a locked I-9 file): the office ticks them off, nothing is stored here.
const OUTSIDE = [
  { id: 'i9', title: 'Form I-9', where: 'Kept apart, in the I-9 file' },
  { id: 'w4', title: 'Form W-4', where: 'Kept in payroll', pay: true },
  { id: 'orw4', title: 'Form OR-W-4', where: 'Kept in payroll', pay: true },
];
const WHO = { all: 'Everyone, temps too', team: 'Employees', new: 'New employees only' };
const DEFAULTS = {
  i9: { who: 'all', every: 0 }, w4: { who: 'all', every: 0 }, orw4: { who: 'all', every: 0 },
  'employee-info': { who: 'all', every: 0 }, 'employment-agreement': { who: 'team', every: 0 }, 'policy-manual-ack': { who: 'all', every: 0 },
  'harassment-policy-ack': { who: 'all', every: 0 }, confidentiality: { who: 'all', every: 0 }, 'safe-workplace': { who: 'all', every: 0 },
  'official-notices': { who: 'all', every: 0 }, 'direct-deposit': { who: 'all', every: 0 }, paystub: { who: 'all', every: 0 },
  'job-description-ack': { who: 'team', every: 0 }, 'orientation-checklist': { who: 'new', every: 0 },
};
/** A form can be required when it's signed by the person and isn't medical, a complaint, or a manager's own notes. */
const canRequire = (x) => x.signers.includes('person') && !x.medical && !x.route && !x.hidden && !x.noPerson;
/** Can go straight out: nothing for a manager to fill in or sign first. */
const canPush = (x) => x.signers[0] === 'person' && !x.route && !x.hidden && !x.noPerson && !x.medical && x.start !== 'staff';
const readyToSend = (x) => canPush(x) && !fieldsOf(x, 'm').some((f) => f.req);

function list(settings) {
  const cfg = settings.required || DEFAULTS;
  const outside = OUTSIDE.filter((o) => cfg[o.id]).map((o) => ({ ...o, outside: true, ...cfg[o.id] }));
  return [...outside, ...FORMS.filter((x) => cfg[x.id] && canRequire(x)).map((x) => ({ id: x.id, title: x.title, form: x, ...cfg[x.id] }))];
}
function applies(item, person, settings) {
  if (person.kind === 'applicant' || person.left || person.exempt) return false;
  if (item.who === 'all') return true;
  if (person.kind !== 'employee') return false;
  return item.who === 'team' || Boolean(person.start && settings.since && person.start >= settings.since);
}
const old = (iso, months, now) => { if (!months) return false; const d = new Date(iso); d.setMonth(d.getMonth() + months); return d <= now; };

/** Signing the office's own manual or job description (policies.js) counts for these. */
const BY_POLICY = { 'policy-manual-ack': 'manual', 'job-description-ack': 'job' };
/** state: done · declined · waiting · overdue · review · draft · missing · renew */
function check(person, { docs, settings, now = new Date() }) {
  return list(settings).filter((i) => applies(i, person, settings)).map((item) => {
    if (item.outside) {
      const r = (person.records || {})[item.id];
      return { item, rec: r, state: !r ? 'missing' : old(r.date, item.every, now) ? 'renew' : 'done' };
    }
    const mine = docs.filter((d) => d.personId === person.id && (d.formId === item.id || (d.def && d.def.policy && d.def.policy.kind === BY_POLICY[item.id])) && d.status !== 'void').sort((a, b) => (a.created < b.created ? 1 : -1));
    const done = mine.find((d) => d.status === 'done'); const fresh = done && !old(done.doneAt, item.every, now);
    const going = mine.find((d) => d.status !== 'done');
    if (fresh) return { item, doc: done, state: done.sigs.some((s) => s.declined) ? 'declined' : 'done' };
    if (going) {
      if (going.status === 'draft') return { item, doc: going, state: 'draft' };
      if (going.turn !== 'person') return { item, doc: going, state: 'review' };
      return { item, doc: going, state: now - new Date(going.created) > (settings.dueDays || 14) * 864e5 ? 'overdue' : 'waiting' };
    }
    return { item, state: done ? 'renew' : 'missing', doc: done };
  });
}
/** Pay items are the owner's: an office manager doesn't see them on anyone's list. */
const ownerItem = (i) => Boolean(i.outside ? i.pay : ownerOnly(i.form));
const settled = (c) => c.state === 'done' || c.state === 'declined';
module.exports = { OUTSIDE, WHO, DEFAULTS, canRequire, canPush, readyToSend, list, applies, check, settled, ownerItem, getForm };
