'use strict';
// Open in Flex (#374, DESIGN §5). Invented addresses only.
const test = require('node:test');
const assert = require('node:assert');
const { startApp } = require('./helpers');

test('Open in Flex shows on the open patient only when the Dashboard sends FLEX_URL', async () => {
  let flex = 'https://example-practice.myflex.app:8443/';
  const t = await startApp({ settings: { get: (k) => (k === 'FLEX_URL' ? flex : '') } });
  try {
    const m = await t.request('GET', '/manifest.json', t.as.doctor);
    assert.deepEqual(JSON.parse(m.text).uses, ['ai', 'flex']);
    let page = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.match(page.text, /<a class="tdc-btn tdc-flex" href="https:\/\/example-practice\.myflex\.app:8443\/#\/pats\/details\/8133" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex \(opens in a new tab\)"[^>]*><img src="\/shared\/flex-mark\.png" alt="" width="22" height="22"><\/a>/);
    flex = 'https://evil.example.com';
    page = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.doesNotMatch(page.text, /tdc-flex/, 'only a Flex address');
    flex = '';
    page = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.doesNotMatch(page.text, /tdc-flex|Flex address/, 'no value: no button and no hint');
  } finally { await t.close(); }
});
