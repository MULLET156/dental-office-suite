'use strict';
// CONTRACT §4 patients and DESIGN §5 Patient menu (Ryan, 2026-12-22).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('manifest offers New lab case; case rows carry the patient number', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'app.js'), 'utf8');
  assert.match(src, /patients: \{ open: '\/new\?pat=\{patnum\}', label: 'New lab case' \}/);
  assert.match(src, /data-tdc-patient="\$\{Number\(c\.patNum\)\}"/);
});
