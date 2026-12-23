'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { FORMS, GROUPS, fieldsOf, OFFICIAL } = require('../lib/forms');

test('every form is well made', () => {
  const ids = new Set();
  for (const x of FORMS) {
    assert.ok(!ids.has(x.id), x.id); ids.add(x.id);
    assert.ok(GROUPS.includes(x.group) && x.title && x.about, x.id);
    assert.ok(['manager', 'staff', 'both'].includes(x.start), x.id);
    assert.ok(x.signers.length && x.signers.every((s) => ['person', 'manager'].includes(s)), x.id);
    const keys = fieldsOf(x).map((f) => `${f.by}.${f.key}`); assert.equal(new Set(keys).size, keys.length, `${x.id} repeats a field`);
    if (x.start !== 'manager') assert.equal(fieldsOf(x, 'm').length, 0, `${x.id}: staff can't fill in a manager's part`);
    if (x.packet) assert.ok(!fieldsOf(x, 'm').some((f) => f.req) && x.signers[0] === 'person', `${x.id} can't go out in a packet`);
    if (fieldsOf(x, 'e').length) assert.ok(x.signers.includes('person'), x.id);
    if (fieldsOf(x, 'd').length) assert.equal(x.signers.at(-1), 'manager', x.id);
    const flat = fieldsOf(x).filter((f) => f.t === 'f').map((f) => f.key);
    for (const b of x.body) for (const t of [b.text, ...(b.items || [])].filter(Boolean)) for (const [, k] of t.matchAll(/\{([\w-]+)\}/g)) assert.ok(['practice', 'name', 'today', ...flat].includes(k), `${x.id}: {${k}}`);
  }
});
test('no form asks for what must stay out', () => {
  for (const x of FORMS) for (const f of fieldsOf(x)) assert.doesNotMatch(f.label, /social security|date of birth|\bage\b|graduat|routing|criminal|salary history|marital/i, `${x.id}: ${f.label}`);
});
test('official forms are https links', () => { for (const o of OFFICIAL) assert.match(o.url, /^https:\/\//); });
