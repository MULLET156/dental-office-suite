'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { changedShare, median, startToConfirmSeconds, speedStats } = require('../lib/speed');

test('changedShare: same text is 0, unrelated text is 1, a small edit is small', () => {
  assert.strictEqual(changedShare('Shade A2. Tolerated well.', 'Shade A2. Tolerated well.'), 0);
  assert.strictEqual(changedShare('one two three', 'four five six'), 1);
  const s = changedShare('Composite #30 O placed. Shade ___(Shade). Tolerated well.', 'Composite #30 O placed. Shade A2. Tolerated well.');
  assert.ok(s > 0 && s < 0.25, String(s));
  assert.strictEqual(changedShare('', ''), 0);
  assert.strictEqual(changedShare('a', ''), 1);
});

test('median and start-to-Confirm seconds', () => {
  assert.strictEqual(median([3, 1, 2]), 2);
  assert.strictEqual(median([1, 2, 3, 4]), 2.5);
  assert.strictEqual(median([]), null);
  const created = Date.parse('2026-12-14T17:00:10Z');
  assert.strictEqual(startToConfirmSeconds({ createdAt: new Date(created).toISOString(), draftSeconds: 10 }, created + 50000), 60);
  assert.strictEqual(startToConfirmSeconds({ createdAt: 'x' }, created), undefined);
});

test('speedStats: last 30 days of written notes, slow outliers left out of the time', () => {
  const now = Date.parse('2026-12-14T20:00:00Z');
  const t = (d) => new Date(now - d * 86400000).toISOString();
  const h = [
    { time: t(1), result: 'written', startToConfirmSeconds: 40, changedPct: 0 },
    { time: t(2), result: 'written', startToConfirmSeconds: 80, changedPct: 10 },
    { time: t(3), result: 'written', startToConfirmSeconds: 7200, changedPct: 30 },
    { time: t(3), result: 'discarded' },
    { time: t(40), result: 'written', startToConfirmSeconds: 10, changedPct: 0 },
  ];
  const s = speedStats(h, now);
  assert.deepStrictEqual(s, { written: 3, timed: 2, medianSeconds: 60, medianChangedPct: 10, asDrafted: 1 });
});
