'use strict';
// Open in Flex (#375, DESIGN §5, CONTRACT §8 FLEX_URL). Invented address only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft } = require('./helpers');

const FLEX = 'https://example-practice.myflex.app';
const settingsWith = (v) => ({ get: (k) => (k === 'FLEX_URL' ? v : '') });
const BTN = /<a class="tdc-btn tdc-flex" href="https:\/\/example-practice\.myflex\.app\/#\/pats\/details\/8133" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex \(opens in a new tab\)" title="Open in Flex"><img src="\/shared\/flex-mark\.png" alt="" width="22" height="22"><\/a>/;

test('manifest uses flex', async () => {
  const t = await startApp();
  try {
    const r = await t.request('GET', '/manifest.json', {});
    assert.ok(JSON.parse(r.text).uses.includes('flex'));
  } finally { await t.close(); }
});

test('FLEX_URL set: the Flex mark on the open patient and the note; not on lists', async () => {
  const t = await startApp({ settings: settingsWith(`${FLEX}/`) });
  try {
    let page = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.match(page.text, BTN);
    assert.equal((page.text.match(/tdc-flex/g) || []).length, 1);
    page = await t.request('GET', '/?q=test', t.as.doctor);
    assert.doesNotMatch(page.text, /tdc-flex/, 'search results are a list of many patients');
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, BTN);
    page = await t.request('GET', '/', t.as.doctor);
    assert.doesNotMatch(page.text, /tdc-flex/, 'today\'s patients list');
  } finally { await t.close(); }
});

test('no FLEX_URL, or not a Flex address: no button and no hint', async () => {
  for (const v of ['', 'http://example-practice.myflex.app', 'https://evil.example.com', 'javascript:alert(1)']) {
    const t = await startApp({ settings: settingsWith(v) });
    try {
      const page = await t.request('GET', '/?pat=8133', t.as.doctor);
      assert.doesNotMatch(page.text, /tdc-flex|Flex/, v);
    } finally { await t.close(); }
  }
});
