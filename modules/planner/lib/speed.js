'use strict';
// How fast plans and notes get done, without keeping any text (design doc: "No proof it's faster").
// changedShare compares the drafted note with the confirmed one, word by word, and
// returns a number 0..1; only that number goes into history.

/** Share of words changed between two texts: 0 = same, 1 = nothing in common. */
function changedShare(before, after) {
  const a = String(before || '').split(/\s+/).filter(Boolean).slice(0, 3000);
  const b = String(after || '').split(/\s+/).filter(Boolean).slice(0, 3000);
  if (!a.length && !b.length) return 0;
  if (!a.length || !b.length) return 1;
  // Longest common subsequence of words, two rows at a time.
  let prev = new Uint16Array(b.length + 1);
  let cur = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    [prev, cur] = [cur, prev];
    cur.fill(0);
  }
  const lcs = prev[b.length];
  return Math.round((1 - (2 * lcs) / (a.length + b.length)) * 1000) / 1000;
}

function median(xs) {
  const v = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Seconds from opening the patient (draft.openedAt, ms) to Confirm. */
function startToConfirmSeconds(draft, nowMs) {
  const opened = Number(draft.openedAt);
  if (!Number.isFinite(opened) || opened <= 0) return undefined;
  const s = Math.round((nowMs - opened) / 1000);
  return s >= 0 ? s : undefined;
}

/** A plan's lines as words, for changedShare: one word per line (kind, code, tooth, surfaces, diagnosis). */
function planWords(items) {
  return (Array.isArray(items) ? items : []).filter(Boolean).map((l) => [l.kind || '', l.procCode || '', l.tooth || '', l.surfaces || '', l.dxDefNum || ''].join('/')).join(' ');
}

/** Written notes in the last `days`: how many, median seconds to Confirm, median % changed. */
function speedStats(history, nowMs, days = 30) {
  const since = new Date(nowMs - days * 86400000).toISOString();
  const rows = history.filter((e) => e.result === 'written' && e.time >= since);
  // A note confirmed hours later (an earlier day, or left open) says nothing about speed.
  const secs = rows.map((e) => e.startToConfirmSeconds).filter((s) => Number.isFinite(s) && s <= 3600);
  const pct = rows.map((e) => e.changedPct).filter((p) => Number.isFinite(p));
  return { written: rows.length, timed: secs.length, medianSeconds: median(secs), medianChangedPct: median(pct), asDrafted: rows.filter((e) => e.changedPct === 0).length };
}

module.exports = { changedShare, median, startToConfirmSeconds, speedStats, planWords };
