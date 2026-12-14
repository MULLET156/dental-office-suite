'use strict';
/**
 * Hourly cost per person and per job title (Ryan, 2026-12-13).
 *
 * Each person's hourly pay is typed in by the owner (QuickBooks only shares payroll by
 * account, not by paycheck). Over the same 12 full months as the overhead figures:
 *   pay cost   = Σ hourly pay × hours clocked in Open Dental, for the people with a pay rate
 *   loading    = the QuickBooks staff accounts ÷ pay cost (employer taxes, benefits, PTO,
 *                bonuses, everything payroll adds on top of the hours worked)
 *   cost/hour  = hourly pay × loading, per person; a job title's is the average of its
 *                people, weighted by their hours.
 * Without QuickBooks the loading is 1 (pay only). Owner only; nothing here is logged.
 */

/**
 * @param oh       lib/overhead.js summary (oh.ok, oh.year, oh.accounts), or null
 * @param hours    rows of staff_hours_by_employee for those 12 months
 * @param settings { employees: {num: title}, pay: {num: $/h} }
 */
function suggest(oh, hours, settings) {
  const employees = settings.employees || {};
  const pay = settings.pay || {};
  const books = oh && oh.ok && oh.year ? oh.accounts.filter((a) => a.group === 'staff').reduce((t, a) => t + (a.total || 0), 0) : null;
  const people = [];
  const missing = [];
  let payCost = 0;
  for (const e of hours || []) {
    const h = Number(e.Hours) || 0;
    const id = String(e.EmployeeNum);
    const title = employees[id];
    if (!(h > 0) || !title) continue; // not counted (the owner) or no hours
    const rate = pay[id];
    const name = String(e.FName || `#${id}`);
    if (!rate) { missing.push({ id, name, hours: Math.round(h) }); continue; }
    payCost += rate * h;
    people.push({ id, name, title, hours: h, pay: rate });
  }
  const loading = books !== null && payCost > 0 ? books / payCost : null;
  const titles = {};
  for (const p of people) {
    p.cost = Math.round(p.pay * (loading || 1) * 100) / 100;
    const t = titles[p.title] || (titles[p.title] = { hours: 0, dollars: 0 });
    t.hours += p.hours; t.dollars += p.cost * p.hours;
  }
  for (const t of Object.values(titles)) { t.rate = t.hours > 0 ? Math.round((t.dollars / t.hours) * 100) / 100 : null; t.hours = Math.round(t.hours); delete t.dollars; }
  for (const p of people) p.hours = Math.round(p.hours);
  return { ok: people.length > 0, label: oh && oh.year ? oh.year.label : null, loading, books: books === null ? null : Math.round(books), payCost: Math.round(payCost), people, titles, missing };
}

module.exports = { suggest };
