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
  // Ryan, 2026-12-14: the suite's own mark top left (never replaced by an upload), the practice's logo in the middle.
  for (const f of ['suite-mark.png', 'logo-horizontal.png']) assert.ok(shell.includes(`/shared/${f}`), f);
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'suite-mark.png')).equals(fs.readFileSync(path.join(__dirname, '..', 'public', 'shared', 'logo-mark.png'))), 'suite-mark.png is the suite mark');
  assert.ok(!require('../lib/branding').SERVES || !Object.keys(require('../lib/branding').SERVES).includes('suite-mark.png'), 'an uploaded logo never replaces it');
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

test('Settings pages use the same width as the rest (Ryan, 2026-12-14), text boxes capped', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const ctx = await startAll({ hello: false });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  for (const p of ['/settings', '/settings/staff', '/settings/modules', '/']) assert.doesNotMatch((await ctx.req('GET', p, { cookie })).text, /tdc-main tdc-narrow/, p);
  assert.match(css, /\.tdc-form select, \.tdc-form textarea \{ max-width: 720px; \}/);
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

test('Header (Ryan, 2026-12-14): suite mark top left, module name, practice logo or name in the same place in every module', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const ctx = await startAll({ hello: false });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const nav = async () => JSON.parse((await ctx.req('GET', '/api/nav', { cookie })).text);
  assert.equal((await nav()).practiceLogo, false);
  fs.mkdirSync(path.join(ctx.dataDir, 'branding'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'public', 'shared', 'logo-horizontal.png'), path.join(ctx.dataDir, 'branding', 'wide.png'));
  assert.equal((await nav()).practiceLogo, true);
  // The suite mark is never swapped for an upload; the practice's logo goes in the middle.
  assert.equal((await ctx.req('GET', '/shared/suite-mark.png')).status, 200);
  assert.match(shell, /'tdc-hcenter'/);
  assert.match(shell, /nav\.practiceLogo/);
  // Same place in every module (Ryan, 2026-12-14): a fixed 300px name column, then the logo, then the buttons.
  assert.match(css, /\.tdc-header-in \{ grid-template-columns: auto 300px auto minmax\(0, 1fr\); \}/);
  assert.match(css, /\.tdc-hright \{ grid-column: 4; \}/);
});

