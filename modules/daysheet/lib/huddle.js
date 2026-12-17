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
 * When lunch starts: the first gap of 45 minutes or more with nobody booked in any chair that
 * starts between 11:00 and 13:30, with appointments again after it. Null when there isn't one.
 */
function lunchStart(iv) {
  const busy = new Array(24 * 60).fill(false);
  for (const x of iv) for (let m = x.s; m < x.e && m < busy.length; m++) busy[m] = true;
  for (let m = 11 * 60; m <= 13 * 60 + 30; m++) {
    if (busy[m] || (m > 0 && !busy[m - 1])) continue;
    let n = 0;
    while (m + n < busy.length && !busy[m + n]) n++;
    if (n >= 45 && m + n < busy.length && busy.slice(m + n).some(Boolean)) return m;
  }
  return null;
}

/**
 * Tight spots: things in the day's schedule that may cause trouble: two patients in one chair
 * at once, a lab case not back for its seat, patients not confirmed, a new patient with no
 * insurance on file, a long visit right before lunch or the end of the day (Ryan, 2026-12-05),
 * and patients leaving without their next visit booked (needs the recall report: next).
 * rows: the day's rows (data.assembleDay). Broken and finished visits are left out.
 */
function tightSpots(rows, { next = null } = {}) {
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

  // A new patient with no insurance on file: ask about coverage before they sit down.
  for (const r of live.filter((x) => (x.appt.IsNewPatient === true || x.appt.IsNewPatient === 1 || x.appt.IsNewPatient === 'true') && x.panel && x.panel.ins && x.panel.ins.none)) {
    out.push({ status: 'warn', kind: 'newpt', at: startOf(r.appt) || 0, title: `New patient at ${clockText(startOf(r.appt) || 0)}, no insurance on file`, rows: [r] });
  }

  // A long visit (90 min or more) that ends right before lunch or the end of the day: little room to run over.
  const dayEnd = iv.reduce((m, x) => Math.max(m, x.e), 0);
  const lunch = lunchStart(iv);
  for (const x of iv.filter((y) => y.m >= 90)) {
    const beforeLunch = lunch !== null && x.e <= lunch && lunch - x.e <= 15;
    const endsDay = x.e >= dayEnd - 15;
    if (beforeLunch || endsDay) out.push({ status: 'warn', kind: 'long', at: x.s, title: `${x.m}-minute visit at ${clockText(x.s)} runs up to ${endsDay ? 'the end of the day' : 'lunch'}`, rows: [x.r] });
  }

  // Leaving without the next visit booked (recall report, when the gateway has it).
  if (next) {
    const unbooked = live.filter((r) => { const n = next.get(Number(r.appt.PatNum)); return n && n.due && !n.booked; });
    if (unbooked.length) out.push({ status: 'info', kind: 'recall', at: 9998, title: `${unbooked.length} leaving without the next visit booked`, rows: unbooked });
  }
  const order = { alert: 0, warn: 1, info: 2 };
  return out.sort((p, q) => order[p.status] - order[q.status] || p.at - q.at);
}

