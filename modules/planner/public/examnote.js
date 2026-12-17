/*
 * The exam note beside the plan draft (Ryan, 2026-12-13): findings, diagnosis and planned
 * treatment, tooth by tooth, so nothing is missed before the visit's note is written in Smart Notes.
 * The same file builds it on the server (first view) and in the browser (as lines are edited).
 * Plain text, no patient name.
 */
(function (root) {
  'use strict';

  // A line: { kind: 'plan'|'finding', code, descript, tooth, surfaces, range, priority, dx, reason, visit, optionB, off, seat }
  function toothLabel(l) {
    var t = l.range ? '#' + l.range.split(',').join(', #') : (l.tooth ? '#' + l.tooth : '');
    return (t + (l.surfaces ? ' ' + l.surfaces : '')).trim();
  }

  // Open Dental's names are long; the note uses the part before the first comma.
  function short(t) { return String(t || '').replace(/\s+/g, ' ').trim().split(/,\s/)[0]; }
  function procText(l) {
    return l.code + (l.descript ? ' ' + short(l.descript) : '') + (l.surfaces ? ' ' + l.surfaces : '');
  }
  function toothNum(k) { var m = String(k).match(/\d+/); return m ? Number(m[0]) : 999; }

  /**
   * Ryan, 2026-12-16: the note goes tooth by tooth, like the draft. For each tooth: its number,
   * then the relevant existing work (with dates), the findings, the diagnosis and the treatment.
   * extra.existing: { "<tooth as shown>": ["Crown (Mar 3, 2024)", ...] }. Mouth-wide lines last.
   */
  function build(lines, extra) {
    extra = extra || {};
    var existing = extra.existing || {};
    var used = (lines || []).filter(function (l) { return l.code && !l.off && !l.seat; });
    function section(list, withExisting) {
      var keys = []; var by = {};
      list.forEach(function (l) {
        var k = l.range ? 'r:' + l.range : (l.tooth ? 't:' + l.tooth : 'mouth');
        if (!by[k]) { by[k] = { label: k === 'mouth' ? 'Mouth' : toothLabel({ tooth: l.tooth, range: l.range }), tooth: l.tooth, findings: [], dx: [], plan: [], why: [] }; keys.push(k); }
        var g = by[k];
        if (l.kind === 'finding') g.findings.push((l.descript ? short(l.descript) : l.code) + (l.surfaces ? ' ' + l.surfaces : ''));
        else {
          if (l.dx && g.dx.indexOf(l.dx) < 0) g.dx.push(l.dx);
          var bits = [];
          if (l.priority) bits.push('priority ' + l.priority);
          if (l.visit) bits.push('visit ' + l.visit);
          g.plan.push(procText(l) + (bits.length ? ' (' + bits.join(', ') + ')' : ''));
          if (l.reason && g.why.indexOf(l.reason) < 0) g.why.push(l.reason);
        }
      });
      keys.sort(function (a, b) {
        if (a === 'mouth') return 1; if (b === 'mouth') return -1;
        return toothNum(a.slice(2)) - toothNum(b.slice(2));
      });
      var out = [];
      keys.forEach(function (k) {
        var g = by[k];
        if (out.length) out.push('');
        out.push(g.label);
        var ex = withExisting && g.tooth ? existing[g.tooth] : null;
        if (ex && ex.length) out.push('- Existing: ' + ex.join('; '));
        if (g.findings.length) out.push('- Findings: ' + g.findings.join('; '));
        if (g.plan.length) {
          out.push('- Diagnosis: ' + (g.dx.length ? g.dx.join('; ') : 'not chosen yet'));
          out.push('- Treatment: ' + g.plan.join('; '));
          if (g.why.length) out.push('- Why: ' + g.why.join('; '));
        }
      });
      return out;
    }
    var out = section(used.filter(function (l) { return !(l.kind !== 'finding' && l.optionB); }), true);
    var optionB = used.filter(function (l) { return l.kind !== 'finding' && l.optionB; });
    if (optionB.length) {
      if (out.length) out.push('');
      out.push('Option B (offered, saved plan):');
      out.push.apply(out, section(optionB, false));
    }
    var summary = String(extra.summary || '').trim();
    if (summary) {
      if (out.length) out.push('');
      out.push('Discussed: ' + summary);
    }
    if (!out.length) return '';
    out.push('');
    out.push('Treatment plan drafted with Treatment Planner; reviewed by the provider.');
    return out.join('\n');
  }

  /** Existing work by tooth from Open Dental's procedures (completed, existing): "Crown (Mar 3, 2024)". */
  function existingByTooth(procs, toothShown) {
    var map = {};
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    (procs || []).forEach(function (p) {
      var t = String(p.ToothNum || '');
      if (!t) return;
      var k = toothShown ? toothShown(t) : t;
      var d = String(p.ProcDate || '').slice(0, 10);
      var m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      var date = m && d > '1900' ? ' (' + months[Number(m[2]) - 1] + ' ' + Number(m[3]) + ', ' + m[1] + ')' : '';
      var what = short(p.descript || p.Descript || p.procCode || p.ProcCode) + (p.Surf ? ' ' + p.Surf : '') + date;
      (map[k] = map[k] || []).push(what);
    });
    return map;
  }

  var api = { build: build, toothLabel: toothLabel, existingByTooth: existingByTooth };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TDCExamNote = api;
})(typeof window !== 'undefined' ? window : this);
