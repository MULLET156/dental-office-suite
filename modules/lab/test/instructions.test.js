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
    assert.match(text, /\n== End Lab Tracker ==$/); // everything typed was used: no quoted line on top
    assert.strictEqual((text.match(/Zirconia/g) || []).length, 1);
    assert.ok(mod.logs.some((l) => /"event":"od_instructions_saved","case":701/.test(l)));
    assert.ok(!mod.logs.some((l) => /Zirconia/.test(l))); // the text itself is never logged
    // the same again: nothing new to write
    const puts = gw.calls.filter((c) => c.method === 'PUT').length;
    await call(mod.port, 'POST', '/case/701/details', { form: { type: 'crown', teeth: '3', f_shade: 'A2', f_material: 'Zirconia' } });
    assert.strictEqual(gw.calls.filter((c) => c.method === 'PUT').length, puts);
    // a step ticked here shows in Open Dental; the typed words stay once, under Notes
    await call(mod.port, 'POST', '/case/701/hold', { form: { on: '1' } });
    assert.match(gw.api.cases[701].Instructions, /^== Lab Tracker ==\n.*\nON HOLD \| /);
    assert.strictEqual((gw.api.cases[701].Instructions.match(/== Lab Tracker ==/g) || []).length, 1);
    // read again: the tracker's own block isn't taken as typed words
    assert.strictEqual(INS.notesOf(gw.api.cases[701].Instructions), '');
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

test('Open Dental instructions: every open case gets the layout by itself; typed words fill fields, the rest stays on top in quotes (Ryan, 2026-12-14)', async () => {
  const gw = await startFakeGateway(); const mod = await startModule({ gateway: gw });
  const settle = async (ok) => { for (let i = 0; i < 150 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); };
  const puts = () => gw.calls.filter((c) => c.method === 'PUT').length;
  const board = async () => { await call(mod.port, 'GET', '/'); await new Promise((r) => setTimeout(r, 150)); };
  try {
    gw.api.reportInstructions = true; // the board report carries the instructions (gateway 0.41.1 and later)
    gw.api.cases[702].Instructions = 'crown #30 A3 emax, call pt when ready';
    // off: loading the board writes nothing
    await board();
    assert.strictEqual(puts(), 0);
    mod.store.setSettings((s) => ({ ...s, odSummary: true }));
    await board(); await board();
    await settle(() => /^"/.test(gw.api.cases[702].Instructions));
    // 702: the typed words fill the fields; what wasn't used is on top in quotes
    assert.strictEqual(gw.api.cases[702].Instructions.split('\n')[0], '"call pt when ready"');
    assert.match(gw.api.cases[702].Instructions, /\n== Lab Tracker ==\nCrown \(CEREC\) \| #30 \| Shade A3 \| e\.max CAD\n[\s\S]*\n== End Lab Tracker ==$/);
    assert.strictEqual(mod.store.getCase(702).type, 'crown');
    // 701 too ("Zirconia crown #3, shade A2": all of it used, no quotes)
    await settle(() => /^== Lab Tracker ==/.test(gw.api.cases[701].Instructions));
    // 704 has nothing typed: left alone
    assert.strictEqual(gw.api.cases[704].Instructions, '');
    // once in the layout, nothing more is written
    const n = puts();
    await board();
    assert.strictEqual(puts(), n);
    // staff type something new on top in Open Dental: it fills an empty field, the rest joins the quotes
    gw.api.cases[702].Instructions = 'rush, pt leaving town\n' + gw.api.cases[702].Instructions;
    // (the board report is kept a minute; a change on another case here reads it again sooner)
    await call(mod.port, 'POST', '/case/704/details', { form: { type: 'nightguard' } });
    assert.match(gw.api.cases[704].Instructions, /^== Lab Tracker ==\nNight guard/);
    await board();
    await settle(() => /pt leaving town"/.test(gw.api.cases[702].Instructions.split('\n')[0]));
    assert.strictEqual(gw.api.cases[702].Instructions.split('\n')[0], '"call pt when ready; pt leaving town"');
    assert.strictEqual(mod.store.getCase(702).rush, true);
    assert.match(gw.api.cases[702].Instructions, /\n== Lab Tracker ==\nCrown \(CEREC\)[^\n]*\nRUSH \| /);
    assert.strictEqual((gw.api.cases[702].Instructions.match(/== Lab Tracker ==/g) || []).length, 1);
    assert.ok(!mod.logs.some((l) => /call pt|Zirconia/.test(l))); // the text itself is never logged
  } finally { await close(mod.app); await close(gw); }
});

test('Open Dental instructions: an older case with "== Notes ==" moves to the new layout', () => {
  const old = '== Lab Tracker ==\nCrown (CEREC) | #3\nNot sent yet\n== Notes ==\ncrown #3 call pt';
  assert.strictEqual(INS.needsLayout(old), true);
  assert.strictEqual(INS.parse(old).fresh, 'crown #3 call pt');
  assert.strictEqual(INS.leftover('crown #3 call pt', {}), 'call pt');
  assert.strictEqual(INS.leftover('please call Dr re: margin', {}), 'please call Dr re: margin');
  assert.strictEqual(INS.needsLayout('"call pt"\n== Lab Tracker ==\nCrown (CEREC)\n== End Lab Tracker =='), false);
});
