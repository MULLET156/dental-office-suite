'use strict';
// Open in Flex (CONTRACT §8 FLEX_URL, DESIGN §5, #335, Ryan 2026-12-15).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startFakeGateway, startModule, call, close, TODAY } = require('./helpers');
const { flexUrlFrom, createModuleSettings } = require('../lib/settings');

test('FLEX_URL must be a Flex address; anything else means no Flex links', () => {
  assert.strictEqual(flexUrlFrom('https://toledo.myflex.app'), 'https://toledo.myflex.app');
  assert.strictEqual(flexUrlFrom(' https://toledo.myflex.app:8443/ '), 'https://toledo.myflex.app:8443');
  for (const bad of ['', 'http://toledo.myflex.app', 'https://evil.example', 'https://toledo.myflex.app.evil.com', 'javascript:alert(1)', 'https://a.myflex.app/"><script>']) assert.strictEqual(flexUrlFrom(bad), '', bad);
});

test('the Flex address comes from module.env and changes without a restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-flex-'));
  try {
    const file = path.join(dir, 'module.env');
    fs.writeFileSync(file, 'MODULE_SECRET=x\nGATEWAY_KEY=y\nFLEX_URL=https://toledo.myflex.app\n');
    const s = createModuleSettings({ env: {}, file, everyMs: 0 });
    assert.strictEqual(s.flexUrl(), 'https://toledo.myflex.app');
    fs.writeFileSync(file, 'MODULE_SECRET=x\nGATEWAY_KEY=y\n');
    s.refresh();
    assert.strictEqual(s.flexUrl(), '');
    if (s.stop) s.stop();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Open in Flex on an open patient only when the office set its Flex address; never on lists', async () => {
  const gw = await startFakeGateway();
  const on = await startModule({ gateway: gw, flexUrl: 'https://toledo.myflex.app' });
  const off = await startModule({ gateway: gw });
  try {
    const p = (await call(on.port, 'GET', `/patient?patient=9002&apt=501&date=${TODAY}`)).text;
    assert.match(p, /<a class="tdc-btn tdc-flex" href="https:\/\/toledo\.myflex\.app\/#\/pats\/details\/9002" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex \(opens in a new tab\)" title="Open in Flex"><img src="\/shared\/flex-mark\.png" alt="" width="22" height="22"><\/a>/);
    const day = (await call(on.port, 'GET', `/day?date=${TODAY}`)).text;
    const outsidePanels = day.replace(/<template[\s\S]*?<\/template>/g, '');
    assert.doesNotMatch(outsidePanels, /tdc-flex/, 'not on the list of patients, only in each patient\'s panel');
    assert.match(day, /<template id="ds-p-\d+">[\s\S]*?tdc-flex/);
    assert.doesNotMatch((await call(off.port, 'GET', `/patient?patient=9002&apt=501&date=${TODAY}`)).text, /tdc-flex|myflex/, 'no address: no button, no hint');
    assert.deepStrictEqual((await call(on.port, 'GET', '/manifest.json')).json.uses, ['flex']);
  } finally { await close(on.app); await close(off.app); await close(gw); }
});
