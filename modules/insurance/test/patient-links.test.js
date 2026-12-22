'use strict';
// CONTRACT §4 patients and DESIGN §5 Patient menu (Ryan, 2026-12-22).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'lib', f), 'utf8');

test('manifest offers the patient page and the patient search', () => {
  assert.match(read('app.js'), /patients: \{ open: '\/patient\/\{patnum\}', label: 'Check insurance', search: '\/patient-search' \}/);
  assert.match(read('app.js'), /if \(p === '\/patient-search' && M === 'GET'\)/);
});

test('patient rows carry the patient number for the shared menu', () => {
  assert.ok((read('pages.js').match(/data-tdc-patient=/g) || []).length >= 2);
  assert.match(read('claims-pages.js'), /data-tdc-patient=/);
});
