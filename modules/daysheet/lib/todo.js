'use strict';
// To do (Ryan, 2026-12-11, idea D): one short action list for each role, built from the day and
// its summary. Nothing here writes to Open Dental. When something is fixed in Open Dental
// (confirmed, verified, x-ray planned) its item drops off by itself. Ticks for the rest are shared
// by the whole office for the day, keyed by date and item id (an appointment number), with the
// staff member who ticked. In the suite they're also saved to /config/data/todo-ticks.json so a
// restart keeps them (Ryan, 2026-12-12): no patient names or details, past days dropped.

const fs = require('node:fs');
const path = require('node:path');
const { unconfirmed, clockText } = require('./huddle');

const ROLES = {
  front: 'Front desk',
  hygiene: 'Hygiene',
  doctor: 'Doctor',
};

/** Which list a person sees first: front/admin -> front, hygienist -> hygiene, doctor/assistant -> doctor, owner -> all. */
function defaultRole(roles) {
  const r = roles || [];
  if (r.includes('owner')) return 'all';
  if (r.includes('front') || r.includes('admin')) return 'front';
  if (r.includes('hygienist')) return 'hygiene';
  if (r.includes('doctor') || r.includes('assistant')) return 'doctor';
  return 'all';
}

/**
 * The lists. d = data.day(); s = buildSummary() or null; needsVerify(r) from render.
 * Each item: { id, role, what, row (day row or null), detail, at (minutes, for order) }.
 */
function buildTodo(d, s, { needsVerify }) {
  const live = d.rows.filter((r) => !r.broken && !r.complete);
  const start = (r) => {
    const m = String(r.appt.Time || r.appt.AptDateTime || '').match(/(\d{1,2}):(\d{2})(?::\d{2})?$/);
    return m ? +m[1] * 60 + +m[2] : 0;
  };
  const items = [];
  const add = (role, kind, r, what, detail = '', at = r ? start(r) : 0) => items.push({ id: `${kind}:${r ? r.appt.AptNum : at}`, role, what, row: r, detail, at });

  // Front desk
  for (const r of live) if (unconfirmed(r.appt)) add('front', 'confirm', r, 'Confirm');
  for (const r of live) if (needsVerify(r)) add('front', 'verify', r, 'Verify insurance', r.panel.ins.carrier || '');
  for (const r of live) if (r.appt.IsNewPatient && r.panel.ins.none) add('front', 'newins', r, 'Ask about insurance', 'New patient, none on file');
  const recall = s && s.tight.find((t) => t.kind === 'recall');
  for (const r of recall ? recall.rows : []) add('front', 'book', r, 'Book the next visit');
  for (const x of s && s.planned && s.planned.split ? s.schedule : []) add('front', 'sched', x.r, 'Schedule treatment', `${x.p.codes.slice(0, 3).join(', ')} · $${Math.round(x.p.total).toLocaleString('en-US')}`);

  // Hygiene
  for (const r of live) for (const f of r.panel.due.flags.filter((x) => x.state === 'add')) items.push({ id: `xray:${r.appt.AptNum}:${f.name}`, role: 'hygiene', what: `Take ${f.name}`, row: r, detail: 'Due by insurance', at: start(r) });

  // Doctor
  for (const x of s && s.planned && s.planned.split ? s.discuss : []) add('doctor', 'discuss', x.r, 'Discuss treatment', `${x.p.codes.slice(0, 3).join(', ')} · $${Math.round(x.p.total).toLocaleString('en-US')}`);
  for (const r of live) if (r.labNotBack) add('doctor', 'lab', r, 'Lab case not back', (r.panel.labsHere.find((l) => l.status !== 'ok') || {}).lab || '');
  for (const o of s ? s.openToday : []) {
    const fit = (o.fits || [])[0];
    add('doctor', 'fill', null, `Fill the ${clockText(o.start)} ${o.kind} block`, `${o.minutes} min${fit ? ` · ${fit.codes.slice(0, 2).join(', ')} could fit` : ''}`, o.start);
    if (fit) items[items.length - 1].row = fit.r;
  }

  // Each kind of task together (all the confirms, then all the verifies...), by time within it.
  const kind = (i) => i.id.split(':')[0];
  const kinds = [...new Set(items.map(kind))];
  return items.sort((a, b) => Object.keys(ROLES).indexOf(a.role) - Object.keys(ROLES).indexOf(b.role) || kinds.indexOf(kind(a)) - kinds.indexOf(kind(b)) || a.at - b.at);
}

/**
 * Ticks for the day. file: where to keep them (null = memory only: laptops, tests).
 * Saved after every change (write to a temp file, then rename); read once at start.
 */
function createTicks({ max = 5000, file = null, log = () => {} } = {}) {
  const m = new Map();
  let warned = false;
  if (file) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const [k, v] of Object.entries(saved.ticks || {})) {
        if (/^\d{4}-\d{2}-\d{2}\|[a-z]+:\d{1,10}(:[A-Z]{2,4})?$/.test(k) && v && typeof v.by === 'string' && m.size < max) m.set(k, { by: v.by.slice(0, 80), at: Number(v.at) || 0 });
      }
    } catch (err) {
      if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') log({ time: new Date().toISOString(), event: 'todo_ticks_unreadable' });
    }
  }
  const save = () => {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, ticks: Object.fromEntries(m) }), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch {
      if (!warned) log({ time: new Date().toISOString(), event: 'todo_ticks_not_saved' }); // memory still works
      warned = true;
    }
  };
  return {
    get(date) { const out = new Map(); for (const [k, v] of m) if (k.startsWith(date + '|')) out.set(k.slice(date.length + 1), v); return out; },
    set(date, id, done, user, today) {
      for (const k of m.keys()) if (k.slice(0, 10) < today) m.delete(k); // yesterday's ticks go
      const key = `${date}|${id}`;
      if (done) { if (m.size < max) m.set(key, { by: user, at: Date.now() }); } else m.delete(key);
      save();
    },
  };
}

module.exports = { ROLES, defaultRole, buildTodo, createTicks };
