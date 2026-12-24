'use strict';
// Checklists for someone starting or leaving, review dates, and time off. Pure rules; pages are in deskpages.js.
const D = require('./dates');
const WHEN = { before: 'Before day one', day1: 'Day one', week1: 'First week', month1: 'First month' };
const WHEN_OUT = { before: 'Before the last day', day1: 'Last day', week1: 'The week after' };
const t = (id, when, text, by = 'office') => ({ id, when, text, by });
// Starting lists. The office changes them in Settings. Not legal advice: dates that come from a rule say so.
const START = [
  t('welcome', 'before', 'Send the welcome guide'), t('license', 'before', 'Check licenses and permits with the board that issued them'), t('oig', 'before', 'Check the OIG exclusion list'),
  t('login', 'before', 'Make their login (Settings → People)'), t('od', 'before', 'Add them to Open Dental: employee, then user'), t('payroll', 'before', 'Add them in payroll'), t('gear', 'before', 'Get keys, name tag and uniform ready'),
  t('tour', 'day1', 'Tour: exits, eyewash, first aid, breaks, parking'), t('i91', 'day1', 'Form I-9, section 1 (by the end of day one)'), t('i92', 'week1', 'Form I-9, section 2 (within 3 business days of starting)'),
  t('hipaa', 'week1', 'Patient privacy (HIPAA) training'), t('osha', 'week1', 'Bloodborne pathogens and chemical safety training, before any exposure'), t('hepb', 'week1', 'Offer the hepatitis B vaccine, if exposed at work (within 10 working days)'),
  t('contacts', 'day1', 'Fill in your phone, address and emergency contacts', 'person'), t('certs', 'week1', 'Add your license and CPR card', 'person'),
  t('newhire', 'week1', 'Report the new hire to the state (within 20 days; payroll may do it)'), t('checkin', 'month1', '30-day check-in'), t('benefits', 'month1', 'Explain benefits and when they start'),
];
const LEAVE = [
  t('notice', 'before', 'Get the resignation in writing, or give the notice'), t('handover', 'before', 'Agree what gets handed over'), t('finalpay', 'before', 'Final pay: check your state’s deadline and plan for it'),
  t('exit', 'day1', 'Exit interview (optional)'), t('keys', 'day1', 'Keys, name tag and equipment back'), t('login', 'day1', 'Archive their login (Settings → People)'), t('od', 'day1', 'Turn off their Open Dental user'), t('shared', 'day1', 'Change shared passwords and the alarm code'),
  t('payroll', 'week1', 'End them in payroll'), t('insurance', 'week1', 'Send insurance and retirement papers'), t('former', 'week1', 'Set their status to Former here'),
];
const lists = (settings) => ({ start: START, leave: LEAVE, ...(settings.lists || {}) });
const words = { start: 'New employee checklist', leave: 'Leaving checklist' };
const begin = (settings, kind, at) => ({ kind, at, items: JSON.parse(JSON.stringify(lists(settings)[kind])), done: {} });
const left = (c, by) => (c ? c.items.filter((i) => !c.done[i.id] && (!by || i.by === by)) : []);

const addMonths = (day, n) => { const [y, m, d] = day.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`; };
const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Reviews that are due within 30 days or late. docs: every form; day(iso): the office's calendar day. */
function reviews({ people, docs, now, day, conf }) {
  const c = { on: true, first: 90, every: 12, ...(conf || {}) }; if (!c.on) return [];
  return people.filter((x) => x.kind === 'employee' && !x.left && !x.exempt && x.status === 'active' && D.isDay(x.start) && x.start <= now).flatMap((x) => {
    const mine = docs.filter((d) => d.personId === x.id && d.status !== 'void'); const out = [];
    const first = addDays(x.start, c.first); if (c.first && D.daysBetween(x.start, now) <= c.first + 120 && !mine.some((d) => d.formId === 'review-90')) out.push({ x, form: 'review-90', title: `${c.first}-day review`, due: first });
    if (c.every && !mine.some((d) => d.formId === 'review-annual' && d.status !== 'done')) { const last = mine.filter((d) => d.formId === 'review-annual' && d.doneAt).map((d) => day(d.doneAt)).sort().pop(); let due = addMonths(last || x.start, c.every); if (!last) while (D.daysBetween(due, now) > 180) due = addMonths(due, 12); out.push({ x, form: 'review-annual', title: 'Yearly review', due }); }
    return out.filter((r) => D.daysBetween(now, r.due) <= 30);
  }).sort((a, b) => a.due.localeCompare(b.due));
}
/** Time off from finished requests: approved ones with their dates. */
function away({ docs }) {
  return docs.filter((d) => ['time-off', 'bereavement'].includes(d.formId) && d.status === 'done' && /^Approved/.test(((d.values.d || {}).decision) || '')).map((d) => ({ d, personId: d.personId, name: d.personName, from: d.values.e.from, to: d.values.e.to || d.values.e.from, kind: d.formId === 'bereavement' ? 'Bereavement' : d.values.e.kind, hours: d.values.e.hours || '' })).filter((q) => D.isDay(q.from) && D.isDay(q.to)).sort((a, b) => a.from.localeCompare(b.from));
}
/** Work anniversaries in the next n days. */
function anniversaries({ people, now, days = 30 }) {
  return people.filter((x) => !x.left && x.kind !== 'applicant' && D.isDay(x.start)).flatMap((x) => { const md = x.start.slice(5); for (const y of [Number(now.slice(0, 4)), Number(now.slice(0, 4)) + 1]) { const on = D.isDay(`${y}-${md}`) ? `${y}-${md}` : `${y}-02-28`; const n = D.daysBetween(now, on); const yrs = y - Number(x.start.slice(0, 4)); if (n >= 0 && n <= days && yrs > 0) return [{ x, on, years: yrs }]; } return []; }).sort((a, b) => a.on.localeCompare(b.on));
}
module.exports = { WHEN, WHEN_OUT, START, LEAVE, lists, words, begin, left, reviews, away, anniversaries, addMonths, addDays };
