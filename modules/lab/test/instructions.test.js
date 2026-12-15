'use strict';
// Reading Open Dental's lab case instructions, and the tidy block written back. Invented text only.
const test = require('node:test');
const assert = require('node:assert');
const INS = require('../lib/instructions');

const settings = {};
const r = (text) => INS.read(text, settings);

test('case type from the words staff type', () => {
  assert.strictEqual(r('crown #3 A2 emax').type, 'crown');
  assert.strictEqual(r('implant crown #19 TB NP 3.5 GH1').type, 'impcrown');
  assert.strictEqual(r('NG upper hard').type, 'nightguard');
  assert.strictEqual(r('Night guard lower').type, 'nightguard');
  assert.strictEqual(r('flipper #8').type, 'partial');
  assert.strictEqual(r('custom abutment #30').type, 'abut');
  assert.strictEqual(r('surgical guide #14 straumann').type, 'guide');
  assert.strictEqual(r('bridge #3-5 zirc A3').type, 'bridge');
  assert.strictEqual(r('essix retainer upper').type, 'retainer');
  assert.strictEqual(r('call patient when back').type, null);
});

test('teeth only where marked as teeth, details for that case type', () => {
  const a = r('crown #3 shade a2 emax rush, due fri');
  assert.deepStrictEqual(a.teeth, [3]);
  assert.deepStrictEqual(a.fields, { shade: 'A2', material: 'e.max CAD' });
  assert.strictEqual(a.rush, true);
  assert.strictEqual(a.due, 'fri');
  assert.deepStrictEqual(r('bridge #3-5 zirc A3').teeth, [3, 4, 5]);
  assert.deepStrictEqual(r('crowns #14, 15 A1').teeth, [14, 15]);
  assert.deepStrictEqual(r('crown 2 weeks A2').teeth, []); // a plain number isn't a tooth
  const i = r('implant crown #19 straumann blt 4.1x10 tibase NP 3.5 GH 1.0 A3 zirconia');
  assert.deepStrictEqual(i.fields, { shade: 'A3', material: 'Zirconia', implantSystem: 'Straumann BLT', implantDia: '4.1', implantLen: '10', tibase: 'NP 3.5 GH 1.0' });
  assert.deepStrictEqual(r('NG upper hard').fields, { arch: 'Upper' });
  // a night guard asks for no shade
  assert.strictEqual(r('NG lower A2').fields.shade, undefined);
});

test('fill: only empty fields, once, and says what it took', () => {
  const e = INS.fill({}, 'crown #3 A2 emax', settings);
  assert.strictEqual(e.type, 'crown');
  assert.deepStrictEqual(e.teeth, [3]);
  assert.deepStrictEqual(e.fromOd, ['case type', 'teeth', 'shade', 'material']);
  const kept = INS.fill({ type: 'bridge', fields: { shade: 'B1' } }, 'crown #3 A2 emax', settings);
  assert.strictEqual(kept.type, 'bridge');
  assert.strictEqual(kept.fields.shade, 'B1');
  assert.strictEqual(kept.fields.material, 'e.max CAD');
  assert.strictEqual(INS.fill({ readOd: true }, 'crown #3', settings).type, undefined);
  assert.deepStrictEqual(INS.fill(null, '', settings), {});
});

test('the tracker block is skipped when reading; staff notes above or below it are kept', () => {
  const text = `NG upper\n${INS.HEAD}\nCrown (CEREC) · #3\n[x] Scan\n${INS.NOTES}\ncrown #3 A2`;
  assert.strictEqual(INS.notesOf(text), 'NG upper\ncrown #3 A2');
  assert.strictEqual(INS.notesOf('plain words'), 'plain words');
  assert.strictEqual(r(`${INS.HEAD}\nNight guard\n${INS.NOTES}\nbridge #3-5`).type, 'bridge');
});

// ---- Writing the summary back into Open Dental (Settings → Open Dental instructions). Invented data only.
const { startFakeGateway, startModule, call, close } = require('./helpers');

