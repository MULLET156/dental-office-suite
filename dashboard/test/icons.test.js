'use strict';
// The shared icon set (CONTRACT §4).
const test = require('node:test');
const assert = require('node:assert/strict');

test('the shield icon (CONTRACT §4, #206): accepted from manifests and drawn by shell.js', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(src('lib/modules.js'), /const ICONS = \[[^\]]*'shield'[,\]]/);
  assert.match(src('scripts/check-module.js'), /const ICONS = \[[^\]]*'shield'[,\]]/);
  // #224 (Ryan): plain shield = insurance; shield-check = verified insurance.
  assert.match(src('public/shared/shell.js'), /\n    shield: '<path d="M12 3 5 6v5c0 4\.4 3 8\.3 7 9\.5 4-1\.2 7-5\.1 7-9\.5V6l-7-3Z"\/>',/);
  assert.match(src('public/shared/shell.js'), /\n    'shield-check': '<path d="M12 3 5 6v5c0 4\.4 3 8\.3 7 9\.5 4-1\.2 7-5\.1 7-9\.5V6l-7-3Z"\/><path d="m9 12 2 2 4-4"\/>',/);
  // CONTRACT §4 lists shield-check too (TDC-Office-Plan #237, approved by Ryan).
  assert.match(src('lib/modules.js'), /'shield', 'shield-check', 'clipboard', 'note', 'checklist', 'badge'\]/);
  assert.match(src('scripts/check-module.js'), /'shield', 'shield-check', 'clipboard', 'note', 'checklist', 'badge'\]/);
  // Every icon the contract lists is drawn.
  const shell = src('public/shared/shell.js');
  for (const name of ['calendar', 'search', 'mic', 'chart', 'flask', 'box', 'wrench', 'home', 'settings', 'shield', 'shield-check', 'checklist', 'clipboard', 'note']) assert.match(shell, new RegExp(`\\n    '?${name}'?: '`), name);
});

test('#46: Insurance\'s aubergine accent is in tdc.css', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  assert.match(css, /\[data-module="insurance"\][^{]*\{[^}]*#5B2A6E/i);
  assert.match(css, /\[data-module="insurance"\][^{]*\{[^}]*#A97BC0/i);
});

test('#47: the phone user button\'s accessible name starts with the visible initials', () => {
  const shell = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  assert.match(shell, /setAttribute\('aria-label', initials\(me\.name\) \+ ', menu for ' \+ me\.name\)/);
});

test('manifests may use clipboard, note and checklist (CONTRACT §4, #65)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const { cleanManifest, ICONS } = require('../lib/modules');
  for (const icon of ['clipboard', 'note', 'checklist']) {
    assert.ok(ICONS.includes(icon), icon);
    assert.equal(cleanManifest('planner', { id: 'planner', name: 'Treatment Planner', version: '1.0.0', contract: 1, icon }).icon, icon);
  }
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'check-module.js'), 'utf8'), /'clipboard', 'note', 'checklist', 'badge'\]/);
});

test('slim header (DESIGN.md §5, Ryan 2026-12-17): Lock and initials on the line, page buttons + More in the tab row under it', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  // The line keeps Lock and initials ▾; the page buttons and More ▾ sit in the tab row under it.
  assert.match(shell, /var right = el\('div', \{ 'class': 'tdc-hright' \}, \[row1\]\);/);
  assert.match(shell, /var tabsIn = el\('div', \{ 'class': 'tdc-pagetabs-in' \}, \[row2, pageMore\]\);/);
  assert.match(shell, /'tdc-rail-brand'/);
  assert.match(css, /\.tdc-header \.tdc-hcenter \{[^}]*justify-self: center/);
  // The account menu: name, Settings (owners/admins), My account, Dark/Light mode, Log out.
  const acct = shell.slice(shell.indexOf("var acctMenu = el('div'"), shell.indexOf("row1.appendChild(el('div', { 'class': 'tdc-pop tdc-acct' }"));
  for (const bit of ['me.name', "if (nav.settings)", "'My account'", "'data-tdc-theme-btn'", "'/logout', 'Log out'"]) assert.ok(acct.includes(bit), bit);
  assert.ok(acct.indexOf("if (nav.settings)") < acct.indexOf("'My account'") && acct.indexOf("'My account'") < acct.indexOf("'/logout'"));
  // Settings, the name, the theme button and Log out no longer sit in the header line itself.
  assert.ok(!/row1\.appendChild\(postForm\('\/logout'/.test(shell));
  assert.ok(!/row1\.appendChild\(setLink\)/.test(shell));
  // The current page's button never goes into More; it's measured again on resize.
  assert.match(shell, /!n\.matches\('\[aria-current="page"\]'\)/);
  assert.match(shell, /window\.addEventListener\('resize'/);
  // Nothing wraps from 641px up.
  const oneLine = css.slice(css.indexOf('One line in the suite'));
  assert.match(oneLine, /@media \(min-width: 641px\) \{\n[\s\S]*?\.tdc-hright \{ flex-direction: row; flex-wrap: nowrap;/);
});

test('HR Portal may use the badge icon (CONTRACT §4, #574) and shell.js draws badge and certificate (#557)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(src('lib/modules.js'), /'checklist', 'badge'\]/);
  assert.match(src('scripts/check-module.js'), /'checklist', 'badge'\]/);
  const shell = src('public/shared/shell.js');
  assert.match(shell, /\bbadge: '</);
  assert.match(shell, /\bcertificate: '</);
});
