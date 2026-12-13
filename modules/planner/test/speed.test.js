'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { changedShare, startToConfirmSeconds, speedStats, planWords } = require('../lib/speed');

test('plan lines as words: unchanged plan is 0% changed, a changed tooth counts', () => {
  const a = [{ procCode: 'D2740', tooth: '30', dxDefNum: 5 }, { procCode: 'D2950', tooth: '30', dxDefNum: 5 }];
  assert.strictEqual(changedShare(planWords(a), planWords(a)), 0);
  const b = [{ procCode: 'D2740', tooth: '31', dxDefNum: 5 }, { procCode: 'D2950', tooth: '30', dxDefNum: 5 }];
  assert.strictEqual(changedShare(planWords(a), planWords(b)), 0.5);
});

test('time from opening the patient to Confirm', () => {
  const opened = Date.parse('2026-12-14T17:00:00Z');
  assert.strictEqual(startToConfirmSeconds({ openedAt: opened }, opened + 95000), 95);
  assert.strictEqual(startToConfirmSeconds({}, opened), undefined);
  const now = opened + 86400000;
  const s = speedStats([{ time: new Date(now - 1000).toISOString(), result: 'written', startToConfirmSeconds: 95, changedPct: 0 }], now);
  assert.deepStrictEqual(s, { written: 1, timed: 1, medianSeconds: 95, medianChangedPct: 0, asDrafted: 1 });
});
