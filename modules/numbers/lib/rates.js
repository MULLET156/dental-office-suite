'use strict';
/**
 * Suggested hourly cost per job title from QuickBooks payroll (Ryan, 2026-12-13).
 *
 * Over the same 12 full months as the overhead figures: each job title's wage accounts
 * (by name: front office, assistant, hygienist, aux/other), plus its share of the staff
 * accounts that aren't for one title (payroll taxes, retirement, health insurance, worker's
 * comp…), shared out by wages; divided by the hours the people in that title clocked in
 * Open Dental. Clocked hours leave out PTO and holidays, so those are built into the rate.
 * Owner only; nothing here is logged.
 */

// Which job title a staff account's name points to; null = shared by everyone.
function titleOf(name) {
  const n = String(name || '').toLowerCase();
  if (/hygien/.test(n)) return 'hygienist';
  if (/assist/.test(n)) return 'assistant';
  if (/front|reception|office manager|business office|admin/.test(n)) return 'front';
  if (/\baux|other staff|steril/.test(n)) return 'other';
  return null;
}

/**
 * @param oh       lib/overhead.js summary (needs oh.ok, oh.year, oh.accounts)
 * @param hours    rows of staff_hours_by_employee for oh.year's dates
 * @param employees settings.employees ({ EmployeeNum: title })
 */
function suggest(oh, hours, employees) {
  if (!oh || !oh.ok || !oh.year) return { ok: false };
  const staff = oh.accounts.filter((a) => a.group === 'staff' && a.total);
  if (!staff.length) return { ok: false };
  const direct = { front: 0, assistant: 0, hygienist: 0, other: 0 };
  let shared = 0;
  for (const a of staff) { const t = titleOf(a.name); if (t) direct[t] += a.total; else shared += a.total; }
  const wages = Object.values(direct).reduce((x, y) => x + y, 0);
  const clocked = { front: 0, assistant: 0, hygienist: 0, other: 0 };
  const unassigned = [];
  for (const e of hours || []) {
    const h = Number(e.Hours) || 0;
    if (!(h > 0)) continue;
    const t = employees[String(e.EmployeeNum)];
    if (t && clocked[t] !== undefined) clocked[t] += h;
    else unassigned.push({ name: String(e.FName || `#${e.EmployeeNum}`), hours: Math.round(h) });
  }
  const titles = {};
  for (const t of Object.keys(direct)) {
    const cost = direct[t] + (wages > 0 ? shared * (direct[t] / wages) : 0);
    titles[t] = { cost: Math.round(cost), hours: Math.round(clocked[t]),
      rate: cost > 0 && clocked[t] > 0 ? Math.round((cost / clocked[t]) * 100) / 100 : null,
      why: cost > 0 && !(clocked[t] > 0) ? 'nobody' : !(cost > 0) ? 'nopay' : null };
  }
  return { ok: true, label: oh.year.label, titles, unassigned, shared: Math.round(shared) };
}

module.exports = { suggest, titleOf };
