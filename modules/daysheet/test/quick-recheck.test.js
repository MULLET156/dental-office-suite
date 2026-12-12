'use strict';
// #47: when the suite restarts, the Daysheet starts before the gateway listens. It retries every
// few seconds for a while (here: 100 ms for 3 s) and only logs a failure that lasts longer.
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { createData } = require('../lib/data');
const { startFakeGateway, close } = require('./helpers');

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

test('gateway up a moment after the Daysheet: works within the quick window, no failure logged', async () => {
  const port = await freePort();
  const logs = [];
  const data = createData({ gatewayUrl: `http://127.0.0.1:${port}`, gatewayKey: 'odg_test_x', demoOnly: true, log: (o) => logs.push(o), quickEveryMs: 100, quickForMs: 3000 });
  const first = await data.checkNow();
  assert.equal(first.ok, false, 'nothing listening yet');
  const gw = await startFakeGateway({ port });
  try {
    for (let i = 0; i < 30 && !data.guard.ok; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(data.guard.ok, true, 'passed by itself within a second or two');
    assert.ok(!logs.some((l) => l.event === 'opendental_check_failed'), 'a short wait is not logged as a failure');
    assert.ok(logs.some((l) => l.event === 'opendental_ok'), 'logs when it passes');
  } finally { await close(gw); }
});

test('a gateway that stays down is logged once, after the quick window', async () => {
  const port = await freePort();
  const logs = [];
  const data = createData({ gatewayUrl: `http://127.0.0.1:${port}`, gatewayKey: 'odg_test_x', demoOnly: true, log: (o) => logs.push(o), quickEveryMs: 50, quickForMs: 300 });
  await data.checkNow();
  await new Promise((r) => setTimeout(r, 700));
  await data.checkNow();
  const fails = logs.filter((l) => l.event === 'opendental_check_failed');
  assert.equal(fails.length, 1, JSON.stringify(logs));
  assert.ok(fails[0].for_seconds >= 0);
});
