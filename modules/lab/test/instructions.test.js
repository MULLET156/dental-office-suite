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
