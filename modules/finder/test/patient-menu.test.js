'use strict';
// DESIGN §5 Patient menu (Ryan, 2026-12-22): rows carry the patient number; the ⋯ goes after Phone and Flex.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('result rows and call-list rows are marked for the shared patient menu', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'render.js'), 'utf8');
  assert.equal((src.match(/data-tdc-patient="\$\{esc\(/g) || []).length, 2);
  assert.equal((src.match(/data-tdc-pm-here/g) || []).length, 2);
});
