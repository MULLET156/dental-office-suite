'use strict';
// Four tiles instead of seven (Ryan, 2026-12-22): At a glance, Production, Patients, Money.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Numbers shows four tiles, with a switch for the pages inside Production and Money', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'pages.js'), 'utf8');
  const groups = src.slice(src.indexOf('const GROUPS = ['), src.indexOf('];', src.indexOf('const GROUPS = [')));
  assert.equal((groups.match(/label: '/g) || []).length, 4);
  for (const l of ['At a glance', 'Production', 'Patients', 'Money']) assert.ok(groups.includes(`label: '${l}'`), l);
  assert.ok(groups.includes("pages: ['/production', '/per-day', '/hygiene']"));
  assert.ok(groups.includes("pages: ['/collections', '/ar']"));
  assert.match(src, /class="tdc-seg pn-sub"/);
});
