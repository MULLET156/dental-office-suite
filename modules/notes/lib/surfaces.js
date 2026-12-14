'use strict';
// Change a planned composite's surfaces from Smart Notes (Ryan, 2026-12-14: "add, subtract surfaces
// on plan"). The code follows the number of surfaces; the gateway's plan_change writes both.

const ANTERIOR = new Set([6, 7, 8, 9, 10, 11, 22, 23, 24, 25, 26, 27]);
const PRIMARY_ANTERIOR = new Set(['C', 'D', 'E', 'F', 'G', 'H', 'M', 'N', 'O', 'P', 'Q', 'R']);
const COMPOSITE = /^D23(3[0125]|9[1-4])$/;

const isAnterior = (tooth) => {
  const t = String(tooth || '').trim().toUpperCase();
  return /^[A-T]$/.test(t) ? PRIMARY_ANTERIOR.has(t) : ANTERIOR.has(Number(t));
};
/** The surface letters for this tooth, in the usual order. */
const lettersFor = (tooth) => (isAnterior(tooth) ? ['M', 'I', 'D', 'F', 'L'] : ['M', 'O', 'D', 'B', 'L']);

/** Clean "dom" → "MOD" for this tooth; null when a letter doesn't belong. */
function cleanSurfaces(tooth, s) {
  const order = lettersFor(tooth);
  const set = new Set(String(s || '').toUpperCase().replace(/[^A-Z]/g, '').split('').filter(Boolean));
  if (!set.size || set.size > 5 || [...set].some((x) => !order.includes(x))) return null;
  return order.filter((x) => set.has(x)).join('');
}

/** The resin composite code for this tooth and surfaces (ADA: anterior D2330–D2335, posterior D2391–D2394). */
function compositeCode(tooth, surfaces) {
  const n = surfaces.length;
  if (isAnterior(tooth)) return surfaces.includes('I') || n >= 4 ? 'D2335' : ['D2330', 'D2331', 'D2332'][n - 1];
  return ['D2391', 'D2392', 'D2393', 'D2394'][Math.min(n, 4) - 1];
}

module.exports = { COMPOSITE, isAnterior, lettersFor, cleanSurfaces, compositeCode };
