'use strict';
// CONTRACT §4 patients and DESIGN §5 Patient menu, Go to patients, Date bar, tap sizes (Ryan, 2026-12-22).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
const mods = require('../lib/modules');

const base = { contract: 1, id: 'daysheet', name: 'Dental Daysheet' };
const clean = (patients) => (mods.cleanManifest ? mods.cleanManifest('daysheet', { ...base, patients }) : null);

test('manifest patients: plain module paths only, {patnum} needed for open', { skip: !mods.cleanManifest && 'cleanManifest not exported' }, () => {
  assert.deepEqual(clean({ open: '/patient?patient={patnum}', label: 'Open in Daysheet' }).patients, { open: '/m/daysheet/patient?patient={patnum}', label: 'Open in Daysheet', search: null });
  assert.equal(clean({ open: '/patient' }).patients, null, 'no {patnum}');
  assert.equal(clean({ open: '//evil.example/{patnum}' }).patients, null);
  assert.equal(clean({ open: 'https://x/{patnum}' }).patients, null);
  assert.equal(clean({ search: '/patient-search?q=x' }).patients, null, 'search has no query of its own');
  assert.equal(clean({ open: '/p/{patnum}', search: '/patient-search' }).patients.search, '/m/daysheet/patient-search');
  assert.equal(clean({ open: '/p/{patnum}' }).patients.label, 'Open in Dental Daysheet', 'a label by default');
  assert.equal(clean(undefined).patients, null);
});

test('shell: the patient menu uses only the patient number and skips the current module', () => {
  assert.match(shell, /\[data-tdc-patient\]:not\(\[data-tdc-pm\]\)/);
  assert.match(shell, /\/\^\\d\{1,9\}\$\/\.test\(n\)/, 'only digits');
  assert.match(shell, /l\.id !== parts\.moduleId/);
  assert.match(shell, /'\/#\/pats\/details\/' \+ patNum/, 'Open in Flex by number');
  assert.match(shell, /'aria-label': 'More for this patient'/);
});

test('shell: Go to asks the first patient search and never stores the answer', () => {
  assert.match(shell, /getJson\(patSearch \+ '\?q=' \+ encodeURIComponent\(q\)\)/);
  assert.ok(!/ss\('pat/.test(shell) && !/localStorage[^\n]*pat/.test(shell), 'not kept in storage');
  assert.match(shell, /Find a patient/, 'phones: Switch to… has Find a patient');
});

test('shell: Go to leaves its dialog up while the picked page loads (the Back entry cancelled it)', () => {
  const open = shell.slice(shell.indexOf('    function open(i) {'), shell.indexOf('    function show() {'));
  assert.ok(open.includes('location.href = href;'));
  assert.ok(!/close\(false\);\s*\n\s*if \(e\.href\)/.test(open));
});

test('date bar: a picked date opens at once; Go only without JavaScript', () => {
  assert.match(shell, /\.tdc-datebar input\[type=date\]/);
  assert.match(css, /\.tdc-js \.tdc-datebar-go \{ display: none; \}/);
});

test('tap sizes on touch screens', () => {
  assert.match(css, /@media \(pointer: coarse\) \{\s*input:not\(\[type="checkbox"\]\)/);
  assert.match(css, /a\.tdc-tap \{ display: inline-flex; align-items: center; min-height: var\(--tdc-touch\); \}/);
  assert.match(css, /\.tdc-seg a\[aria-current="page"\]/);
});
