'use strict';
// CONTRACT §1 (2026-11-30): demo or real Open Dental, as the gateway reports it.
// TDC_DEMO_ONLY=on: anything but the demo stops patient pages. Unset: demo or real both work.
const test = require('node:test');
const assert = require('node:assert');
const { demoOnlyFrom, openDentalKind } = require('../lib/demo');
const { startFakeGateway, startModule, call, close } = require('./helpers');

test('TDC_DEMO_ONLY, and the old TDC_STAGE during the switch-over', () => {
  assert.strictEqual(demoOnlyFrom({ TDC_DEMO_ONLY: 'on' }), true);
  assert.strictEqual(demoOnlyFrom({}), false, 'unset: the office, demo or real');
  assert.strictEqual(demoOnlyFrom({ TDC_STAGE: 'design' }), true);
  assert.strictEqual(demoOnlyFrom({ TDC_STAGE: 'live' }), false);
  assert.strictEqual(demoOnlyFrom({ TDC_DEMO_ONLY: 'off', TDC_STAGE: 'design' }), false, 'the new setting wins');
});

test("what the gateway is connected to, from new and older gateways", () => {
  assert.strictEqual(openDentalKind({ opendental: 'demo', stage: 'design' }), 'demo');
  assert.strictEqual(openDentalKind({ opendental: 'real', stage: 'live' }), 'real');
  assert.strictEqual(openDentalKind({ opendental: 'not-set' }), 'not-set');
  assert.strictEqual(openDentalKind({ stage: 'design', fake: true }), 'demo', 'older gateway');
  assert.strictEqual(openDentalKind({ stage: 'live', fake: false }), 'real', 'older gateway');
  assert.strictEqual(openDentalKind({}), 'not-set', 'unknown: not set, so pages stop either way');
});

test('demo only: a gateway on a real Open Dental stops patient pages', async () => {
  const gw = await startFakeGateway({ opendental: 'real', stage: 'live', fake: false });
  const mod = await startModule({ gateway: gw });
  try {
    const r = await call(mod.port, 'GET', '/');
    assert.strictEqual(r.status, 503);
    assert.match(r.text, /TDC_DEMO_ONLY is on, but the gateway/);
    assert.ok(!r.text.includes('Testerson'));
    assert.strictEqual(gw.calls.length, 0, 'no report was asked for');
    assert.strictEqual((await call(mod.port, 'GET', '/tiles/today')).json.value, 'Paused');
    assert.strictEqual((await call(mod.port, 'GET', '/health', { sign: false })).status, 200, '/health keeps working');
  } finally { await close(mod.app); await close(gw); }
});

test('demo only: an older gateway that says stage live also stops pages', async () => {
  const gw = await startFakeGateway({ opendental: null, stage: 'live', fake: false });
  const mod = await startModule({ gateway: gw });
  try { assert.strictEqual((await call(mod.port, 'GET', '/')).status, 503); } finally { await close(mod.app); await close(gw); }
});

test('demo only: the gateway switching to real drops the cache and pauses pages', async () => {
  const gw = await startFakeGateway();
  const mod = await startModule({ gateway: gw });
  try {
    assert.strictEqual((await call(mod.port, 'GET', '/')).status, 200);
    assert.ok(mod.data._cache.size > 0);
    gw.opendental = 'real';
    await mod.data.checkNow();
    assert.strictEqual(mod.data._cache.size, 0);
    assert.strictEqual((await call(mod.port, 'GET', '/')).status, 503);
  } finally { await close(mod.app); await close(gw); }
});

test('in the office (not demo only): demo and real both work, and switching drops the cache', async () => {
  const gw = await startFakeGateway({ opendental: 'real', stage: 'live', fake: false });
  const mod = await startModule({ gateway: gw, demoOnly: false });
  try {
    assert.strictEqual((await call(mod.port, 'GET', '/')).status, 200);
    assert.ok(mod.data._cache.size > 0);
    gw.opendental = 'demo';
    await mod.data.checkNow();
    assert.strictEqual(mod.data._cache.size, 0, 'nothing from real data shown as demo, or the other way');
    assert.strictEqual((await call(mod.port, 'GET', '/')).status, 200);
  } finally { await close(mod.app); await close(gw); }
});

test('a gateway with no Open Dental yet says so', async () => {
  const gw = await startFakeGateway({ opendental: 'not-set' });
  const mod = await startModule({ gateway: gw, demoOnly: false });
  try {
    const r = await call(mod.port, 'GET', '/');
    assert.strictEqual(r.status, 503);
    assert.match(r.text, /not connected to an Open Dental yet/);
  } finally { await close(mod.app); await close(gw); }
});

test('an unreachable gateway shows a plain message, not an error dump', async () => {
  const mod = await startModule({ gatewayUrl: 'http://127.0.0.1:9' });
  try {
    const r = await call(mod.port, 'GET', '/unscheduled');
    assert.strictEqual(r.status, 503);
    assert.match(r.text, /gateway is not responding/);
  } finally { await close(mod.app); }
});