test('Settings → Modules and updates follow the module bar; the Apps tiles stay on one line', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const ctx = await startAll({ hello: true });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  const page = (await ctx.req('GET', '/settings/modules', { cookie })).text;
  assert.match(page, /tdc-prow-name"><strong>Hello/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'lib', 'pages.js'), 'utf8'), /const navIdx = \(id\) =>/, 'rows sorted by the module bar order');
  assert.match((await ctx.req('GET', '/settings', { cookie })).text, /tdc-settiles tdc-settiles-apps" style="--n:\d+"/);
  assert.match(css, /\.tdc-settiles-apps \{ grid-template-columns: repeat\(var\(--n, 4\), minmax\(0, 1fr\)\); \}/);
});

test('Module settings pages (DESIGN.md, Ryan 2026-12-14): rows, switches and toggles are in the shared CSS', () => {
  for (const c of ['.tdc-setrow ', '.tdc-setrow-text', '.tdc-setrow-name', '.tdc-setrow-help', '.tdc-setrow-ctl', '.tdc-setrow-wide', '.tdc-setsave', '.tdc-toggle', '.tdc-togglegrid', '.tdc-switch ']) {
    assert.ok(css.includes(c), c);
  }
});

test('Shared settings (CONTRACT §8, Ryan 2026-12-15): set once, written into every module, module tabs in People', async (t) => {
  const { startAll, setupOwner } = require('./helpers');
  const http = require('node:http');
  // A pretend speech service (CONTRACT §1): /health, /model, /test.
  let choice = 'off';
  const speech = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/model') { choice = JSON.parse(body).choice; res.statusCode = 202; return res.end(JSON.stringify({ ok: true, choice, status: 'starting' })); }
      if (req.url === '/test') return res.end(JSON.stringify({ text: 'hello', seconds: 3.21 }));
      res.end(JSON.stringify({ ok: true, choice, status: choice === 'off' ? 'off' : 'ready', model: 'ggml-base.en-q5_1.bin', threads: 8 }));
    });
  });
  await new Promise((r) => speech.listen(0, '127.0.0.1', r));
  t.after(() => speech.close());
  const ctx = await startAll({ hello: true, shared: true, appOptions: { speechUrl: `http://127.0.0.1:${speech.address().port}` } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/modules/add', { id: 'planner' }, { cookie });
  const env = () => fs.readFileSync(path.join(ctx.modulesDir, 'planner', 'module.env'), 'utf8');

  await ctx.post('/settings/office', { practiceName: 'Test Dental', tz: 'America/Los_Angeles', days: ['1', '2'], closed: '', teeth: 'fdi' }, { cookie });
  assert.match(env(), /^TDC_PRACTICE=Test Dental$/m);
  // Tooth numbers follow Open Dental (#436): no switch; Universal until the gateway's office.json says otherwise.
  assert.match(env(), /^TDC_TEETH=universal$/m, 'a posted teeth= is ignored');
  let office = (await ctx.req('GET', '/settings/office', { cookie })).text;
  assert.doesNotMatch(office, /name="teeth"/);
  assert.match(office, /Tooth numbers: Universal/);
  fs.mkdirSync(path.join(ctx.modulesDir, 'gateway'), { recursive: true });
  fs.writeFileSync(path.join(ctx.modulesDir, 'gateway', 'office.json'), JSON.stringify({ updatedAt: '2026-12-19T12:00:00Z', teeth: 'fdi' }));
  await ctx.post('/settings/office', { practiceName: 'Test Dental', tz: 'America/Los_Angeles', days: ['1', '2'], closed: '' }, { cookie });
  assert.match(env(), /^TDC_TEETH=fdi$/m);
  office = (await ctx.req('GET', '/settings/office', { cookie })).text;
  assert.match(office, /Tooth numbers: FDI<\/span><span class="tdc-setrow-help">From Open Dental/);
  fs.writeFileSync(path.join(ctx.modulesDir, 'gateway', 'office.json'), JSON.stringify({ teeth: 'palmer' }));
  await ctx.post('/settings/office', { practiceName: 'Test Dental', tz: 'America/Los_Angeles', days: ['1', '2'], closed: '' }, { cookie });
  assert.match(env(), /^TDC_TEETH=universal$/m, 'Palmer → Universal');

  await ctx.post('/settings/connections/ai-model', { model: 'claude-opus-5-5' }, { cookie });
  assert.match(env(), /^TDC_AI_MODEL=claude-opus-5-5$/m);
  assert.match((await ctx.req('GET', '/settings/connections', { cookie })).text, /aria-label="Claude model" value="claude-opus-5-5"/);
  await ctx.post('/settings/connections/ai-model', { model: '' }, { cookie });
  assert.doesNotMatch(env(), /TDC_AI_MODEL/, 'empty = the module default, line removed');

  await ctx.post('/settings/dictation', { what: 'words', words: 'Blue Sky Bio = implant brand\r\n\r\nKATANA = zirconia block' }, { cookie });
  assert.match(env(), /^TDC_OFFICE_WORDS=Blue Sky Bio = implant brand\\nKATANA = zirconia block$/m);
  await ctx.post('/settings/dictation', { what: 'mic', mic: 'fast', threads: '8' }, { cookie });
  assert.equal(choice, 'fast', 'the Dashboard told the speech service');
  assert.match(env(), /^TDC_MIC=fast$/m);
  let page = (await ctx.req('GET', '/settings/dictation', { cookie })).text;
  assert.match(page, /Ready \(ggml-base\.en-q5_1\.bin, 8 processor threads\)/);
  assert.match(page, /value="test"/);
  await ctx.post('/settings/dictation', { what: 'test' }, { cookie });
  assert.match((await ctx.req('GET', '/settings/dictation', { cookie })).text, /the 11-second sample took 3\.2 s/);
  assert.match((await ctx.req('GET', '/settings', { cookie })).text, /href="\/settings\/dictation"/);

  // settingsIn: the sample module's page is a tab in People, for owners.
  page = (await ctx.req('GET', '/settings/staff', { cookie })).text;
  assert.match(page, /<nav class="tdc-tabs" aria-label="People">.*<a href="\/m\/hello\/settings\/people">Hello in People<\/a><\/nav>/s);
  assert.equal((await ctx.req('GET', '/settings/people', { cookie })).status, 303);
});
