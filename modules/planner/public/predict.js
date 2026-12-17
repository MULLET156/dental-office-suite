/*
 * Treatment Planner predicts what it can and makes the rest one tap (Ryan, 2026-12-16).
 * Shared by the server (lib/drafting.js) and the page (planner.js), so a tap gives the same
 * answer the server will. Universal tooth numbers (1-32, A-T). No patient data here.
 */
(function (root) {
  'use strict';

  var PRIMARY = 'ABCDEFGHIJKLMNOPQRST';
  // Anterior: canine to canine. Primary C-H and M-R.
  function isAnterior(t) {
    t = String(t || '').toUpperCase();
    if (/^\d+$/.test(t)) { var n = Number(t); return (n >= 6 && n <= 11) || (n >= 22 && n <= 27); }
    return /^[C-H]$|^[M-R]$/.test(t);
  }
  /** Upper (U) or lower (L) arch of a tooth. */
  function archOf(t) {
    t = String(t || '').toUpperCase();
    if (/^\d+$/.test(t)) return Number(t) <= 16 ? 'U' : 'L';
    var i = PRIMARY.indexOf(t);
    return i < 0 ? '' : i < 10 ? 'U' : 'L';
  }
  /** Quadrant: UR, UL, LL, LR (Universal runs UR → UL → LL → LR). */
  function quadOf(t) {
    t = String(t || '').toUpperCase();
    var n = /^\d+$/.test(t) ? Number(t) : PRIMARY.indexOf(t) >= 0 ? (PRIMARY.indexOf(t) * 1.6) + 1 : 0;
    if (!n) return '';
    return n <= 8 ? 'UR' : n <= 16 ? 'UL' : n <= 24 ? 'LL' : 'LR';
  }
  /** Sextant 1-6 (1 = upper right posterior … 6 = lower right posterior). */
  function sextantOf(t) {
    var n = /^\d+$/.test(String(t)) ? Number(t) : 0;
    if (!n) return '';
    return n <= 5 ? '1' : n <= 11 ? '2' : n <= 16 ? '3' : n <= 21 ? '4' : n <= 27 ? '5' : '6';
  }

  /** The surfaces a tooth can have, in the order the bubbles show. */
  function surfacesFor(t) {
    return isAnterior(t) ? ['M', 'I', 'D', 'F', 'L', 'V'] : ['M', 'O', 'D', 'B', 'L', 'V'];
  }
  /** Surfaces that count for the code (V, class 5, isn't counted, as in Open Dental). */
  function countSurfaces(s) {
    var seen = {};
    String(s || '').toUpperCase().replace(/[^MODBLIF]/g, '').split('').forEach(function (c) {
      seen[{ F: 'B', I: 'O' }[c] || c] = 1;
    });
    return Object.keys(seen).length;
  }

  // Composite fillings: the code follows the number of surfaces and front/back (like Open
  // Dental's auto codes). [1 surface, 2, 3, 4 or more].
  var FAMILIES = [
    { posterior: ['D2391', 'D2392', 'D2393', 'D2394'], anterior: ['D2330', 'D2331', 'D2332', 'D2335'] },
    { posterior: ['D2140', 'D2150', 'D2160', 'D2161'], anterior: ['D2140', 'D2150', 'D2160', 'D2161'] },
  ];
  /** The code that fits the surfaces and tooth, or the same code. */
  function autoCode(code, surfaces, tooth) {
    code = String(code || '').toUpperCase();
    var n = countSurfaces(surfaces);
    if (!n || !tooth) return code;
    for (var i = 0; i < FAMILIES.length; i++) {
      var f = FAMILIES[i];
      if (f.posterior.indexOf(code) < 0 && f.anterior.indexOf(code) < 0) continue;
      var list = isAnterior(tooth) ? f.anterior : f.posterior;
      return list[Math.min(n, 4) - 1];
    }
    return code;
  }

  // Likely diagnoses, best first: from what was found on the tooth, then from the kind of code.
  // Words are matched against the office's own diagnosis names (Open Dental's Diagnosis list).
  var FROM_FINDING = [
    [/recurr|secondary/i, ['recurr', 'caries']],
    [/caries|decay/i, ['caries', 'recurr']],
    [/fract|crack|broken|chip/i, ['crack', 'fract']],
    [/abscess|periapical|lesion/i, ['abscess', 'necro', 'irrevers']],
    [/necro|non.?vital/i, ['necro', 'abscess']],
    [/pulp/i, ['irrevers', 'necro']],
    [/wear|attrition|erosion|abfraction/i, ['wear', 'attrition', 'abfraction', 'erosion']],
    [/missing/i, ['missing', 'edentul']],
  ];
  var FROM_CODE = [
    [/^D2[34]\d\d$|^D21\d\d$/, ['caries', 'recurr', 'fract', 'abfraction']],
    [/^D2[5-7]\d\d$|^D29[5-9]\d$/, ['crack', 'fract', 'recurr', 'caries', 'large']],
    [/^D3\d\d\d$/, ['irrevers', 'necro', 'abscess']],
    [/^D7[12]\d\d$/, ['non.?restor', 'abscess', 'perio', 'fract']],
    [/^D4\d\d\d$/, ['periodont', 'gingiv']],
    [/^D6\d\d\d$|^D5\d\d\d$/, ['missing', 'edentul']],
    [/^D29[6-9]\d$/, ['esthetic', 'cosmetic', 'discolor']],
  ];
  function rank(list, words) {
    var out = [];
    words.forEach(function (w) {
      var re = new RegExp(w, 'i');
      list.forEach(function (d) { if (re.test(d.name) && out.indexOf(d) < 0) out.push(d); });
    });
    return out;
  }
  /**
   * Up to `max` office diagnoses for a line, best first. `findings` are the findings' names on the
   * same tooth. `sure` is true when a finding points at it (then it may be filled in for you).
   */
  function suggestDx(code, findings, diagnoses, max) {
    max = max || 3;
    var list = diagnoses || [];
    var fromF = [];
    (findings || []).forEach(function (f) {
      FROM_FINDING.forEach(function (m) { if (m[0].test(f)) fromF = fromF.concat(rank(list, m[1]).filter(function (d) { return fromF.indexOf(d) < 0; })); });
    });
    var fromC = [];
    FROM_CODE.forEach(function (m) { if (m[0].test(String(code || '').toUpperCase())) fromC = fromC.concat(rank(list, m[1]).filter(function (d) { return fromC.indexOf(d) < 0; })); });
    // Both agree first, then the finding's, then the code's.
    var both = fromF.filter(function (d) { return fromC.indexOf(d) >= 0; });
    var all = [];
    both.concat(fromF, fromC).forEach(function (d) { if (all.indexOf(d) < 0) all.push(d); });
    return { list: all.slice(0, max), sure: fromF.length > 0 && (both.length > 0 || fromC.length === 0) ? (both[0] || fromF[0]) : null };
  }

  var api = { isAnterior: isAnterior, archOf: archOf, quadOf: quadOf, sextantOf: sextantOf, surfacesFor: surfacesFor, countSurfaces: countSurfaces, autoCode: autoCode, suggestDx: suggestDx };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TDCPredict = api;
})(typeof window !== 'undefined' ? window : this);