test('Open Dental instructions: off by default; turning on asks first with an example', async () => {
  const gw = await startFakeGateway(); const mod = await startModule({ gateway: gw });
  try {
    await call(mod.port, 'POST', '/case/701/details', { form: { type: 'crown', teeth: '3' } });
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, 0); // off: nothing written
    let r = await call(mod.port, 'POST', '/settings/save', { roles: 'admin', form: { what: 'odsummary', on: '1' } });
    assert.match(r.text, /Keep Open Dental's instructions up to date\?/);
    assert.match(r.text, /== Lab Tracker ==\nCrown \(CEREC\) \| #3 \| Shade A2 \| e\.max CAD/);
    assert.strictEqual(mod.store.settings().odSummary, undefined);
    r = await call(mod.port, 'POST', '/settings/save', { roles: 'admin', form: { what: 'odsummary', on: '1', confirm: 'yes' } });
    assert.strictEqual(r.status, 303);
    assert.strictEqual(mod.store.settings().odSummary, true);
    assert.strictEqual((await call(mod.port, 'POST', '/settings/save', { roles: 'front', form: { what: 'odsummary', on: '0' } })).status, 403);
  } finally { await close(mod.app); await close(gw); }
});

test('Open Dental instructions: rewritten after a change, read back, typed words kept, nothing twice', async () => {
  const gw = await startFakeGateway(); const mod = await startModule({ gateway: gw });
  try {
    mod.store.setSettings((s) => ({ ...s, odSummary: true }));
    // 701 (invented): typed in Open Dental "Zirconia crown #3, shade A2"
    let r = await call(mod.port, 'POST', '/case/701/details', { form: { type: 'crown', teeth: '3', f_shade: 'A2', f_material: 'Zirconia' } });
    assert.strictEqual(r.headers.location, '/case/701?saved=details');
    const text = gw.api.cases[701].Instructions;
    assert.match(text, /^== Lab Tracker ==\nCrown \(CEREC\) \| #3 \| Shade A2 \| Zirconia\n/);
    assert.match(text, /\nOverdue \| Due back Nov 13 \| 1\/5 steps\n/);
    assert.match(text, /\nNext: Lab confirmed received\n/);
    assert.match(text, /\n\[x\] Shipped \/ uploaded\n/);
    assert.match(text, /\n== Notes ==\nZirconia crown #3, shade A2$/);
    assert.ok(mod.logs.some((l) => /"event":"od_instructions_saved","case":701/.test(l)));
    assert.ok(!mod.logs.some((l) => /Zirconia/.test(l))); // the text itself is never logged
    // the same again: nothing new to write
    const puts = gw.calls.filter((c) => c.method === 'PUT').length;
    await call(mod.port, 'POST', '/case/701/details', { form: { type: 'crown', teeth: '3', f_shade: 'A2', f_material: 'Zirconia' } });
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, puts);
    // a step ticked here shows in Open Dental; the typed words stay once, under Notes
    await call(mod.port, 'POST', '/case/701/hold', { form: { on: '1' } });
    assert.match(gw.api.cases[701].Instructions, /^== Lab Tracker ==\n.*\nON HOLD \| /);
    assert.strictEqual((gw.api.cases[701].Instructions.match(/Zirconia crown #3/g) || []).length, 1);
    // read again: the tracker's own block isn't taken as typed words
    assert.strictEqual(INS.notesOf(gw.api.cases[701].Instructions), 'Zirconia crown #3, shade A2');
  } finally { await close(mod.app); await close(gw); }
});

test('Open Dental instructions: not kept → staff are told; cancelled cases are left alone', async () => {
  const gw = await startFakeGateway(); const mod = await startModule({ gateway: gw });
  try {
    mod.store.setSettings((s) => ({ ...s, odSummary: true }));
    gw.api.ignorePut = true; // Open Dental answers OK but doesn't keep it: the read-back catches it
    let r = await call(mod.port, 'POST', '/case/702/hold', { form: { on: '1' } });
    assert.strictEqual(r.headers.location, '/case/702?saved=hold&od=failed');
    assert.strictEqual(mod.store.getCase(702).hold, true); // the tracker's own change is kept
    const page = await call(mod.port, 'GET', '/case/702?saved=hold&od=failed');
    assert.match(page.text, /Open Dental's instructions weren't updated/);
    assert.match(page.text, /Update Open Dental now/);
    gw.api.ignorePut = false;
    r = await call(mod.port, 'POST', '/case/702/odsync', { form: {} });
    assert.strictEqual(r.headers.location, '/case/702?saved=odsync');
    assert.match(gw.api.cases[702].Instructions, /^== Lab Tracker ==/);
    // cancelled in Open Dental: never rewritten
    gw.api.cases[703].Instructions = 'CANCELLED - treatment changed';
    const before = gw.calls.filter((c) => c.method === 'PUT').length;
    await call(mod.port, 'POST', '/case/703/hold', { form: { on: '1' } });
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, before);
    assert.strictEqual(gw.api.cases[703].Instructions, 'CANCELLED - treatment changed');
  } finally { await close(mod.app); await close(gw); }
});

test('Open Dental instructions: a started case gets the Lab Tracker layout by itself (Ryan, 2026-12-14)', async () => {
  const gw = await startFakeGateway(); const mod = await startModule({ gateway: gw });
  const settle = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); };
  try {
    // off: loading the board writes nothing
    await call(mod.port, 'GET', '/');
    await settle(() => (mod.store.getCase(701) || {}).readOd);
    await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, 0);
    mod.store.setSettings((s) => ({ ...s, odSummary: true }));
    // first only the test patient (8133): 701 isn't theirs, so nothing is written yet
    await call(mod.port, 'GET', '/');
    await new Promise((r) => setTimeout(r, 150));
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, 0);
    let page = await call(mod.port, 'GET', '/settings', { roles: 'admin' });
    assert.match(page.text, /only the test patient's \(Pt #8133\)/);
    const r = await call(mod.port, 'POST', '/settings/save', { roles: 'admin', form: { what: 'odformatall', on: '1' } });
    assert.strictEqual(r.status, 303);
    assert.strictEqual(mod.store.settings().odFormatAll, true);
    // 701 was typed in Open Dental ("Zirconia crown #3, shade A2"): started, so it's reformatted
    await call(mod.port, 'GET', '/');
    await settle(() => (mod.store.getCase(701) || {}).odFormatted);
    assert.match(gw.api.cases[701].Instructions, /^== Lab Tracker ==\nCrown \(CEREC\) \| #3 \| Shade A2 \| Zirconia\n[\s\S]*\n== Notes ==\nZirconia crown #3, shade A2$/);
    // 704 has no case type yet: left as typed
    assert.strictEqual(gw.api.cases[704].Instructions, '');
    assert.ok(!(mod.store.getCase(704) || {}).odFormatted);
    // done once: another board load writes nothing more
    const puts = gw.calls.filter((c) => c.method === 'PUT').length;
    await call(mod.port, 'GET', '/');
    await new Promise((r) => setTimeout(r, 150));
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, puts);
    // a type picked here starts 704: reformatted after that change (as before)
    await call(mod.port, 'POST', '/case/704/details', { form: { type: 'nightguard' } });
    assert.match(gw.api.cases[704].Instructions, /^== Lab Tracker ==\nNight guard/);
    assert.ok(!mod.logs.some((l) => /Zirconia/.test(l)));
  } finally { await close(mod.app); await close(gw); }
});

test('Open Dental instructions: before "every case", only the test patient\'s started cases are reformatted', async () => {
  process.env.TDC_TEST_PATNUM = '9001'; // the invented patient of case 701 plays the test patient here
  const gw = await startFakeGateway(); const mod = await startModule({ gateway: gw });
  try {
    mod.store.setSettings((s) => ({ ...s, odSummary: true }));
    mod.store.updateCase(702, (x) => ({ ...x, type: 'crown', readOd: true })); // started, another patient
    await call(mod.port, 'GET', '/');
    for (let i = 0; i < 100 && !(mod.store.getCase(701) || {}).readOd; i++) await new Promise((r) => setTimeout(r, 20));
    await call(mod.port, 'GET', '/'); // the fake board report has no instructions: they're read in the background first
    for (let i = 0; i < 100 && !(mod.store.getCase(701) || {}).odFormatted; i++) await new Promise((r) => setTimeout(r, 20));
    assert.match(gw.api.cases[701].Instructions, /^== Lab Tracker ==/);
    assert.strictEqual(gw.api.cases[702].Instructions, '');
  } finally { delete process.env.TDC_TEST_PATNUM; await close(mod.app); await close(gw); }
});
