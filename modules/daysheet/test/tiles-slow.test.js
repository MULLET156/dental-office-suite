'use strict';
// A slow gateway (seen at TDC, 2026-12-03): the tile answers "Loading…" in time, and the late
// answer is kept for the next poll instead of being thrown away.
const test = require('node:test');
const assert = require('node:assert');
const { startFakeGateway, startModule, call, close } = require('./helpers');

test('late tile answers are kept for the next poll', async () => {
  const gw = await startFakeGateway();
  const mod = await startModule({ gateway: gw, tileMs: 150 });
  await mod.data.ready();
  gw.delayMs = 400;
  try {
    const first = await call(mod.port, 'GET', '/tiles/today');
    assert.equal(first.json.value, 'Loading…');
    await new Promise((r) => setTimeout(r, 2500));
    const second = await call(mod.port, 'GET', '/tiles/today');
    assert.notEqual(second.json.value, 'Loading…', 'the late answer is shown on the next poll');
    assert.match(second.json.value, /patient/);
  } finally {
    await close(mod.app); await close(gw);
  }
});
