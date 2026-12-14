'use strict';
// The shared look (DESIGN.md): fonts are local, every class from §8 exists,
// every app accent is set, and dark mode works both ways.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');

const shared = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc-shared.css'), 'utf8');
const sharedJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc-shared.js'), 'utf8');

test('tdc.css imports the suite file tdc-shared.css first (DESIGN.md §9)', () => {
  const firstRule = css.replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().split('\n')[0];
  assert.equal(firstRule, '@import url("tdc-shared.css");');
  assert.match(shared, /^\/\* TDC shared stylesheet — TDC-Office-Plan\/brand\/tdc-shared\.css/);
  assert.match(sharedJs, /^\/\* TDC shared script — TDC-Office-Plan\/brand\/tdc-shared\.js/);
  // The colour names tdc-shared.css uses are mapped to the --tdc-* tokens.
  for (const v of ['--surface', '--line', '--sunk', '--muted', '--ink', '--bg', '--accent', '--accent-soft', '--pg']) assert.ok(css.includes(`${v}: var(--tdc-`), v);
});

test('fonts come from /shared/fonts only, never from outside', () => {
  const strip = (t) => t.replace(/data:image\/svg\+xml[^)]*/g, '').replace(/xmlns='[^']*'/g, '');
  assert.ok(!/https?:\/\//.test(strip(css)), 'no outside URLs in tdc.css');
  assert.ok(!/https?:\/\//.test(strip(shared)), 'no outside URLs in tdc-shared.css');
  for (const f of ['figtree', 'archivo', 'jetbrains-mono']) {
    assert.ok(shared.includes(`url(fonts/${f}.woff2)`), f); // relative to /shared/ → /shared/fonts/
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'shared', 'fonts', `${f}.woff2`)));
  }
  assert.match(css, /font-stretch: 80%/);
});

test('every class from DESIGN.md §8 is styled', () => {
  for (const c of ['.tdc-stats', '.tdc-stat', '.tdc-pagehead', '.tdc-find', '.tdc-seg', '.tdc-list', '.tdc-group', '.tdc-row', '.tdc-chip', '.tdc-chip-911', '.tdc-meter', '.tdc-hbtn']) {
    assert.ok(css.includes(c + ' ') || css.includes(c + '{') || css.includes(c + ','), c);
  }
  for (const k of ['list', 'new', 'log', 'setup', 'money', 'warn', 'tool']) {
    if (k !== 'list') assert.ok(css.includes(`.tdc-hbtn[data-kind="${k}"]`), k);
  }
  // v0.1 names still work
  for (const c of ['.tdc-card', '.tdc-btn-primary', '.tdc-badge-ok', '.tdc-table', '.tdc-form', '--tdc-primary', '--tdc-text', '--tdc-border']) assert.ok(css.includes(c), c);
});

