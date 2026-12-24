'use strict';
// Days are plain "2026-12-31" text in the office's own time zone (from the Dashboard), never UTC.
const isDay = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false; const d = new Date(`${s}T12:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const today = (tz, now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const show = (s, o) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...(o || { month: 'short', day: 'numeric', year: 'numeric' }) });
const stamp = (iso, tz) => new Date(iso).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Days until the next birthday; Feb 29 counts as Feb 28 in other years. */
function untilBirthday(md, now) {
  const y = Number(now.slice(0, 4)); const on = (yr) => { const s = `${yr}-${String(md.m).padStart(2, '0')}-${String(md.d).padStart(2, '0')}`; return isDay(s) ? s : `${yr}-02-28`; };
  const n = daysBetween(now, on(y)); return n >= 0 ? n : daysBetween(now, on(y + 1));
}
module.exports = { isDay, today, daysBetween, show, stamp, MONTHS, untilBirthday };
