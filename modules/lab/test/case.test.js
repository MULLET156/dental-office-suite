'use strict';
// The case page and the steps written to Open Dental (sent → received → checked):
// confirm first, then the shared tool writes and reads back. Invented data only.
const test = require('node:test');
const assert = require('node:assert');
const { startFakeGateway, startModule, call, close } = require('./helpers');
const { nowIn } = require('../lib/app');

let gw; let mod;
test.beforeEach(async () => { gw = await startFakeGateway(); mod = await startModule({ gateway: gw }); });
test.afterEach(async () => { await close(mod.app); await close(gw); });
const puts = () => gw.calls.filter((c) => c.method === 'PUT');

test('case page shows the case from Open Dental, the doctor by name, and the next step', async () => {
  const r = await call(mod.port, 'GET', '/case/701');
  assert.strictEqual(r.status, 200);
  assert.match(r.text, /Bea Sampleton/);
  assert.match(r.text, /<h3>Smile Lab<\/h3>/);
  assert.match(r.text, /Lab case 701 · made .* · Dr\. Example/);
  assert.match(r.text, /tel:5550100000/);
  assert.match(r.text, /Zirconia crown #3, shade A2/);
  // one checklist as in the Hostinger app: Open Dental's steps among the tracker's own
  assert.match(r.text, /checked disabled> <span>Shipped \/ uploaded<\/span><\/label><small class="tdc-help">Open Dental/);
  assert.match(r.text, /<li class="lab-nextup">.*\n.*Lab confirmed received/); // next: the first step not done after the last one done
  assert.match(r.text, /<li class="lab-od"><form class="lab-tick" method="post" action="\/m\/lab\/case\/701\/step"><input type="hidden" name="step" value="received">/);
  assert.match(r.text, /data-status="alert">Overdue<\/span>/);
  assert.match(r.text, /Delivery appointment:/);
  assert.match(r.text, /Mark delivered/);
  assert.doesNotMatch(r.text, /1970-01-01|Birthdate/); // nothing more about the patient than the name
  assert.doesNotMatch(r.text, /<script>|<script [^s]|onclick=/); // no inline scripts (CONTRACT §6)
});

test('unknown and malformed cases', async () => {
  assert.strictEqual((await call(mod.port, 'GET', '/case/999')).status, 404);
  assert.strictEqual((await call(mod.port, 'GET', '/case/0')).status, 404);
  assert.strictEqual((await call(mod.port, 'GET', '/case/abc')).status, 404);
});

test('a step asks to confirm first and changes nothing', async () => {
  const r = await call(mod.port, 'POST', '/case/701/step', { form: { step: 'received' } });
  assert.strictEqual(r.status, 200);
  assert.match(r.text, /Mark received from the lab\?/);
  assert.match(r.text, /name="confirm" value="yes"/);
  assert.strictEqual(puts().length, 0);
});

test('confirmed: written to Open Dental in office time, read back, then back to the case', async () => {
  const r = await call(mod.port, 'POST', '/case/701/step', { form: { step: 'received', confirm: 'yes' } });
  assert.strictEqual(r.status, 303);
  assert.strictEqual(r.headers.location, '/case/701?done=received');
  assert.deepStrictEqual(puts().map((p) => [p.path, p.body]), [['/labcases/701', { DateTimeRecd: '2026-11-16 10:00:00' }]]);
  // read back after the PUT
  const after = gw.calls.slice(gw.calls.indexOf(puts()[0]) + 1);
  assert.ok(after.some((c) => c.method === 'GET' && c.path === '/labcases/701'));
  const page = await call(mod.port, 'GET', '/case/701?done=received');
  assert.match(page.text, /Saved in Open Dental/);
  assert.match(page.text, /name="step" value="checked"/);
  assert.ok(mod.logs.some((l) => /"event":"step_saved"/.test(l)));
  assert.doesNotMatch(mod.logs.join('\n'), /Sampleton|Bea|Zirconia/);
});

test('steps keep their order: a step already done is refused; a later one records the missing ones first', async () => {
  const again = await call(mod.port, 'POST', '/case/703/step', { form: { step: 'sent', confirm: 'yes' } });
  assert.strictEqual(again.status, 409);
  assert.match(again.text, /Not changed/);
  assert.strictEqual(puts().length, 0);
  const ask = await call(mod.port, 'POST', '/case/704/step', { form: { step: 'received' } });
  assert.match(ask.text, /Open Dental will show it sent and received/);
  const r = await call(mod.port, 'POST', '/case/704/step', { form: { step: 'received', confirm: 'yes' } });
  assert.strictEqual(r.status, 303);
  assert.deepStrictEqual(puts().map((p) => Object.keys(p.body)[0]), ['DateTimeSent', 'DateTimeRecd']);
});

test('when Open Dental does not apply the change, staff are told it was NOT saved', async () => {
  gw.api.ignorePut = true;
  const r = await call(mod.port, 'POST', '/case/702/step', { form: { step: 'received', confirm: 'yes' } });
  assert.strictEqual(r.status, 502);
  assert.match(r.text, /Not saved in Open Dental/);
  assert.match(r.text, /name="step" value="received"/);
  assert.ok(mod.logs.some((l) => /"event":"step_failed".*"code":"not_applied"/.test(l)));
});

test('a gateway error is shown, not hidden', async () => {
  gw.api.failPut = true;
  const r = await call(mod.port, 'POST', '/case/704/step', { form: { step: 'sent', confirm: 'yes' } });
  assert.strictEqual(r.status, 502);
  assert.match(r.text, /Not saved in Open Dental/);
});

test('checked: the case shows ready to deliver', async () => {
  await call(mod.port, 'POST', '/case/703/step', { form: { step: 'checked', confirm: 'yes' } });
  const page = await call(mod.port, 'GET', '/case/703');
  assert.match(page.text, /Ready to deliver/);
  assert.doesNotMatch(page.text, /name="step"/);
  assert.match(page.text, /Add the ready note to the delivery appointment/);
});

test('unknown step, big bodies, and a role that may not see cases', async () => {
  assert.strictEqual((await call(mod.port, 'POST', '/case/701/step', { form: { step: 'delete' } })).status, 400);
  assert.strictEqual((await call(mod.port, 'POST', '/case/701/step', { form: { step: 'sent', pad: 'x'.repeat(5000) } })).status, 413);
  assert.strictEqual((await call(mod.port, 'POST', '/case/701/step', { roles: 'system', form: { step: 'received', confirm: 'yes' } })).status, 403);
  assert.strictEqual(puts().length, 0);
});

test('paused on a real Open Dental in demo-only mode: no reads, no writes', async () => {
  gw.opendental = 'real';
  await mod.data.recheck();
  const r = await call(mod.port, 'POST', '/case/701/step', { form: { step: 'received', confirm: 'yes' } });
  assert.match(r.text, /Paused/);
  assert.strictEqual(gw.calls.filter((c) => c.method).length, 0);
});

test('nowIn gives office time', () => {
  assert.strictEqual(nowIn('America/Los_Angeles', new Date('2026-07-01T19:05:00Z')), '2026-07-01 12:05');
  assert.strictEqual(nowIn('America/New_York', new Date('2026-01-01T04:30:00Z')), '2025-12-31 23:30');
});

test('dates from another year show the year', () => {
  const { dayLabel } = require('../lib/app');
  assert.strictEqual(dayLabel('2025-12-22', '2026-12-05'), 'Dec 22, 2025');
  assert.strictEqual(dayLabel('2026-03-03', '2026-12-05'), 'Mar 3');
});

test('board: checked cases wait under Ready to deliver until their seat appointment is done', async () => {
  const r = await call(mod.port, 'GET', '/');
  assert.match(r.text, /<span>Ready to deliver<\/span><span class="tdc-gcount">1<\/span>/);
  assert.match(r.text, /P\. Placeholder/);
  assert.doesNotMatch(r.text, /G\. Gone/);
  assert.match(r.text, /<span class="tdc-count">5 cases<\/span>/);
  const q = gw.calls.find((c) => c.report === 'lab_cases_for_sync');
  assert.deepStrictEqual(Object.keys(q.params).sort(), ['keep_days', 'limit', 'since']);
  // the late case with its seat appointment tomorrow is flagged 911
  assert.match(r.text, /B\. Sampleton[\s\S]*?tdc-chip-911/);
});

test('board: status tiles count and filter, as in the Hostinger app', async () => {
  let r = await call(mod.port, 'GET', '/');
  assert.match(r.text, /<form class="tdc-stats"/);
  // Active = being made here (in-house, not ready); no tile pressed shows every open case
  assert.match(r.text, /value="active" data-status="accent" aria-pressed="false" aria-label="1 Active"/);
  assert.match(r.text, /<h2><span data-icon="list"><\/span>Open cases<\/h2><span class="tdc-count">5 cases<\/span>/);
  assert.match(r.text, /value="out" data-status="info" aria-pressed="false" aria-label="2 Sent out"/);
  assert.match(r.text, /value="overdue" data-status="alert" aria-pressed="false" aria-label="2 Overdue, 2 911"><span class="tdc-stat-count">2<\/span>/);
  assert.match(r.text, /<span class="tdc-stat-badge">2 911<\/span>/);
  assert.match(r.text, /value="ready" data-status="ok" aria-pressed="false" aria-label="1 Ready to deliver"/);
  assert.match(r.text, /value="hold" data-status="new" aria-pressed="false" aria-label="0 On hold"/);
  assert.match(r.text, /data-short="Ready"/);
  r = await call(mod.port, 'GET', '/?t=ready');
  assert.match(r.text, /<h2><span data-icon="list"><\/span>Ready to deliver<\/h2><span class="tdc-count">1 case<\/span>/);
  assert.match(r.text, /P\. Placeholder/);
  assert.doesNotMatch(r.text, /B\. Sampleton/);
  await call(mod.port, 'POST', '/case/704/details', { form: { hold: 'on' } });
  r = await call(mod.port, 'GET', '/?t=hold');
  assert.match(r.text, /aria-label="1 On hold"/);
  assert.match(r.text, /D\. Dummer[\s\S]*?data-status="warn">On hold</);
});

test('checked: the confirm offers the seat appointment note, and it is added through the gateway', async () => {
  let r = await call(mod.port, 'POST', '/case/703/step', { form: { step: 'checked' } });
  assert.match(r.text, /name="note" checked> Also add &quot;Lab case ready to deliver&quot; to the seat appointment&#39;s note|name="note" checked> Also add "Lab case ready to deliver"/);
  r = await call(mod.port, 'POST', '/case/703/step', { form: { step: 'checked', confirm: 'yes', note: 'on' } });
  assert.strictEqual(r.headers.location, '/case/703?done=checked&note=added');
  const a = gw.calls.find((c) => c.action === 'lab_ready_note');
  assert.deepStrictEqual(a.body, { PatNum: 9003, AptNum: 503, LabCaseNum: 703 });
  const page = await call(mod.port, 'GET', r.headers.location);
  assert.match(page.text, /now says it&#39;s ready to deliver/);
  // the button adds it again only once ("already said")
  r = await call(mod.port, 'POST', '/case/703/note', { form: {} });
  assert.strictEqual(r.headers.location, '/case/703?note=there');
});

test('checked without the note box: no appointment note', async () => {
  await call(mod.port, 'POST', '/case/703/step', { form: { step: 'checked', confirm: 'yes' } });
  assert.ok(!gw.calls.some((c) => c.action === 'lab_ready_note'));
});

test('the note failing does not undo the checked step, and says so', async () => {
  gw.noteFails = true;
  const r = await call(mod.port, 'POST', '/case/703/step', { form: { step: 'checked', confirm: 'yes', note: 'on' } });
  assert.strictEqual(r.headers.location, '/case/703?done=checked&note=failed');
  const page = await call(mod.port, 'GET', r.headers.location);
  assert.match(page.text, /the appointment note was not added/);
  assert.match(page.text, /Add the ready note to the delivery appointment/);
  assert.ok(mod.logs.some((l) => /"event":"ready_note_failed"/.test(l)));
});

test('no note offered without a scheduled seat appointment', async () => {
  // 705 is already checked and its appointment is scheduled: the button shows; 704 has none
  const r = await call(mod.port, 'POST', '/case/704/note', { form: {} });
  assert.strictEqual(r.status, 409);
});

test('already delivered: any open case can leave the board (no Open Dental change)', async () => {
  let page = await call(mod.port, 'GET', '/case/701');
  assert.match(page.text, /Mark delivered/);
  const r = await call(mod.port, 'POST', '/case/701/delivered', { form: { on: '1' } });
  assert.strictEqual(r.headers.location, '/case/701?saved=delivered');
  assert.doesNotMatch((await call(mod.port, 'GET', '/')).text, /B\. Sampleton/);
  assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT' || c.method === 'POST').length, 0);
  page = await call(mod.port, 'GET', '/case/701');
  assert.match(page.text, /Put it back on the board/);
});

test('seated cases (seat appointment Complete) are off the board even if never marked received or checked', async () => {
  gw.reportRows = null;
  const r = await call(mod.port, 'GET', '/');
  assert.doesNotMatch(r.text, /G\. Gone/);
});

test('mark delivered: off the board and the tiles, and back again', async () => {
  let page = await call(mod.port, 'GET', '/case/705');
  assert.match(page.text, /Mark delivered/);
  let r = await call(mod.port, 'POST', '/case/705/delivered', { form: { on: '1' } });
  assert.strictEqual(r.headers.location, '/case/705?saved=delivered');
  assert.ok(mod.store.getCase(705).delivered);
  assert.doesNotMatch((await call(mod.port, 'GET', '/')).text, /P\. Placeholder/);
  page = await call(mod.port, 'GET', '/case/705?saved=delivered');
  assert.match(page.text, /Put it back on the board/);
  r = await call(mod.port, 'POST', '/case/705/delivered', { form: { on: '0' } });
  assert.strictEqual(mod.store.getCase(705).delivered, undefined);
  assert.match((await call(mod.port, 'GET', '/')).text, /P\. Placeholder/);
});

test('cancel: asks first, writes CANCELLED at the top of the instructions in Open Dental, off the board', async () => {
  let r = await call(mod.port, 'POST', '/case/701/cancel', { form: { why: 'treatment changed' } });
  assert.match(r.text, /Cancel this lab case\?/);
  assert.match(r.text, /value="treatment changed"/);
  assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, 0);
  r = await call(mod.port, 'POST', '/case/701/cancel', { form: { why: 'treatment changed', confirm: 'yes' } });
  assert.strictEqual(r.headers.location, '/case/701?saved=cancel');
  const put = gw.calls.find((c) => c.method === 'PUT');
  assert.strictEqual(put.path, '/labcases/701');
  assert.strictEqual(put.body.Instructions, 'CANCELLED – treatment changed (2026-11-16, Jo Tester)\nZirconia crown #3, shade A2');
  assert.ok(mod.store.getCase(701).cancelled);
  assert.doesNotMatch((await call(mod.port, 'GET', '/')).text, /B\. Sampleton/);
  const page = await call(mod.port, 'GET', '/case/701?saved=cancel');
  assert.match(page.text, /Cancelled in Open Dental/);
  assert.doesNotMatch(page.text, /name="step"|Cancel case/);
  // a second cancel changes nothing
  await call(mod.port, 'POST', '/case/701/cancel', { form: { confirm: 'yes' } });
  assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, 1);
  assert.doesNotMatch(mod.logs.join('\n'), /treatment changed|Sampleton/);
});

test('cancel: a case already cancelled in Open Dental shows as cancelled', async () => {
  gw.api.cases[704].Instructions = 'CANCELLED – TEST CASE';
  const page = await call(mod.port, 'GET', '/case/704');
  assert.match(page.text, /<strong>Cancelled\.<\/strong>/);
});

test('cancel: when Open Dental does not keep it, nothing is marked here', async () => {
  gw.api.ignorePut = true;
  const r = await call(mod.port, 'POST', '/case/702/cancel', { form: { confirm: 'yes' } });
  assert.strictEqual(r.status, 502);
  assert.match(r.text, /Not cancelled in Open Dental/);
  assert.strictEqual((mod.store.getCase(702) || {}).cancelled, undefined);
});

test('cases cancelled in Open Dental (Cancelled column) are off the board and the tiles', async () => {
  const r = await call(mod.port, 'GET', '/');
  assert.doesNotMatch(r.text, /V\. Voided/);
  const t = JSON.parse((await call(mod.port, 'GET', '/tiles/late')).text);
  assert.ok(!JSON.stringify(t).includes('Voided'));
});

test('made here: steps are the progress, Ready by, and "mark it ready" sets sent/received/checked in Open Dental', async () => {
  // 704 is Smile Lab (outside); make a fresh in-house case from 703's lab with nothing recorded
  gw.api.cases[703].DateTimeRecd = '0001-01-01 00:00:00';
  gw.api.cases[703].DateTimeSent = '0001-01-01 00:00:00';
  let page = await call(mod.port, 'GET', '/case/703');
  assert.match(page.text, /data-status="info">Made here<\/span>/);
  assert.match(page.text, /Ready by <span/);
  assert.doesNotMatch(page.text, /Mark sent to the lab/);
  assert.match(page.text, /Pick a case type under Case details/);
  await call(mod.port, 'POST', '/case/703/details', { form: { type: 'crown' } });
  page = await call(mod.port, 'GET', '/case/703');
  assert.match(page.text, /0 of 6 done · Next: Scan \/ prep scan/);
  let last;
  for (const [i, l] of mod.store.getCase(703).steps.map((x, j) => [j, x.l])) last = await call(mod.port, 'POST', '/case/703/check', { form: { i: String(i), l, done: '1' } });
  // ticking the last step asks to tell Open Dental, as the Hostinger app did; nothing written yet
  assert.match(last.text, /Every step is done\. Mark it ready in Open Dental\?/);
  assert.strictEqual(puts().length, 0);
  page = await call(mod.port, 'GET', '/case/703');
  assert.match(page.text, /Every step is done/);
  let r = await call(mod.port, 'POST', '/case/703/step', { form: { step: 'ready' } });
  assert.match(r.text, /Mark it ready in Open Dental\?/);
  r = await call(mod.port, 'POST', '/case/703/step', { form: { step: 'ready', confirm: 'yes' } });
  assert.strictEqual(r.status, 303);
  assert.deepStrictEqual(gw.calls.filter((c) => c.method === 'PUT').map((c) => Object.keys(c.body)[0]), ['DateTimeSent', 'DateTimeRecd', 'DateTimeChecked']);
  // on the board it's Ready to deliver, never "At the lab" / "Not sent yet"
  const board = await call(mod.port, 'GET', '/');
  assert.match(board.text, /<span>Ready to deliver<\/span><span class="tdc-gcount">2<\/span>/);
});

test('made here before the cut-off date: done (off the board), sent, received or neither', async () => {
  const real = mod.data.openCases;
  mod.data.openCases = async () => (await real()).map((c) => (c.labCaseNum === 703 ? { ...c, created: '2026-09-15', received: '', sent: '' } : c));
  assert.doesNotMatch((await call(mod.port, 'GET', '/')).text, /C\. Mockford/);
  await call(mod.port, 'POST', '/settings/save', { roles: 'admin', form: { what: 'donebefore', date: '' } });
  assert.match((await call(mod.port, 'GET', '/')).text, /C\. Mockford/);
});

test('Settings: which Open Dental labs are made here', async () => {
  let page = await call(mod.port, 'GET', '/settings', { roles: 'admin' });
  // Switches (DESIGN.md "Module settings pages"), one per Open Dental lab.
  assert.match(page.text, /<label class="tdc-toggle"><input type="checkbox" role="switch" name="lab" value="In-house" checked><span><\/span>In-house<\/label>/);
  assert.match(page.text, /<input type="checkbox" role="switch" name="lab" value="Smile Lab"><span><\/span>Smile Lab/);
  await call(mod.port, 'POST', '/settings/save', { roles: 'admin', form: { what: 'inhouse', lab: 'Smile Lab' } });
  assert.deepStrictEqual(mod.store.settings().inHouseLabs, ['Smile Lab']);
  page = await call(mod.port, 'GET', '/case/701');
  assert.match(page.text, /Made here/);
});

test('hold and an extra check for one case, as in the Hostinger app (no Open Dental change)', async () => {
  let r = await call(mod.port, 'POST', '/case/701/hold', { form: { on: '1' } });
  assert.strictEqual(r.headers.location, '/case/701?saved=hold');
  assert.strictEqual(mod.store.getCase(701).hold, true);
  let page = await call(mod.port, 'GET', '/case/701');
  assert.match(page.text, /Take off hold/);
  r = await call(mod.port, 'POST', '/case/701/addstep', { form: { l: 'Shade photo sent' } });
  assert.strictEqual(r.headers.location, '/case/701?saved=addstep');
  page = await call(mod.port, 'GET', '/case/701');
  assert.match(page.text, /Shade photo sent/);
  await call(mod.port, 'POST', '/case/701/hold', { form: { on: '0' } });
  assert.strictEqual(mod.store.getCase(701).hold, undefined);
  assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT' || c.method === 'POST').length, 0);
});

test('edit one case\'s steps: add, remove, rename, reorder; ticks stay; empty goes back to the case type (Ryan, 2026-12-16)', async () => {
  const at = Date.UTC(2026, 11, 16);
  mod.store.updateCase(702, (x) => ({ ...x, type: 'crown', steps: [{ l: 'Scan', done: true, by: 'Hailey', at }, { l: 'Design', done: false }, { l: 'Mill', done: false }] }));
  let page = await call(mod.port, 'GET', '/case/702');
  assert.match(page.text, /<summary>Edit this case's steps<\/summary>/);
  assert.match(page.text, /<textarea id="lab-steps" name="steps"[^>]*>Scan\nDesign\nMill<\/textarea>/);
  let r = await call(mod.port, 'POST', '/case/702/steps', { form: { steps: 'Scan\nTry-in\nDesign\n\nscan' } });
  assert.strictEqual(r.headers.location, '/case/702?saved=steps');
  let e = mod.store.getCase(702);
  assert.deepStrictEqual(e.steps.map((s) => s.l), ['Scan', 'Try-in', 'Design']);
  assert.strictEqual(e.steps[0].done, true); // kept its tick
  assert.strictEqual(e.steps[0].by, 'Hailey');
  assert.strictEqual(e.log[e.log.length - 1].what, 'Changed the steps: added "Try-in"; removed "Mill"');
  // the case type keeps its own steps
  assert.ok(!require('../lib/extras').typeOf(mod.store.settings(), 'crown').steps.includes('Try-in'));
  // empty: back to the case type's steps, ticks kept by name
  await call(mod.port, 'POST', '/case/702/steps', { form: { steps: '  ' } });
  e = mod.store.getCase(702);
  const X = require('../lib/extras');
  const inHouse = X.isInHouse(mod.store.settings(), (gw.api.cases[702] || {}).Lab || '');
  assert.deepStrictEqual(e.steps.map((s) => s.l), X.stepsFor({ type: 'crown' }, mod.store.settings(), inHouse).map((s) => s.l));
  r = await call(mod.port, 'POST', '/case/702/steps', { form: { steps: Array.from({ length: 61 }, (_, i) => 'Step ' + i).join('\n') } });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT' || c.method === 'POST').length, 0); // instructions off: nothing to Open Dental
});

test('#142: the case page title has the patient number, never the name; no "No case type" chip; tile labels start with what they show', async () => {
  const r = await call(mod.port, 'GET', '/case/703');
  const title = (r.text.match(/<title>([^<]*)<\/title>/) || [])[1];
  assert.match(title, /^Pt #\d+ · Lab Tracker$/);
  const board = await call(mod.port, 'GET', '/');
  assert.doesNotMatch(board.text, /<span class="tdc-chip">No case type<\/span>/);
  for (const m of board.text.matchAll(/<button class="tdc-stat"[^>]*aria-label="([^"]*)"[^>]*><span class="tdc-stat-count">(\d+)<\/span>/g)) assert.ok(m[1].startsWith(m[2] + ' '), m[1]);
  const photo = r.text.match(/<div class="tdc-field lab-file"><label for="lab-photo">/);
  assert.ok(photo);
});

test('Open in Flex (DESIGN §5, #335): Flex\'s mark on the case page and board rows only when FLEX_URL is set; the manifest asks for it', async () => {
  const { flexUrl } = require('../lib/settings');
  assert.strictEqual(flexUrl('https://toledo.myflex.app/'), 'https://toledo.myflex.app');
  assert.strictEqual(flexUrl('https://evil.example.com'), '');
  const gw = await startFakeGateway();
  let mod = await startModule({ gateway: gw });
  try {
    const m = await call(mod.port, 'GET', '/manifest.json');
    assert.deepStrictEqual(JSON.parse(m.text).uses, ['flex']);
    assert.doesNotMatch((await call(mod.port, 'GET', '/case/701')).text, /tdc-flex/);
  } finally { await close(mod.app); }
  mod = await startModule({ gateway: gw, flex: 'https://toledo.myflex.app' });
  try {
    const r = await call(mod.port, 'GET', '/case/701');
    assert.match(r.text, /<a class="tdc-btn tdc-flex" href="https:\/\/toledo\.myflex\.app\/#\/pats\/details\/\d+" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex \(opens in a new tab\)"[^>]*><img src="\/shared\/flex-mark\.png" alt="" width="22" height="22"><\/a>/);
    const board = (await call(mod.port, 'GET', '/')).text; // on each row too (CONTRACT §8, #376)
    assert.match(board, /<div class="tdc-row lab-row"[^>]*><a class="lab-rowlink" href="\/m\/lab\/case\/\d+">[\s\S]*?<\/a><a class="tdc-btn tdc-flex" href="https:\/\/toledo\.myflex\.app\/#\/pats\/details\/\d+"/);
  } finally { await close(mod.app); await close(gw); }
});

test('cases made here have no Lab case # or Tracking # (Ryan, 2026-12-16); saving keeps what was there', async () => {
  const inHouse = mod.store.settings().inHouseLabs;
  try {
    mod.store.setSettings((s) => ({ ...s, inHouseLabs: ['Smile Lab'] })); // case 701's lab (see the in-house test above)
    mod.store.updateCase(701, (x) => ({ ...x, labNo: 'X-12', tracking: '1Z999' }));
    let page = await call(mod.port, 'GET', '/case/701');
    const made = /Made here/.test(page.text);
    if (made) {
      assert.doesNotMatch(page.text, /name="labNo"|name="tracking"/);
      await call(mod.port, 'POST', '/case/701/details', { form: { notes: 'in-house' } });
      assert.strictEqual(mod.store.getCase(701).labNo, 'X-12'); // not wiped by a form without the field
    }
    mod.store.setSettings((s) => ({ ...s, inHouseLabs: [] }));
    page = await call(mod.port, 'GET', '/case/701');
    assert.match(page.text, /name="labNo"/);
    assert.match(page.text, /name="tracking"/);
    assert.ok(made, 'case 701 should show as made here when its lab is in-house');
  } finally { mod.store.setSettings((s) => ({ ...s, inHouseLabs: inHouse })); }
});

test('tooth numbers follow Dashboard → Settings → Office (TDC_TEETH): Universal or FDI (Ryan, 2026-12-16)', async () => {
  const X = require('../lib/extras');
  // the whole mouth, both ways
  const fdi = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 38, 37, 36, 35, 34, 33, 32, 31, 41, 42, 43, 44, 45, 46, 47, 48];
  for (let n = 1; n <= 32; n++) assert.strictEqual(X.toFdi(n), fdi[n - 1], `#${n}`);
  assert.deepStrictEqual('ABCDEFGHIJKLMNOPQRST'.split('').map(X.toFdi), [55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 75, 74, 73, 72, 71, 81, 82, 83, 84, 85]);
  assert.deepStrictEqual(X.parseTeeth('16, 26, 31-33, 55', 'fdi'), [3, 14, 24, 23, 22, 'A']);
  assert.strictEqual(X.parseTeeth('13-23', 'fdi'), null); // a range stays in one quadrant
  assert.strictEqual(X.parseTeeth('19', 'fdi'), null);
  assert.strictEqual(X.teethLabel([3, 14, 'A'], 'fdi'), '16, 26, 55');
  assert.strictEqual(X.teethLabel([3, 14, 'A'], 'universal'), '#3, #14, A');
  // a module with FDI shows and takes FDI; the case keeps Universal inside
  const gw = await startFakeGateway();
  const m2 = await startModule({ gateway: gw, teeth: 'fdi' });
  try {
    m2.store.updateCase(701, (x) => ({ ...x, teeth: [3] }));
    let page = await call(m2.port, 'GET', '/case/701');
    assert.match(page.text, /<input id="lab-teeth" name="teeth" value="16" placeholder="e\.g\. 16, 21-23 \(FDI\)"/);
    assert.match(page.text, /<span class="tdc-chip">16<\/span>/);
    await call(m2.port, 'POST', '/case/701/details', { form: { teeth: '36, 37' } });
    assert.deepStrictEqual(m2.store.getCase(701).teeth, [19, 18]);
    page = await call(m2.port, 'GET', '/');
    assert.match(page.text, /<span class="tdc-chip">36, 37<\/span>/);
  } finally { await close(m2.app); await close(gw); require('../lib/extras').setNumbering('universal'); }
  // back to Universal for everything else
  const p = await call(mod.port, 'GET', '/case/701');
  assert.match(p.text, /placeholder="e\.g\. 3, 14-15"/);
});
