'use strict';
// The day summary (Ryan, 2026-12-02): goal for this day, the last clinic day and the next,
// the month's goal and projection, the next openings, planned treatment on this day's patients,
// the last clinic day's wins, tight spots and room to add treatment. Shown as cards on Today
// and, shorter, on the Morning huddle. Pure functions: data.js fetches, render.js draws.

const { addDays, odDate } = require('./dates');

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const sum = (xs) => xs.reduce((a, b) => a + (Number(b) || 0), 0);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

/** "2026-12-02 10:30:00" or "10:30" -> minutes after midnight. */
function minutesOf(t) {
  const m = /(\d{1,2}):(\d{2})/.exec(String(t || '').slice(-8));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
const startOf = (a) => minutesOf(a.Time || a.AptDateTime);
const clockText = (mins) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/** An appointment not yet confirmed (Open Dental's confirmation names vary by office). */
const unconfirmed = (a) => /^\s*$|unconf|not\s*(yet\s*)?conf|not\s*called|no\s*answer/i.test(String(a.Confirmed || ''));

/**
 * Tight spots: things in the day's schedule that may cause trouble: two patients in one chair
 * at once, a lab case not back for its seat, and patients not confirmed.
 * rows: the day's rows (data.assembleDay). Broken and finished visits are left out.
 */
function tightSpots(rows) {
  const live = rows.filter((r) => !r.broken && !r.complete);
  const iv = live
    .map((r) => ({ r, a: r.appt, s: startOf(r.appt), m: Number(r.appt.Minutes) || 0 }))
    .filter((x) => x.s !== null && x.m > 0)
    .map((x) => ({ ...x, e: x.s + x.m }));
  const out = [];
  // A doctor in two chairs at once is left out on purpose: running two chairs with an assistant is normal.

  // Two patients in one chair at the same time.
  const byOp = new Map();
  for (const x of iv) if (x.a.OpName) byOp.set(x.a.OpName, [...(byOp.get(x.a.OpName) || []), x]);
  for (const [op, xs] of byOp) {
    xs.sort((p, q) => p.s - q.s);
    for (let i = 1; i < xs.length; i++) {
      if (xs[i].s < xs[i - 1].e) out.push({ status: 'alert', kind: 'chair', at: xs[i].s, title: `Double-booked: ${op} at ${clockText(xs[i].s)}`, rows: [xs[i - 1].r, xs[i].r] });
    }
  }
  // Lab cases not back for today's seat.
  for (const r of live.filter((x) => x.labNotBack)) out.push({ status: 'alert', kind: 'lab', at: startOf(r.appt) || 0, title: `Lab case not back for ${clockText(startOf(r.appt) || 0)}`, rows: [r] });
  // Unconfirmed patients, one line for all of them.
  const unc = live.filter((r) => unconfirmed(r.appt));
  if (unc.length) out.push({ status: 'warn', kind: 'unconfirmed', at: 9999, title: `${unc.length} not confirmed`, rows: unc });
  const order = { alert: 0, warn: 1 };
  return out.sort((p, q) => order[p.status] - order[q.status] || p.at - q.at);
}

/** Huddle lists run in appointment order. */
const byTime = (a, b) => (startOf(a.r.appt) || 0) - (startOf(b.r.appt) || 0);

/** plan_status rows -> Map(PatNum -> { discuss, schedule, declined }), each { total, procedures, codes }. */
function planByPatient(plan) {
  const m = new Map();
  for (const p of plan || []) {
    const k = Number(p.PatNum);
    const v = m.get(k) || {};
    v[p.Status] = { total: Number(p.Total) || 0, procedures: Number(p.Procedures) || 0, codes: String(p.Codes || '').split(',').filter(Boolean) };
    m.set(k, v);
  }
  return m;
}

/**
 * Everything the cards and the huddle lists need.
 * d: the day (data.day); s: raw report answers (null when the gateway doesn't have that report).
 */
function buildSummary(d, { today, prev, next, goals, prod, wins, openings, plan, nextOfficeDay }) {
  const date = d.date;
  const byDay = new Map();
  for (const g of goals || []) {
    const k = odDate(g.Date);
    const v = byDay.get(k) || { goal: 0, scheduled: 0 };
    v.goal += Number(g.Goal) || 0;
    v.scheduled += Number(g.ScheduledProduction) || 0;
    byDay.set(k, v);
  }
  const produced = new Map((prod || []).map((p) => [odDate(p.ProcDate), Number(p.GrossProduction) || 0]));
  const winRow = (wins || [])[0] || null;
  const hasGoals = !!goals;

  // Goal: actual production for days before today, scheduled production from today on.
  const amountFor = (k) => {
    if (k < today) {
      if (produced.has(k)) return { amount: produced.get(k), kind: 'produced' };
      if (winRow && odDate(winRow.Date) === k) return { amount: Number(winRow.Production) || 0, kind: 'produced' };
      return { amount: prod ? 0 : null, kind: 'produced' };
    }
    if (k === date && d.goals && d.goals.office && d.goals.office.scheduled !== null) return { amount: d.goals.office.scheduled, kind: 'scheduled' };
    return { amount: byDay.has(k) ? byDay.get(k).scheduled : null, kind: 'scheduled' };
  };
  const goalOf = (k) => (byDay.has(k) && byDay.get(k).goal ? byDay.get(k).goal : k === date && d.goals && d.goals.office.goal ? d.goals.office.goal : null);
  const line = (k, label) => (k ? { date: k, label, goal: goalOf(k), ...amountFor(k), pct: null } : null);
  const goalLines = [
    line(prev, prev === addDays(date, -1) ? 'Yesterday' : 'Last clinic day'),
    line(date, date === today ? 'Today' : 'This day'),
    line(next, next === addDays(date, 1) ? 'Tomorrow' : 'Next clinic day'),
  ].filter(Boolean).map((l) => ({ ...l, pct: l.amount !== null ? pct(l.amount, l.goal) : null }));

  // Month: goal = the daily goals added up (Ryan, 2026-12-02); projected = produced so far + scheduled from today on.
  let month = null;
  if (hasGoals) {
    const ym = date.slice(0, 7);
    const days = [...byDay.keys()].filter((k) => k.slice(0, 7) === ym);
    const goal = sum(days.map((k) => byDay.get(k).goal));
    const soFar = sum([...produced.entries()].filter(([k]) => k.slice(0, 7) === ym && k < today).map(([, v]) => v));
    const ahead = sum(days.filter((k) => k >= today).map((k) => byDay.get(k).scheduled));
    const projected = soFar + ahead;
    month = { label: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long' }).format(new Date(`${ym}-15T00:00:00Z`)), goal: goal || null, produced: prod ? soFar : null, scheduled: ahead, projected, pct: pct(projected, goal) };
  }

  // Next openings: the first of each kind from now; and today's production / filling time.
  let next3 = null;
  let openToday = [];
  if (openings) {
    const norm = openings.map((o) => ({ kind: String(o.Kind || '').toLowerCase(), date: odDate(o.Date), start: minutesOf(o.Start), end: minutesOf(o.End), minutes: Number(o.Minutes) || 0, opNum: o.OpNum, provNum: o.ProvNum }));
    next3 = ['production', 'filling', 'hygiene'].map((k) => ({ kind: k, first: norm.filter((o) => o.kind === k).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0] || null }));
    openToday = norm.filter((o) => o.date === date && (o.kind === 'production' || o.kind === 'filling')).sort((a, b) => a.start - b.start);
  }

  // Planned treatment on this day's patients: to discuss / to schedule (plan_status), declined apart.
  const live = d.rows.filter((r) => !r.broken);
  const byPat = plan ? planByPatient(plan) : null;
  const firstRow = new Map();
  for (const r of live) if (!firstRow.has(r.appt.PatNum)) firstRow.set(r.appt.PatNum, r);
  const pick = (status) => (byPat ? [...firstRow.values()].map((r) => ({ r, p: (byPat.get(Number(r.appt.PatNum)) || {})[status] })).filter((x) => x.p && x.p.total > 0) : []);
  const discuss = pick('discuss');
  const schedule = pick('schedule');
  const declined = pick('declined');
  const fallback = [...firstRow.values()].filter((r) => r.panel.items.length);
  const planned = byPat
    ? { total: sum([...discuss, ...schedule].map((x) => x.p.total)), patients: new Set([...discuss, ...schedule].map((x) => x.r.appt.PatNum)).size, discuss: sum(discuss.map((x) => x.p.total)), schedule: sum(schedule.map((x) => x.p.total)), declined: sum(declined.map((x) => x.p.total)), declinedPatients: declined.length, split: true }
    : { total: sum(fallback.map((r) => r.panel.total)), patients: fallback.length, split: false };

  // Room to add treatment: open production / filling time today, and who's here with treatment to schedule.
  const here = (byPat ? schedule.concat(discuss).map((x) => ({ r: x.r, total: x.p.total, status: schedule.includes(x) ? 'schedule' : 'discuss' })) : fallback.map((r) => ({ r, total: r.panel.total, status: 'planned' })))
    .filter((x) => !x.r.complete)
    .sort((a, b) => b.total - a.total);

  const w = winRow
    ? { date: odDate(winRow.Date) || prev, production: num(winRow.Production), goal: goalOf(prev), newPatients: num(winRow.NewPatients), scheduledProcedures: num(winRow.ScheduledProcedures), scheduledAmount: num(winRow.ScheduledAmount), sameDayProcedures: num(winRow.SameDayProcedures), sameDayAmount: num(winRow.SameDayAmount) }
    : null;
  if (w) w.pct = w.production !== null ? pct(w.production, w.goal) : null;

  return {
    date, today, prev, next, nextOfficeDay,
    goalLines, month, openings: next3, openToday, room: here,
    planned, discuss: discuss.sort(byTime), schedule: schedule.sort(byTime),
    wins: w, tight: tightSpots(d.rows),
  };
}

module.exports = { buildSummary, tightSpots, planByPatient, unconfirmed, minutesOf, clockText };
