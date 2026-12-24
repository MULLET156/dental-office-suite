'use strict';
// Which licenses matter now, and how soon they run out. Medical entries never come through here.
const { daysBetween } = require('./dates');
const STEPS = [90, 60, 30];

/** Where a date stands: lapsed · 30 · 60 · 90 (days left, rounded up to the step) · ok · none (no end date) */
function stage(expires, now) {
  if (!expires) return { step: 'none', days: null };
  const days = daysBetween(now, expires);
  if (days < 0) return { step: 'lapsed', days }; // good through its last day
  for (const s of [...STEPS].reverse()) if (days <= s) return { step: s, days };
  return { step: 'ok', days };
}
const words = (days) => (days < -1 ? `Lapsed ${-days} days ago` : days === -1 ? 'Lapsed yesterday' : days === 0 ? 'Last day is today' : days === 1 ? '1 day left' : `${days} days left`);
const status = (step) => (step === 'lapsed' ? 'alert' : [90, 60, 30].includes(step) ? 'warn' : step === 'ok' ? 'ok' : 'new');

/** The confirmed entry that counts for each person and kind: the one that runs latest. Older ones stay on file as "replaced". */
function current(list, kindOf) {
  const best = new Map(); const out = [];
  for (const c of list) {
    if (!c.confirmed) continue; const k = kindOf(c.kind); if (!k || k.medical) continue; if (k.adds) { out.push(c); continue; }
    const key = `${c.person} ${c.kind}`; const b = best.get(key); const rank = (x) => [x.expires || '9999-12-31', x.issued || '', x.added];
    if (!b || rank(c).join(' ') > rank(b).join(' ')) best.set(key, c);
  }
  return [...out, ...best.values()];
}
/** Everything lapsed or due within 90 days, for people who still work here, soonest first. */
function expiring({ people, licenses, kindOf, now }) {
  const here = new Map(people.filter((x) => x.status !== 'former' && x.status !== 'applicant').map((x) => [x.id, x]));
  return current(licenses, kindOf).filter((c) => here.has(c.person) && kindOf(c.kind).on !== false && !kindOf(c.kind).adds)
    .map((c) => ({ c, person: here.get(c.person), kind: kindOf(c.kind), ...stage(c.expires, now), renewal: licenses.some((q) => q.person === c.person && q.kind === c.kind && !q.confirmed) }))
    .filter((x) => x.step === 'lapsed' || typeof x.step === 'number').sort((a, b) => a.days - b.days);
}
module.exports = { STEPS, stage, words, status, current, expiring };