/** Which planned codes suit which block (block scheduling, Ryan 2026-12-02). */
const FILLING = /^D2(1|3)\d\d$/; // amalgam and composite fillings
const PRODUCTION = /^D(2[5-9]\d\d|3\d{3}|6\d{3}|7\d{3})$/; // inlays, onlays, crowns, endo, implants, surgery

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
function buildSummary(d, { today, prev, next, goals, prod, wins, openings, plan, nextOfficeDay, recall = null }) {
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
    // Per clinic day (Ryan, 2026-12-16; his production-per-working-day measure): what each remaining
    // day with a goal (today on) must produce to reach the month's goal, given what's produced so far.
    const daysLeft = days.filter((k) => k >= today && byDay.get(k).goal > 0).length;
    const perDay = prod && goal && daysLeft ? Math.max(0, Math.ceil((goal - soFar) / daysLeft)) : null;
    month = { label: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long' }).format(new Date(`${ym}-15T00:00:00Z`)), goal: goal || null, produced: prod ? soFar : null, scheduled: ahead, projected, daysLeft, perDay, pct: pct(projected, goal) };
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

  // Room to add treatment (Ryan, 2026-12-05): each open production or filling block today, with
  // the patients here that day whose planned treatment fits that kind of block, closest in time first.
  const kindOf = (code) => (FILLING.test(code) ? 'filling' : PRODUCTION.test(code) ? 'production' : null);
  const fitsFor = (kind) => {
    const pool = byPat
      ? [...schedule.map((x) => ({ ...x, status: 'schedule' })), ...discuss.map((x) => ({ ...x, status: 'discuss' }))].map((x) => ({ r: x.r, status: x.status, codes: x.p.codes.filter((c) => kindOf(c) === kind), total: x.p.total }))
      : fallback.map((r) => ({ r, status: 'planned', codes: r.panel.items.flatMap((i) => i.codes || []).filter((c) => kindOf(c) === kind), total: r.panel.total }));
    return pool.filter((x) => x.codes.length && !x.r.complete);
  };
  // Open boxes in the chairs view (Ryan, 2026-12-16): who here could fit a gap starting at `start`,
  // for one kind of block or either, closest in time first.
  const fitsAt = (start, kinds = ['production', 'filling']) => {
    const seen = new Set();
    return kinds.flatMap((k) => fitsFor(k).map((x) => ({ ...x, kind: k })))
      .map((x) => ({ ...x, gap: Math.abs((startOf(x.r.appt) || 0) - start) }))
      .sort((a, b) => a.gap - b.gap || b.total - a.total)
      .filter((x) => !seen.has(x.r.appt.PatNum) && seen.add(x.r.appt.PatNum))
      .slice(0, 3);
  };
  for (const o of openToday) {
    o.fits = fitsFor(o.kind)
      .map((x) => ({ ...x, gap: Math.abs((startOf(x.r.appt) || 0) - o.start) }))
      .sort((a, b) => a.gap - b.gap || b.total - a.total)
      .slice(0, 3);
  }

  // Who's here with treatment to schedule (any kind).
  const here = (byPat ? schedule.concat(discuss).map((x) => ({ r: x.r, total: x.p.total, status: schedule.includes(x) ? 'schedule' : 'discuss' })) : fallback.map((r) => ({ r, total: r.panel.total, status: 'planned' })))
    .filter((x) => !x.r.complete)
    .sort((a, b) => b.total - a.total);

  const w = winRow
    ? { date: odDate(winRow.Date) || prev, production: num(winRow.Production), goal: goalOf(prev), newPatients: num(winRow.NewPatients), scheduledProcedures: num(winRow.ScheduledProcedures), scheduledAmount: num(winRow.ScheduledAmount), sameDayProcedures: num(winRow.SameDayProcedures), sameDayAmount: num(winRow.SameDayAmount) }
    : null;
  if (w) w.pct = w.production !== null ? pct(w.production, w.goal) : null;

  return {
    fitsAt,
    date, today, prev, next, nextOfficeDay,
    goalLines, month, openings: next3, openToday, room: here,
    planned, discuss: discuss.sort(byTime), schedule: schedule.sort(byTime),
    wins: w, tight: tightSpots(d.rows, { next: recall ? recallByPatient(recall) : null }),
  };
}

/** recall rows -> Map(PatNum -> { due, booked }): due = a recall is due by the date; booked = a future visit exists. */
function recallByPatient(rows) {
  const m = new Map();
  for (const r of rows || []) m.set(Number(r.PatNum), { due: !!(r.RecallDue || r.DateDue), booked: !!(r.NextVisit || r.DateScheduled) && String(r.NextVisit || r.DateScheduled).slice(0, 4) !== '0001' });
  return m;
}

module.exports = { recallByPatient, lunchStart, buildSummary, tightSpots, planByPatient, unconfirmed, minutesOf, clockText };
