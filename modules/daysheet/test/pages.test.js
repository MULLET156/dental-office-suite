'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { startFakeGateway, startModule, call, close, TODAY } = require('./helpers');

let gw; let mod;
test.before(async () => { gw = await startFakeGateway(); mod = await startModule({ gateway: gw }); });
test.after(async () => { await close(mod.app); await close(gw); });

function sharedLook(html) {
  assert.match(html, /<link rel="stylesheet" href="\/shared\/tdc.css">/);
  assert.match(html, /<script src="\/shared\/shell.js" defer><\/script>/);
  assert.match(html, /<body data-module="daysheet"/);
  assert.match(html, /<main class="tdc-main( tdc-narrow)?">/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>\s*\S/i, 'no inline scripts');
  assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, 'no inline event handlers');
  assert.doesNotMatch(html, /(href|src|action)=["']\/(?!shared\/|m\/)/i, 'links use the base path');
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)|https?:\/\/[^"']*\.woff/);
  assert.doesNotMatch(html, /#[0-9a-f]{6}\b/i, 'colours come from the shared tokens');
}

test('Today: tiles, banner with production, goal cards, short names, row chips and a panel for each', async () => {
  const r = await call(mod.port, 'GET', '/');
  assert.strictEqual(r.status, 200);
  sharedLook(r.text);
  for (const n of ['A. Testerson', 'B. Sampleton', 'C. Mockford']) assert.ok(r.text.includes(n), n);
  assert.ok(!r.text.includes('Sampleton, Bea'), 'full names stay off the list');
  assert.match(r.text, /3 patients · \$1,820/);
  assert.match(r.text, /X-rays to add/);
  assert.match(r.text, /tdc-stat-badge">1 ins</, 'corner badge: patients with planned work and insurance left');
  // Simpler Day (Ryan, 2026-12-17): the date is the title, one thin goal line, no summary cards.
  // Phones (Ryan, 2026-12-24, #628): the goal is one line inside the banner; List/Chairs is in the search row.
  assert.match(r.text, /<header class="tdc-pagehead" data-tdc-noback>[\s\S]*?<p aria-label="Goal" data-status="\w+"[^>]*>[\s\S]*?<\/p>\n<\/header>/);
  assert.doesNotMatch(r.text, /<section class="tdc-card" aria-label="Goal"/);
  assert.match(r.text, /<div class="tdc-find"[\s\S]*?aria-label="Group by"[\s\S]*?aria-label="View"[\s\S]*?<\/div>\n<\/div>/, 'List/Chairs folds behind Filters on phones');
  assert.doesNotMatch(r.text.match(/<nav class="tdc-datebar"[\s\S]*?<\/nav>/)[0], /aria-label="View"/, 'the date bar is one row');
  assert.doesNotMatch(r.text, /Production and goals|aria-label="Day summary"|data-glance/, 'cards live in the Huddle now');
  assert.match(r.text, /DOC1/);
  assert.doesNotMatch(r.text, /data-filter="done"/, 'no Done tile');
  // Status marks (DESIGN §5, #390): icons with their word in aria-label/title, and a key above the list.
  assert.match(r.text, /<span class="tdc-mark" data-status="info" data-icon="dollar" role="img" aria-label="Unscheduled treatment \$1,820"/);
  assert.match(r.text, /<p class="tdc-markkey">[\s\S]*?<\/p>\n<section class="tdc-list" id="ds-list"/, 'key above the list, before the first group heading');
  assert.doesNotMatch(r.text, /class="tdc-mark" data-status="alert"/, 'never red as a mark');
  for (const row of r.text.match(/<span class="tdc-marks">[\s\S]*?<\/span><\/span>(?=<\/p>)/g) || []) assert.ok((row.match(/class="tdc-mark"/g) || []).length <= 4, 'at most 4 marks');
  assert.match(r.text, />No ins max</);
  assert.match(r.text, /data-icon="xray" role="img" aria-label="X-rays due \(FMX/, 'never had an FMX');
  assert.doesNotMatch(r.text, /<span class="tdc-id">#9002/, 'patient # lives in the panel now');
  assert.match(r.text, /Seat crown #30/);
  assert.match(r.text, /<template id="ds-p-502">/);
  assert.ok(!r.text.includes('Fakely'), 'broken appointments hidden by default');
});

test('panel: grouped treatment, insurance left bar, x-ray flags and plan limits, lab case for the visit', async () => {
  const r = await call(mod.port, 'GET', '/patient?patient=9002&apt=502&date=2026-11-16&fragment=1');
  assert.strictEqual(r.status, 200);
  assert.match(r.text, /Crown \+ buildup #19/);
  assert.match(r.text, /D2950/);
  assert.match(r.text, /\$932<\/span> of \$2,000 left/);
  assert.match(r.text, /aria-label="Lab cases for this visit"/);
  const { renderPanel } = require('../lib/render');
  const odd = renderPanel({ name: 'Fake, A', patNum: 1, appt: null, items: [], total: 0, ins: { none: false, left: 1429.76, max: 2000, carrier: 'Pretend' }, due: { flags: [], fmxLast: null, bwxLast: null }, xrays: [], labsHere: [], labsOther: [] }, { today: '2026-11-16', settings: { lowInsurance: 500, fmxMonths: 60, bwxMonths: 12 } });
  assert.match(odd, /<span class="tdc-mono">\$1,430<\/span> of \$2,000 left/, 'whole dollars on the line');
  assert.match(odd, /\$1,429\.76/, 'exact amount in the details');
  assert.match(r.text, /Pretend Lab/);
  // Calm panel (Ryan, 2026-12-17): one folded line each, the fact on the line, details on tap.
  assert.match(r.text, /<details class="tdc-card tdc-fold"[^>]*>\s*<summary aria-label="Planned, not scheduled"><span data-icon="dollar"><\/span><span class="tdc-fold-t"><strong>Planned<\/strong> <span class="tdc-muted" style="font-weight:400">· <span class="tdc-mono">\$[\d,]+<\/span> · \d+ items?/);
  assert.match(r.text, /<strong>Insurance<\/strong> <span class="tdc-muted" style="font-weight:400">· <span class="tdc-mono">\$932<\/span> of \$2,000 left/);
  assert.match(r.text, /<summary aria-label="Lab cases">/);
  assert.strictEqual((r.text.match(/<details /g) || []).length, 4, 'Planned, Insurance, X-rays, Lab');
  assert.strictEqual((r.text.match(/data-close/g) || []).length, 1, 'one Close');
  const c = await call(mod.port, 'GET', '/patient?patient=9003&apt=503&date=2026-11-16&fragment=1');
  assert.match(c.text, /<strong>X-rays<\/strong> <span class="tdc-muted" style="font-weight:400">· (add \w+ · )?FMX on the appointment/, 'D0210 is already on the appointment');
  assert.doesNotMatch(c.text, /<summary aria-label="Lab cases">/, 'no lab line without lab cases');
  assert.match(c.text, /No ins max on file/);
});

test('only the reports this module needs are asked for, and hygiene is left to the gateway', async () => {
  for (const c of gw.calls.filter((x) => x.report === 'unscheduled_treatment')) assert.ok(!('include_hygiene' in c.params));
  for (const r of new Set(gw.calls.map((c) => c.report))) {
    assert.ok(['daysheet', 'xray_history', 'unscheduled_treatment', 'insurance_remaining', 'lab_cases_open', 'operatories', 'daysheet_goals', 'goals_by_day', 'production_by_day', 'daily_wins', 'next_openings', 'plan_status', 'recall_for_patients'].includes(r), r);
  }
});

test('any day: date picker, compact dates from tile links, broken appointments on request', async () => {
  const r = await call(mod.port, 'GET', '/day?date=20261117&broken=1');
  assert.strictEqual(r.status, 200);
  sharedLook(r.text);
  assert.match(r.text, /value="2026-11-17"/);
  assert.match(r.text, /D. Fakely/);
  assert.match(r.text, /<span data-icon="calendar"><\/span>Tue, Nov 17/, 'the date is the title');
  const bad = await call(mod.port, 'GET', '/day?date=not-a-date');
  assert.match(bad.text, /value="2026-11-16"/);
});

test('appointment book: chairs in Open Dental order, blocks link to the patient, x-ray tags', async () => {
  const r = await call(mod.port, 'GET', '/book?date=2026-11-16');
  assert.strictEqual(r.status, 200);
  sharedLook(r.text);
  const i1 = r.text.indexOf('>Op 1<'); const i2 = r.text.indexOf('>Op 2<'); const ih = r.text.indexOf('>Hyg 1<');
  assert.ok(i1 > 0 && i1 < i2 && i2 < ih, 'operatory order');
  assert.match(r.text, /href="\/m\/daysheet\/day\?date=2026-11-16&amp;apt=502"/);
  assert.match(r.text, /aria-label="X-rays due \(FMX/, 'x-ray mark on the block');
  assert.match(r.text, /<p class="tdc-markkey">/);
});

test('this week: only patients with insurance left and unscheduled treatment', async () => {
  const r = await call(mod.port, 'GET', '/week?date=2026-11-18');
  assert.strictEqual(r.status, 200);
  sharedLook(r.text);
  assert.match(r.text, /Week of Mon, Nov 16/);
  assert.match(r.text, /B. Sampleton/);
  assert.ok(!r.text.includes('C. Mockford'), 'no insurance max: not on the week list');
  assert.ok(!r.text.includes('A. Testerson'), 'no unscheduled treatment: not on the week list');
  assert.match(r.text, /\$932 ins left/);
});

test('Unscheduled opens Treatment Finder (PLAN decision 2026-12-01, #30)', async () => {
  const r = await call(mod.port, 'GET', '/unscheduled');
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.location, '/m/finder/?p=planned');
});

test('patient page works without JavaScript', async () => {
  const r = await call(mod.port, 'GET', '/patient?patient=9005&from=unscheduled');
  assert.strictEqual(r.status, 200);
  sharedLook(r.text);
  assert.match(r.text, /E. Exampleby/);
  assert.match(r.text, /href="\/m\/daysheet\/unscheduled"( data-tdc-needs="finder")?/);
  assert.strictEqual((await call(mod.port, 'GET', '/patient?patient=abc')).status, 400);
});

test('nothing from Open Dental is written to disk', async () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'data')));
});

test('provider colours from the Dashboard: chips on rows, dots on goal cards, tint on the book; none sent = plain chips', async () => {
  const office = { 'x-tdc-office': 'tz=America/Los_Angeles;days=0,1,2,3,4,5,6;prov=1:teal,3:purple' };
  const day = await call(mod.port, 'GET', `/day?date=${TODAY}`, { headers: office });
  assert.equal(day.status, 200);
  assert.match(day.text, /class="tdc-prov-chip" style="background:var\(--tdc-prov-teal-tint\);color:var\(--tdc-ink\)[^"]*"><span class="tdc-prov-swatch" style="background:var\(--tdc-prov-teal\)"[^>]*><\/span>DOC1</, 'tint + dot carry the colour; text in ink (contrast)');
  assert.match(day.text, /--tdc-prov-purple-tint\)[^>]*><span class="tdc-prov-swatch" style="background:var\(--tdc-prov-purple\)"[^>]*><\/span>HYG1/);
  assert.match(day.text, /tdc-prov-swatch" style="background:var\(--tdc-prov-teal\)"[^>]*><\/span>DOC1/, 'goal card dot');
  assert.doesNotMatch(day.text, /tdc-prov-chip[^>]*>(?:<span[^>]*><\/span>)?DOC2/, 'DOC2 has no colour: plain chip');
  const book = await call(mod.port, 'GET', `/book?date=${TODAY}`, { headers: office });
  assert.match(book.text, /background:var\(--tdc-prov-purple-tint\)/, 'hygiene block tinted by its hygienist');
  assert.match(book.text, /border-left:6px solid var\(--tdc-(ok|alert|warn|info|accent)\)/, 'stripe stays the status colour');
  const plain = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.doesNotMatch(plain.text, /tdc-prov-chip/);
});

test('morning huddle: x-rays, lab not back, unscheduled treatment and goal for one day; printable; linked from Today (#22)', async () => {
  const r = await call(mod.port, 'GET', `/huddle?date=${TODAY}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /Morning huddle · /);
  for (const h of ['X-rays due', 'Lab cases not back', 'Treatment to schedule']) assert.match(r.text, new RegExp(`<h3 class="tdc-gh"[^>]*><span>${h}</span><span class="tdc-gcount">\\d+</span>`));
  assert.match(r.text, /Add (FMX|BWX)/, 'x-rays to add listed');
  assert.match(r.text, /<button class="tdc-btn" type="button" data-print/, 'Print button (hidden when printing by the shared .tdc-btn print rule)');
  assert.doesNotMatch(r.text, /<script>|onclick=/, 'no inline scripts');
  assert.doesNotMatch(r.text, /Testerson, Jo\b/, 'names as first initial + last name');
  const today = await call(mod.port, 'GET', '/');
  assert.match(today.text, /<nav class="tdc-actions"[^]*?<a class="tdc-hbtn" data-kind="list" data-icon="clock" href="\/m\/daysheet\/huddle\?date=\d{4}-\d{2}-\d{2}">Huddle<\/a>[^]*?<\/nav>/, 'in the top row of page buttons, for the day shown');
  const wk = await call(mod.port, 'GET', '/week');
  assert.strictEqual((wk.text.match(/<nav class="tdc-actions"[\s\S]*?<\/nav>/)[0].match(/class="tdc-hbtn"/g) || []).length, 3, 'three page buttons: Day, Week, Huddle');
  assert.match(r.text, /formaction="\/m\/daysheet\/huddle" aria-pressed="true">Huddle<\/button><button type="submit" formaction="\/m\/daysheet\/todo" aria-pressed="false">To do</, 'To do is a tab of the Huddle');
  assert.match(r.text, /aria-label="Goal"/, 'the full to-goal number on the huddle');
  assert.doesNotMatch(r.text, /goal · /i.test('') ? /x^/ : /December:|November: <span/, 'no month line: it moved to Practice Numbers');
  const plain = await call(mod.port, 'GET', '/huddle');
  assert.equal(plain.status, 200, 'no date: the day Today shows');
});

test('insurance shield: shield-check with words when verified in the last 30 days, plain shield otherwise (#224, od #60)', async () => {
  const v = await call(mod.port, 'GET', '/patient?patient=9001&apt=501&date=2026-11-16&fragment=1');
  assert.strictEqual(v.status, 200);
  assert.match(v.text, /aria-label="Insurance this year"><span data-icon="shield-check"><\/span>/);
  assert.match(v.text, /tdc-chip" data-status="ok">Verified /);
  assert.match(v.text, /Benefits verified/);
  const n = await call(mod.port, 'GET', '/patient?patient=9002&apt=502&date=2026-11-16&fragment=1');
  assert.match(n.text, /aria-label="Insurance this year"><span data-icon="shield"><\/span>/);
  assert.doesNotMatch(n.text, /shield-check/);
  const d = await call(mod.port, 'GET', '/day?date=2026-11-16');
  assert.doesNotMatch(d.text, /Pretend Mutual · verified</, 'carrier and verified live in the panel now (compact rows, idea A)');
  assert.doesNotMatch(d.text, /data-icon="shield[^"]*"><\/span>(Pretend|Imaginary)/, 'icons on headings, not in each row (DESIGN §5 Benefits left)');
});

test('summary cards live in the Huddle; Day keeps one thin goal line (Ryan, 2026-12-02 / 2026-12-17)', async () => {
  const r = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /aria-label="Goal"[\s\S]*?to goal|over goal/);
  assert.match(r.text, / · <a href="\/m\/daysheet\/huddle\?date=2026-11-16#hd-room">Fill 2:00 pm production/, 'the first block to fill, one link');
  assert.doesNotMatch(r.text, /aria-label="Day summary"|November: <span/);
  const h = await call(mod.port, 'GET', `/huddle?date=${TODAY}`);
  assert.match(h.text, /Morning huddle · Monday, November 16, 2026/);
  assert.match(h.text, /aria-label="Day summary"/);
  for (const t of ['Goal', 'Planned, not scheduled', 'Next openings']) assert.match(h.text, new RegExp(`</span>${t}</h3>`), t);
  assert.doesNotMatch(h.text, /<\/span>Tight spots<\/h3>/, 'tight spots are the huddle\'s own list, not a card');
  assert.match(h.text, /<section class="tdc-card" aria-label="Goal" data-status="\w+"/);
  assert.match(h.text, /Fill it<\/div><a href="\/m\/daysheet\/huddle\?date=2026-11-16#hd-room"/);
  assert.doesNotMatch(h.text, /November goal<\/h3>|November: <span/, 'the month moved to Practice Numbers');
  assert.match(h.text, /\$1,820<\/span> <span class="tdc-muted">· 1 patient/, 'planned on this day\'s patients: to schedule + to discuss, declined apart');
  assert.match(h.text, /of \$3,600 goal/, 'provider goal cards are on the huddle now');
  for (const t of ['Tight spots', 'Room to add treatment', 'Treatment to schedule', 'Treatment to discuss', 'X-rays due', 'Lab cases not back']) assert.match(h.text, new RegExp(`<span>${t}</span><span class="tdc-gcount">`), t);
  assert.match(h.text, /2:00 pm–3:00 pm<\/span> Production block/);
  assert.match(h.text, /1 not confirmed/);
  assert.match(h.text, /declined treatment \(\$500\)/);
});

test('tight spots: double-booked chair, lab not back, unconfirmed; a doctor in two chairs is normal', () => {
  const { tightSpots } = require('../lib/huddle');
  const row = (n, op, prov, t, min, extra = {}) => ({ appt: { AptNum: n, PatNum: n, LName: 'Fake' + n, FName: 'A', OpName: op, Provider: prov, Time: t, Minutes: min, Confirmed: 'Confirmed', IsHygiene: false, ...extra }, broken: false, complete: false, labNotBack: false });
  const t = tightSpots([row(1, 'Op 1', 'DOC1', '09:00', 60), row(2, 'Op 1', 'DOC2', '09:30', 30), row(3, 'Op 2', 'DOC1', '09:15', 30), row(4, 'Hyg 1', 'DOC1', '09:00', 60, { IsHygiene: true, Confirmed: '' }), { ...row(5, 'Op 3', 'DOC2', '14:00', 30), labNotBack: true }]);
  const titles = t.map((x) => x.title);
  assert.ok(titles.includes('Double-booked: Op 1 at 9:30 am'), titles.join(' | '));
  assert.ok(!titles.some((x) => /two chairs/.test(x)), 'doctor running two chairs is not flagged');
  assert.ok(titles.includes('Lab case not back for 2:00 pm'));
  assert.ok(titles.includes('1 not confirmed'));
  assert.ok(!titles.some((x) => /Hyg 1/.test(x)), 'the doctor popping into hygiene is not a tight spot');
});

test('benefits left use the shared .tdc-benefits design (DESIGN §5, #250)', async () => {
  const r = await call(mod.port, 'GET', '/patient?patient=9001&apt=501&date=2026-11-16&fragment=1');
  assert.match(r.text, /<div class="tdc-benefits" data-status="(ok|warn)">/);
  assert.match(r.text, /<span class="tdc-benefits-left">\$[\d,]+<\/span> of \$[\d,]+ left <span class="tdc-benefits-carrier">· /);
  assert.match(r.text, /<div class="tdc-benefits-bar" style="--tdc-pct:[\d.]+%"><\/div>/);
});

test('no "At a glance" fold any more: Day has no cards, the huddle prints them open', async () => {
  assert.doesNotMatch((await call(mod.port, 'GET', `/day?date=${TODAY}`)).text, /data-glance/);
  assert.doesNotMatch((await call(mod.port, 'GET', `/huddle?date=${TODAY}`)).text, /data-glance/);
});

test('assistants see no links to the Treatment Finder (they can\'t open it)', async () => {
  const front = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.doesNotMatch(front.text, />Unscheduled<\/a>/, 'no Unscheduled button: the Finder is in the side rail (2026-12-17)');
  const asst = await call(mod.port, 'GET', `/day?date=${TODAY}`, { roles: 'assistant' });
  assert.equal(asst.status, 200);
  assert.doesNotMatch(asst.text, />Unscheduled<\/a>/);
  assert.doesNotMatch(asst.text, /Open the Treatment Finder/);
  const un = await call(mod.port, 'GET', '/unscheduled', { roles: 'assistant' });
  assert.equal(un.status, 200, 'a page, not a redirect to a module they can\'t open');
  assert.match(un.text, /Ask the front desk/);
  const both = await call(mod.port, 'GET', '/unscheduled', { roles: 'assistant,hygienist' });
  assert.equal(both.status, 302, 'assistant who is also a hygienist: the Finder');
});

test('more tight spots: new patient with no insurance, long visit before lunch or the end of the day, next visit not booked', () => {
  const { tightSpots, lunchStart } = require('../lib/huddle');
  const row = (n, op, t, min, extra = {}, panel = { ins: { none: false } }) => ({ appt: { AptNum: n, PatNum: n, LName: 'Fake' + n, FName: 'A', OpName: op, Provider: 'DOC1', Time: t, Minutes: min, Confirmed: 'Confirmed', IsHygiene: false, ...extra }, broken: false, complete: false, labNotBack: false, panel });
  const rows = [
    row(1, 'Op 1', '08:00', 60, { IsNewPatient: true }, { ins: { none: true } }),
    row(2, 'Op 1', '10:15', 105), // ends 12:00, lunch 12:00-13:00
    row(3, 'Op 1', '13:00', 60),
    row(4, 'Op 2', '14:00', 120), // ends the day at 16:00
  ];
  const next = new Map([[3, { due: true, booked: false }], [1, { due: true, booked: true }]]);
  const t = tightSpots(rows, { next }).map((x) => x.title);
  assert.ok(t.includes('New patient at 8:00 am, no insurance on file'), t.join(' | '));
  assert.ok(t.includes('105-minute visit at 10:15 am runs up to lunch'), t.join(' | '));
  assert.ok(t.includes('120-minute visit at 2:00 pm runs up to the end of the day'), t.join(' | '));
  assert.ok(t.includes('1 leaving without the next visit booked'), t.join(' | '));
  assert.equal(lunchStart([{ s: 480, e: 720 }, { s: 780, e: 960 }]), 720);
  assert.equal(lunchStart([{ s: 480, e: 960 }]), null, 'no midday gap, no lunch rule');
});

test('room to add treatment: a block lists who is here with treatment that fits it, closest in time first', async () => {
  const { buildSummary } = require('../lib/huddle');
  const r = (n, t, codes) => ({ appt: { AptNum: n, PatNum: n, LName: 'Fake' + n, FName: 'B', OpName: 'Op 1', Time: t, Minutes: 30, Confirmed: 'Confirmed' }, broken: false, complete: false, labNotBack: false, panel: { items: [], total: 0, ins: { none: false } }, codes });
  const d = { date: '2026-11-16', rows: [r(1, '09:00'), r(2, '13:30'), r(3, '14:00')], goals: { office: { goal: null, scheduled: null }, providers: [] } };
  const s = buildSummary(d, {
    today: '2026-11-16', prev: '2026-11-13', next: '2026-11-17',
    openings: [{ Kind: 'production', Date: '2026-11-16', Start: '14:00:00', End: '15:00:00', Minutes: 60 }, { Kind: 'filling', Date: '2026-11-16', Start: '10:00:00', End: '10:30:00', Minutes: 30 }],
    plan: [
      { PatNum: 1, Status: 'schedule', Total: 300, Procedures: 1, Codes: 'D2391' },
      { PatNum: 2, Status: 'schedule', Total: 1500, Procedures: 1, Codes: 'D2740' },
      { PatNum: 3, Status: 'discuss', Total: 1200, Procedures: 1, Codes: 'D2740,D2391' },
    ],
  });
  const prod = s.openToday.find((o) => o.kind === 'production');
  const fill = s.openToday.find((o) => o.kind === 'filling');
  assert.deepEqual(prod.fits.map((f) => f.r.appt.PatNum), [3, 2], 'here at 2:00 pm first, then 1:30');
  assert.deepEqual(fill.fits.map((f) => f.r.appt.PatNum), [1, 3]);
  assert.deepEqual(fill.fits[1].codes, ['D2391'], 'only the codes that fit the block');
});

test('huddle tile; the month tile moved to Practice Numbers', async () => {
  const h = (await call(mod.port, 'GET', '/tiles/huddle')).json;
  assert.match(h.title, /^Morning huddle · /);
  assert.match(h.value, /^\d+$/);
  assert.match(h.label, /^tight spots?$/);
  assert.notEqual(h.status, 'alert', 'nothing wrong today in the fixture once lab cases go to the lab tile');
  assert.ok(h.items.length <= 8);
  assert.match(h.link, /^\/huddle\?date=\d{8}$/);
  assert.ok(h.items.some((i) => /not confirmed|runs up to|leaving without/.test(i.text)), JSON.stringify(h.items));
  assert.ok(!h.items.some((i) => /lab/i.test(i.text)), 'lab cases are the lab tile\'s (#13)');
  const hp = await call(mod.port, 'GET', `/huddle?date=${TODAY}`);
  assert.match(hp.text, /1 leaving without the next visit booked/);
  assert.match(hp.text, /Could fit: <strong>/);
  assert.equal((await call(mod.port, 'GET', '/tiles/month')).status, 404, 'Practice Numbers has the month (Ryan, 2026-12-17)');
});

test('insurance not verified in 30 days: a Verify ins tile, chip and filter, and a link to Insurance', async () => {
  const r = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.match(r.text, /data-filter="verify"[^>]*><span class="tdc-stat-count">1<\/span>/, 'one patient to verify');
  assert.match(r.text, /data-apt="502"[^>]*data-f-verify="1"/, 'Bea: last verified 2025, so verify');
  assert.match(r.text, /data-apt="501"[^>]*data-f-verify="0"/, 'Alex: verified today');
  assert.match(r.text, /data-icon="shield" role="img" aria-label="Insurance to verify"/);
  assert.match(r.text, /href="\/m\/insurance\/patient\/9002">Verify in Insurance</);
  assert.match(r.text, /href="\/m\/insurance\/patient\/9001">Open in Insurance</);
  const asst = await call(mod.port, 'GET', `/day?date=${TODAY}`, { roles: 'assistant' });
  assert.doesNotMatch(asst.text, /m\/insurance\/patient/, 'assistants can\'t open Insurance, so no link');
});

test('chairs view (idea C): List/Chairs switch, open time as dashed holes, marks on blocks', async () => {
  const d = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.match(d.text, /<div class="tdc-seg" role="group" aria-label="View"><button type="submit" formaction="\/m\/daysheet\/day" aria-pressed="true">List<\/button><button type="submit" formaction="\/m\/daysheet\/book" aria-pressed="false">Chairs</);
  const b = await call(mod.port, 'GET', `/book?date=${TODAY}`);
  assert.equal(b.status, 200);
  assert.match(b.text, /formaction="\/m\/daysheet\/day" aria-pressed="false">List<\/button><button type="submit" formaction="\/m\/daysheet\/book" aria-pressed="true">Chairs</);
  assert.match(b.text, /<header class="tdc-pagehead" data-tdc-noback>/, 'a switch of Day, not a page below it');
  assert.match(b.text, />Open time</, 'legend');
  assert.match(b.text, /class="ds-open"[^>]*>Open · \d+ min</, 'a gap of 30+ minutes in a chair');
});

test('To do (idea D): a list per role, the person\'s own first; ticks are memory only, never Open Dental', async () => {
  const before = gw.calls.length;
  const f = await call(mod.port, 'GET', `/todo?date=${TODAY}`, { roles: 'front' });
  assert.equal(f.status, 200);
  assert.match(f.text, /<button type="submit" name="role" value="front" aria-pressed="true">Front desk/);
  assert.match(f.text, /<strong>Confirm<\/strong>/);
  assert.match(f.text, /<strong>Verify insurance<\/strong> · <span class="tdc-mono">[^<]+<\/span> <a [^>]*>B\. Sampleton</);
  assert.doesNotMatch(f.text, /<span>Doctor<\/span>/, 'front desk sees only its list');
  const h = await call(mod.port, 'GET', `/todo?date=${TODAY}`, { roles: 'hygienist' });
  assert.match(h.text, /value="hygiene" aria-pressed="true"/);
  assert.match(h.text, /<strong>Take FMX<\/strong>/);
  const o = await call(mod.port, 'GET', `/todo?date=${TODAY}`, { roles: 'owner' });
  for (const t of ['Front desk', 'Hygiene', 'Doctor']) assert.match(o.text, new RegExp(`<span>${t}</span><span class="tdc-gcount">`), t);
  const id = f.text.match(/data-todo="(verify:\d+)"/)[1];
  const t = await call(mod.port, 'POST', '/todo/tick', { form: { date: TODAY, id, role: 'front', done: '1' } });
  assert.equal(t.status, 303);
  assert.equal(t.headers.location, `/m/daysheet/todo?date=${TODAY}&role=front`);
  const after = await call(mod.port, 'GET', `/todo?date=${TODAY}&role=front`);
  assert.match(after.text, new RegExp(`data-status="ok" data-todo="${id}"[\\s\\S]*?ticked by Jo Tester`));
  await call(mod.port, 'POST', '/todo/tick', { form: { date: TODAY, id, role: 'front', done: '0' } });
  assert.match((await call(mod.port, 'GET', `/todo?date=${TODAY}&role=front`)).text, new RegExp(`data-status="info" data-todo="${id}"`));
  assert.equal((await call(mod.port, 'POST', '/todo/tick', { form: { date: TODAY, id: '<script>', done: '1' } })).status, 400);
  assert.ok(!gw.calls.slice(before).some((c) => c.action), 'no gateway action for a tick');
  assert.match(f.text, /formaction="\/m\/daysheet\/todo" aria-pressed="true">To do</, 'a tab of the Huddle');
  assert.match(f.text, /<header class="tdc-pagehead" data-tdc-noback>/);
});

test('lab cases link to the Lab Tracker module (lab, 2026-12-12)', async () => {
  const h = await call(mod.port, 'GET', `/huddle?date=${TODAY}`);
  assert.match(h.text, /<a data-tdc-needs="lab" href="\/m\/lab\/case\/\d+">Open in Lab Tracker<\/a>/);
  const d = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.match(d.text, /<a data-tdc-needs="lab" href="\/m\/lab\/case\/\d+">Open in Lab Tracker<\/a>/, 'in the patient panel');
});

test('links to other modules carry data-tdc-needs, so the shell hides them when that module is off or not allowed (DESIGN §5)', async () => {
  const d = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.match(d.text, /data-tdc-needs="insurance" href="\/m\/insurance\/patient\/\d+"/);
  assert.match(d.text, /data-tdc-needs="lab" href="\/m\/lab\/case\/\d+"/);
  for (const a of d.text.match(/<a [^>]*href="\/m\/(?!daysheet)[a-z]+[^"]*"[^>]*>/g) || []) assert.match(a, /data-tdc-needs="[a-z]+"/, a);
});

test('page width (DESIGN §5): lists use the wide page; one patient and the confirm form stay narrow', async () => {
  assert.match((await call(mod.port, 'GET', `/day?date=${TODAY}`)).text, /<main class="tdc-main">/);
  assert.match((await call(mod.port, 'GET', `/patient?patient=9002&apt=501&date=${TODAY}`)).text, /<main class="tdc-main tdc-narrow">/);
});

test('Back inside a module (#410): the patient page has the usual title with our own ‹ Back; any day is a main page', async () => {
  const p = (await call(mod.port, 'GET', `/patient?patient=9002&apt=502&date=${TODAY}`)).text;
  assert.match(p, /<header class="tdc-pagehead"><h2><a class="tdc-back" href="\/m\/daysheet\/[^"]*">‹ Back<\/a>B\. Sampleton <span class="tdc-id/);
  assert.doesNotMatch(p, /<a class="tdc-btn"[^>]*>‹ Back<\/a>/, 'the old Back button is gone');
  assert.strictEqual((p.match(/<h2[\s>]/g) || []).length, 1, 'one page title, not the panel\'s too');
  const d = (await call(mod.port, 'GET', '/day?date=2026-11-17')).text;
  assert.match(d, /<header class="tdc-pagehead" data-tdc-noback>/, 'another day has its own Prev / Today / Next');
  const c = (await call(mod.port, 'POST', '/plan-xray', { form: { patient: '9003', apt: '503', date: TODAY, code: 'D0210', back: `/day?date=${TODAY}` } }));
  if (c.status === 200) assert.match(c.text, /<header class="tdc-pagehead"><h2><a class="tdc-back" href="\/m\/daysheet\/day\?date=2026-11-16">‹ Back<\/a>Plan D0210\?<\/h2>/);
});

test('My day (Ryan, 2026-12-16): a provider sees their own patients and goal first, Everyone one tap away', async () => {
  // DOC2 (ProvNum 2) has one patient today; the office has more.
  const m = (await call(mod.port, 'GET', '/', { roles: 'doctor', prov: '2' })).text;
  assert.match(m, /<div class="tdc-seg" role="group" aria-label="Whose patients"><button type="submit" name="all" value="0" aria-pressed="true">Mine <span class="tdc-mono">1<\/span><\/button><button type="submit" name="all" value="1" aria-pressed="false">All <span class="tdc-mono">3<\/span>/);
  assert.match(m, /Mockford|C\. Mockford/);
  assert.doesNotMatch(m, /B\. Sampleton<\/a>/, 'not another provider\'s patient');
  const e = (await call(mod.port, 'GET', '/?all=1', { roles: 'doctor', prov: '2' })).text;
  assert.match(e, /value="1" aria-pressed="true">All/);
  assert.match(e, /B\. Sampleton<\/a>/);
  const next = (await call(mod.port, 'GET', `/day?date=${TODAY}&all=1`, { roles: 'doctor', prov: '2' })).text;
  assert.match(next, /href="\/m\/daysheet\/day\?date=2026-11-17&amp;all=1" rel="next" aria-label="Next day"/, 'Everyone is kept on Next');
  // A provider with a goal: the headline is their own goal.
  const d1 = (await call(mod.port, 'GET', '/', { roles: 'doctor', prov: '1' })).text;
  assert.match(d1, /aria-label="Goal"[\s\S]*?(to goal|over goal[^<]*) \(\$[\d,]+\) · DOC1/);
  assert.match(d1, /to goal \(\$3,600\) · DOC1/);
  // Not a provider, a forged provider header, or no Sig2: everyone, no switch.
  for (const opts of [{}, { prov: '' }, { headers: { 'x-tdc-prov': '2' } }]) {
    const t = (await call(mod.port, 'GET', '/', { roles: 'front', ...opts })).text;
    assert.doesNotMatch(t, /Whose patients/, JSON.stringify(opts));
  }
});

test('huddle starts with Yesterday: produced against goal and its wins; no separate Wins card there', async () => {
  const h = (await call(mod.port, 'GET', `/huddle?date=${TODAY}`)).text;
  assert.match(h, /<section class="tdc-card" aria-label="(Yesterday|Last clinic day, [^"]+)" data-status="\w+"[^>]*>\n<p[^>]*><strong>(Yesterday|Last clinic day, [^<]+):<\/strong> produced <span class="tdc-mono"[^>]*>\$[\d,]+<\/span>/);
  assert.ok(h.indexOf('produced <span') < h.indexOf('aria-label="Goal"'), 'Yesterday comes before today\'s goal');
  assert.doesNotMatch(h, /Wins · /, 'said once, in the Yesterday line');

});

test('chairs view: each open box says who here could fit it (planned production or filling), closest first', async () => {
  const b = (await call(mod.port, 'GET', `/book?date=${TODAY}`)).text;
  assert.match(b, /class="ds-open" title="Could fit: B\. Sampleton \(D2740, D2950\)"[^>]*>Open[^<]* · \d+ min<br><span style="color:var\(--tdc-ink\)">Could fit B\. Sampleton<\/span> <span class="tdc-mono">D2740<\/span><\/a>/);
});

test('no "could fit" in a hygiene chair', async () => {
  const b = (await call(mod.port, 'GET', `/book?date=${TODAY}`)).text;
  const cols = b.split('<div style="position:relative;height:').slice(2); // the time column first, then one per chair in header order
  const names = [...b.matchAll(/>(Op 1|Op 2|Hyg 1)<\/div>/g)].map((m) => m[1]);
  assert.deepStrictEqual(names, ['Op 1', 'Op 2', 'Hyg 1']);
  assert.match(cols[1], /Could fit/, 'Op 2 does');
  assert.doesNotMatch(cols[2], /Could fit/, 'Hyg 1 does not');
});

test('Print works on the huddle: its handler is not behind the panel code that stops early (Ryan, 2026-12-17)', () => {
  const js = require('fs').readFileSync(require('path').join(__dirname, '../public/daysheet.js'), 'utf8');
  const stop = js.indexOf("if (!scrim) return;");
  const end = js.indexOf('})();', stop);
  const print = js.indexOf("querySelectorAll('[data-print]')");
  assert.ok(stop > 0 && print > end, 'the Print handler runs on every page');
});

test('Shared date bar and patient menu marks (DESIGN §5, Ryan 2026-12-22)', async () => {
  const R = require('../lib/render');
  assert.equal(typeof R, 'object');
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'lib', 'render.js'), 'utf8');
  assert.match(src, /<nav class="tdc-datebar"/, 'the shared date bar');
  assert.match(src, /‹ Prev<\/a>/); assert.match(src, /Next ›<\/a>/);
  assert.match(src, /tdc-datebar-go/, 'Go only for no-JavaScript');
  assert.match(src, /data-tdc-patient="\$\{esc\(a\.PatNum\)\}"/, 'day rows carry the patient number for the shared menu');
  const { MANIFEST } = require('../lib/app');
  if (MANIFEST) assert.equal(MANIFEST.patients.open, '/patient?patient={patnum}');
});

test('every patient row is marked for the shared patient menu (DESIGN §5, 2026-12-22)', async () => {
  const pages = [`/day?date=${TODAY}`, '/week', `/huddle?date=${TODAY}`, `/todo?date=${TODAY}&role=all`];
  for (const u of pages) {
    const r = await call(mod.port, 'GET', u);
    assert.equal(r.status, 200, u);
    assert.match(r.text, /class="tdc-row"[^>]*data-tdc-patient="\d+"/, `${u} marks its patient rows`);
  }
  const t = (await call(mod.port, 'GET', `/todo?date=${TODAY}&role=all`)).text;
  for (const row of t.match(/<div class="tdc-row"[^>]*data-todo="[^"]*"[^>]*>/g) || []) {
    if (/data-todo="(xray|lab|tx|ins|verify):/.test(row)) assert.match(row, /data-tdc-patient="\d+"/, row);
  }
});
