'use strict';
// Plan BWX / FMX (CONTRACT §4, TDC-Office-Plan #285): the Daysheet's one write, through the
// gateway's plan_xray action. Invented people; the action is a fake here.
const test = require('node:test');
const assert = require('node:assert');
const { startFakeGateway, startModule, call, close, TODAY } = require('./helpers');

let gw; let mod; let plain;
const done = () => gw.actions || [];
test.before(async () => {
  gw = await startFakeGateway();
  mod = await startModule({ gateway: gw }); // core 0.37+: the real client.action, against the fake gateway
  // An older core without gateway actions: no buttons, nothing can write.
  plain = await startModule({ gateway: gw, wrapClient: (c) => { const { action, ...rest } = c; return rest; } });
});
test.after(async () => { await close(mod.app); await close(plain.app); await close(gw); });

const form = (extra = {}) => ({ patient: '9002', apt: '502', date: TODAY, code: 'D0274', back: `/day?date=${TODAY}`, ...extra });

test('Plan buttons show for x-rays to add on a scheduled appointment, on the panel and the huddle', async () => {
  const d = await call(mod.port, 'GET', `/day?date=${TODAY}`);
  assert.match(d.text, /<form method="post" action="\/m\/daysheet\/plan-xray" class="tdc-noprint" data-confirm="Plan BWX for B. Sampleton on the 9:30 am appointment/);
  assert.match(d.text, /<option value="D0274">4 BWX \(D0274\)<\/option><option value="D0272">2 BWX \(D0272\)<\/option>/, 'adults: 4 BWX first');
  assert.doesNotMatch(d.text, /name="apt" value="501"/, 'no button for a finished visit');
  const h = await call(mod.port, 'GET', `/huddle?date=${TODAY}`);
  assert.match(h.text, /name="back" value="\/huddle\?date=2026-11-16"/);
  const old = await call(plain.port, 'GET', `/day?date=${TODAY}`);
  assert.doesNotMatch(old.text, /plan-xray/, 'hidden until the gateway client has actions');
});

test('no JavaScript: first post asks to confirm, and changes nothing', async () => {
  const before = done().length;
  const r = await call(mod.port, 'POST', '/plan-xray', { form: form() });
  assert.equal(r.status, 200);
  assert.match(r.text, /Plan D0274\?/);
  assert.match(r.text, /B\. Sampleton/);
  assert.match(r.text, /name="confirm" value="yes"/);
  assert.equal(done().length, before);
});

test('confirmed: calls plan_xray once and returns to the page with a notice', async () => {
  const before = done().length;
  const r = await call(mod.port, 'POST', '/plan-xray', { form: form({ confirm: 'yes' }) });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, `/m/daysheet/day?date=${TODAY}&planned=D0274`);
  assert.deepEqual(done().slice(before), [{ PatNum: 9002, AptNum: 502, code: 'D0274' }]);
  const back = await call(mod.port, 'GET', `/day?date=${TODAY}&planned=D0274`);
  assert.match(back.text, /<strong>Planned D0274\.<\/strong>/);
  assert.ok(mod.logs.some((l) => /"event":"plan_xray","ok":true/.test(l)));
  assert.ok(!mod.logs.some((l) => /9002|Sampleton/.test(l)), 'no PatNum or name in the logs');
});

test('the gateway says no: forbidden and already planned come back as plain notices', async () => {
  let r = await call(mod.port, 'POST', '/plan-xray', { form: form({ code: 'D0999', confirm: 'yes' }) });
  assert.match(r.headers.location, /plan_error=forbidden$/);
  r = await call(mod.port, 'POST', '/plan-xray', { form: form({ code: 'D0272', confirm: 'yes' }) });
  assert.match(r.headers.location, /plan_error=conflict$/);
  const back = await call(mod.port, 'GET', `/day?date=${TODAY}&plan_error=conflict`);
  assert.match(back.text, /already planned for this patient\. Nothing was changed\./);
});

test('bad input and odd back links are refused; other writes stay 405', async () => {
  let r = await call(mod.port, 'POST', '/plan-xray', { form: form({ code: 'drop table', confirm: 'yes' }) });
  assert.match(r.headers.location, /plan_error=bad_input$/);
  r = await call(mod.port, 'POST', '/plan-xray', { form: form({ back: '//evil.example/x', confirm: 'yes' }) });
  assert.equal(r.headers.location, '/m/daysheet/?planned=D0274', 'back link must stay inside the module');
  r = await call(mod.port, 'POST', '/day', { form: {} });
  assert.equal(r.status, 405);
  const old = await call(plain.port, 'POST', '/plan-xray', { form: form({ confirm: 'yes' }) });
  assert.match(old.headers.location, /plan_error=not_available$/);
});

test('unsigned posts are refused', async () => {
  const r = await call(mod.port, 'POST', '/plan-xray', { form: form({ confirm: 'yes' }), sign: false });
  assert.ok(r.status === 401 || r.status === 403, String(r.status));
});

test('real data: any patient by default; a WRITE_PATNUMS list limits it', async () => {
  const real = await startFakeGateway({ opendental: 'real' });
  const only = await startModule({ gateway: real, demoOnly: false, env: { WRITE_PATNUMS: '8133' } });
  const all = await startModule({ gateway: real, demoOnly: false, env: {} });
  try {
    await only.data.ready(); await all.data.ready();
    const d = await call(only.port, 'GET', `/day?date=${TODAY}`);
    assert.doesNotMatch(d.text, /plan-xray/, 'invented patients are not 8133: no buttons');
    const r = await call(only.port, 'POST', '/plan-xray', { form: form({ confirm: 'yes' }) });
    assert.match(r.headers.location, /plan_error=test_only$/);
    assert.equal((real.actions || []).length, 0, 'nothing reached the gateway');
    const d2 = await call(all.port, 'GET', `/day?date=${TODAY}`);
    assert.match(d2.text, /plan-xray/, 'default: buttons for everyone');
    const { settingsFrom } = require('../lib/data');
    assert.deepEqual([...settingsFrom({ WRITE_PATNUMS: '8133, 9002' }).writePatNums], [8133, 9002]);
    assert.equal(settingsFrom({}).writePatNums, 'all');
    assert.equal(settingsFrom({ WRITE_PATNUMS: '' }).writePatNums, 'all');
    assert.equal(settingsFrom({ WRITE_PATNUMS: 'all' }).writePatNums, 'all');
  } finally {
    await close(only.app); await close(all.app); await close(real);
  }
});
