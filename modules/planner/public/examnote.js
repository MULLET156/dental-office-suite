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

  function procText(l) {
    return l.code + (l.descript ? ' ' + l.descript : '');
  }

  function build(lines, extra) {
    extra = extra || {};
    var out = [];
    var used = (lines || []).filter(function (l) { return l.code && !l.off && !l.seat; });
    var findings = used.filter(function (l) { return l.kind === 'finding'; });
    var planned = used.filter(function (l) { return l.kind !== 'finding' && !l.optionB; });
    var optionB = used.filter(function (l) { return l.kind !== 'finding' && l.optionB; });

    if (findings.length) {
      out.push('Findings:');
      findings.forEach(function (l) {
        out.push('- ' + (toothLabel(l) || 'Mouth') + ': ' + (l.descript || l.code));
      });
    }

    // Diagnosis and planned treatment, grouped by tooth and diagnosis, in the order said.
    function group(list) {
      var groups = [];
      var byKey = {};
      list.forEach(function (l) {
        var key = (l.range || l.tooth || '') + '|' + (l.dx || '');
        if (!byKey[key]) { byKey[key] = { where: toothLabel({ tooth: l.tooth, range: l.range }), dx: l.dx || '', reasons: [], items: [] }; groups.push(byKey[key]); }
        var g = byKey[key];
        if (l.reason && g.reasons.indexOf(l.reason) < 0) g.reasons.push(l.reason);
        var bits = [];
        if (l.priority) bits.push('priority ' + l.priority);
        if (l.visit) bits.push('visit ' + l.visit);
        g.items.push(procText(l) + (l.surfaces ? ' ' + l.surfaces : '') + (bits.length ? ' (' + bits.join(', ') + ')' : ''));
      });
      return groups.map(function (g) {
        var head = (g.where || 'Mouth') + ': ' + (g.dx || 'diagnosis not chosen yet') + (g.reasons.length ? ' (' + g.reasons.join('; ') + ')' : '');
        return '- ' + head + '\n  Plan: ' + g.items.join('; ');
      });
    }

    if (planned.length) {
      if (out.length) out.push('');
      out.push('Diagnosis and treatment planned:');
      out.push.apply(out, group(planned));
    }
    if (optionB.length) {
      out.push('');
      out.push('Option B (offered, saved plan):');
      out.push.apply(out, group(optionB));
    }
    var summary = String(extra.summary || '').trim();
    if (summary) {
      out.push('');
      out.push('Discussed: ' + summary);
    }
    if (!out.length) return '';
    out.push('');
    out.push('Treatment plan drafted with Treatment Planner; reviewed by the provider.');
    return out.join('\n');
  }

  var api = { build: build, toothLabel: toothLabel };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TDCExamNote = api;
})(typeof window !== 'undefined' ? window : this);