test('every app accent from DESIGN.md is set, light and dark', () => {
  const light = { dashboard: '#23333D', tasks: '#0E6B73', lab: '#4E5833', supply: '#1C3466', daysheet: '#2B5FAE', finder: '#6A3FC4', voice: '#A02A72', numbers: '#7A4E1C' };
  for (const [id, hex] of Object.entries(light)) {
    assert.ok(css.includes(`[data-module="${id}"] { --tdc-accent: ${hex};`), id);
    assert.ok(css.includes(`:root[data-theme="dark"] [data-module="${id}"]`), `${id} dark`);
  }
  assert.match(css, /--tdc-bg: #F4F4EF;/);
  assert.match(css, /--tdc-ink: #1F2D33;/);
  assert.match(css, /@media \(prefers-color-scheme: dark\)/);
  assert.match(css, /:root:not\(\[data-theme="light"\]\)/);
});

test('content width is 1600px for header and page; forms and reading pages 1140px (DESIGN §5, #239)', () => {
  assert.match(css, /--tdc-width: 1600px/);
  assert.match(css, /--tdc-width-narrow: 1140px/);
  assert.match(css, /\.tdc-main\.tdc-narrow \{ max-width: var\(--tdc-width-narrow\); margin: 0 auto; \}/);
  assert.match(css, /\.tdc-main, \.tdc-header-in, \.tdc-header-phone \{ width: 100%; max-width: var\(--tdc-width\)/);
});

test('shell.js uses the brand logos and never inserts scripts', () => {
  // DESIGN.md §5 (#289): the logo sits on a white tile in the tinted header, so the shell uses
  // the light logos in both themes; the dark ones stay for pages without the header.
  for (const f of ['logo-horizontal.png', 'logo-mark.png']) assert.ok(shell.includes(`/shared/${f}`), f);
  for (const f of ['logo-horizontal.png', 'logo-horizontal-dark.png', 'logo-mark.png', 'logo-mark-dark.png']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'shared', f)), f);
  }
  // The only script the shell adds is the suite's own shared file (DESIGN.md §9).
  const scripts = shell.match(/\.src = '[^']*'/g) || [];
  assert.deepEqual(scripts, [".src = '/shared/tdc-shared.js'"]);
  assert.ok(!/\beval\(|new Function\(|innerHTML\s*=\s*[^'"]*\+/.test(shell));
});

test('tdc.css is up to date with scripts/build-css.js', () => {
  const { execFileSync } = require('node:child_process');
  const lf = (t) => t.replace(/\r\n/g, '\n'); // Windows checkouts may use CRLF
  const before = lf(css);
  execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build-css.js')]);
  const after = lf(fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8'));
  assert.equal(after, before, 'run "node scripts/build-css.js" and commit tdc.css');
});

test('header line and page banner follow the page colour (DESIGN.md 2026-11-16)', () => {
  const css2 = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'tdc.css'), 'utf8');
  assert.match(css2, /\.tdc-header \{[^}]*border-bottom: 4px solid var\(--tdc-page\)/);
  assert.match(css2, /\.tdc-pagehead \{[^}]*background: var\(--tdc-page-soft\)[^}]*border-left: 6px solid var\(--tdc-page\)/);
  for (const s of ['alert', 'warn', 'ok', 'new', 'info']) assert.ok(css2.includes(`body[data-page-status="${s}"]`), s);
  for (const k of ['list', 'log', 'setup', 'money', 'warn', 'tool']) assert.ok(css2.includes(`body[data-page-kind="${k}"]`), k);
  assert.match(css2, /\.tdc-find select \{[^}]*background: var\(--tdc-sunk\)/);
  assert.ok(shell.includes('function pageColour()'));
});

test('Settings pages are narrow (1140px), Home is wide (DESIGN §5, #239)', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const ctx = await startAll({ hello: false });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  for (const p of ['/settings', '/settings/staff', '/settings/modules']) assert.match((await ctx.req('GET', p, { cookie })).text, /<main class="tdc-main tdc-narrow">/, p);
  assert.doesNotMatch((await ctx.req('GET', '/', { cookie })).text, /tdc-main tdc-narrow/);
});

test('Page width (DESIGN §5, #239): Standard or Full width in Settings → Office, sent in /api/nav, history says which', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const ctx = await startAll({ hello: false });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  assert.equal(JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text).width, 'standard');
  let page = (await ctx.req('GET', '/settings/office', { cookie })).text;
  assert.match(page, /name="pageWidth" value="standard" checked/);
  await ctx.post('/settings/office', { tz: 'America/Los_Angeles', days: ['1', '2'], closed: '', pageWidth: 'full' }, { cookie });
  assert.equal(JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text).width, 'full');
  page = (await ctx.req('GET', '/settings/office', { cookie })).text;
  assert.match(page, /name="pageWidth" value="full" checked/);
  assert.match((await ctx.req('GET', '/settings/history', { cookie })).text, /Page width: Full width/);
  // Something else odd is ignored.
  await ctx.post('/settings/office', { tz: 'America/Los_Angeles', days: ['1'], closed: '', pageWidth: 'giant' }, { cookie });
  assert.equal(JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text).width, 'full');
  assert.match(css, /html\[data-tdc-width="full"\] \{ --tdc-width: none; \}/);
  const shell = fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'shell.js'), 'utf8');
  assert.match(shell, /applyWidth\(nav\.width\)/);
});
