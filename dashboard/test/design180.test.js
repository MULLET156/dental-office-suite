'use strict';
// DESIGN.md §5 after issue #180: status tile markup, and the app name at desktop widths.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('status tiles: aria-pressed (or tabs) styles the selected tile and sets the page colour', () => {
  const css = read('public/shared/tdc.css');
  assert.match(css, /\.tdc-stat\[aria-pressed="true"\], \.tdc-stat\[aria-selected="true"\], \.tdc-stat\[aria-current="page"\] \{ background: var\(--s\)/);
  // Status tiles only: the Go to list (#289) is a real listbox, where aria-selected is right.
  for (const m of css.matchAll(/[^{}]*aria-selected[^{}]*\{/g)) if (/tdc-stat/.test(m[0])) assert.match(m[0], /aria-pressed/, 'every aria-selected rule also covers aria-pressed: ' + m[0].trim());
  const shell = read('public/shared/shell.js');
  assert.match(shell, /\.tdc-stats:not\(\.tdc-tabbar-only\) \.tdc-stat\[aria-pressed="true"\]/); // the app bar never sets the page colour
  assert.match(shell, /attributeFilter: \['aria-pressed', 'aria-selected', 'aria-current'\]/);
  assert.match(shell, /getAttribute\('role'\) === 'tablist'\) \{ more\.setAttribute\('role', 'tab'\)/);
  // The sample module other agents copy uses aria-pressed, never aria-selected on a button.
  const kit = read('examples/hello-module/kit.js');
  assert.ok(!/<button[^>]*aria-selected/.test(kit));
  assert.match(kit, /class="tdc-stat" data-status="accent" aria-pressed="true"/);
  assert.match(read('examples/hello-module/public/hello.js'), /setAttribute\('aria-pressed'/);
});

test('app name never cut off at 1100px+: full-width column, buttons wrap, short labels at 1100–1279px', () => {
  const css = read('public/shared/tdc.css');
  const wide = css.slice(css.indexOf('@media (min-width: 1100px) {'));
  assert.match(wide, /\.tdc-header-in \{ grid-template-columns: 240px max-content minmax\(0, 1fr\); \}/);
  assert.match(wide, /\.tdc-appname \{ flex: none; \}/); // #322: the name takes its full width; buttons wrap
  assert.match(css, /@media \(min-width: 1100px\) and \(max-width: 1279px\) \{\s*\.tdc-hbtn\[data-short\] \{ font-size: 0; \}\s*\.tdc-hbtn\[data-short\]::after \{ content: attr\(data-short\)/);
  assert.match(css, /\.tdc-hrow1, \.tdc-hrow2, \.tdc-actions \{ display: flex; flex-wrap: wrap;/);
});

test('#322: the app name has no "…" or hidden overflow in any rule (DESIGN.md §5 Header)', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  for (const m of css.matchAll(/[^{}]*\.tdc-appname-title[^{}]*\{([^}]*)\}/g)) {
    assert.ok(!/text-overflow:\s*ellipsis/.test(m[1]) && !/overflow(-x)?:\s*hidden/.test(m[1]), 'cut-off rule: ' + m[0].trim().slice(0, 120));
  }
});

test('phones: one bottom bar on every page, tiles and page buttons stay on the page (Ryan, 2026-12-20)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  assert.ok(!/document\.querySelector\('\.tdc-stats'\);\s*if \(!bar\)/.test(shell), 'status tiles no longer become the bottom bar');
  assert.ok(!/isPhone\(\) \? parts\.sheetActions/.test(shell), 'page buttons are not hidden in More on phones');
  assert.match(css, /\.tdc-stats\.tdc-tabbar-only \{\s*display: flex; position: fixed/);
  assert.match(css, /\.tdc-stats:not\(\.tdc-tabbar-only\) \{\s*flex-wrap: nowrap; overflow-x: auto/);
  assert.ok(css.lastIndexOf('.tdc-pagetabs { display: block') > css.indexOf('.tdc-pagetabs { display: none; }'), 'the phone page-button row comes after the rule that hides it');
});
