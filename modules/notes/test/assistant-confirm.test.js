'use strict';
// Assistants Confirm notes; the doctor checks when he signs (Ryan, 2026-12-17). Invented data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft, formState } = require('./helpers');

const confirm = (t, who, id, version, extra = {}) => t.request('POST', `/draft/${id}`, { ...who, body: new URLSearchParams({ version, noteText: 'Composite placed. Shade A2.', noteType: 'group', proc: '902', action: 'confirm', ...extra }) });

test('an assistant confirms: the note goes in under the office\'s assistants\' provider, unsigned', async () => {
  const t = await startApp();
  try {
    // Settings: who is which provider, and the provider for assistants' notes (provider 1 here).
    let s = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', 'prov.1': 'drsmith', assistantProv: '1' } });
    assert.equal(s.status, 200);
    s = await t.request('GET', '/settings', t.as.owner);
    assert.match(s.text, /<select name="assistantProv"[^>]*>.*<option value="1" selected>/s);

    const id = await makeDraft(t, { who: t.as.assistant, patNum: 8133, dictation: 'composite on thirty' });
    const page = await t.request('GET', `/draft/${id}`, t.as.assistant);
    assert.match(page.text, /id="confirm-btn"/, 'assistants get the Confirm button');
    assert.match(page.text, /<select name="provNum"[^>]*>.*<option value="1" selected>/s, 'the assistants\' provider is picked');
    assert.doesNotMatch(page.text, /data-nobuildup=|data-surfaces/, 'chart changes stay with doctors, hygienists and the owner');
    const { version } = formState(page.text);
    const r = await confirm(t, t.as.assistant, id, version);
    assert.match(r.location, /done/);
    const note = t.gateway.procs.at(-1);
    assert.equal(note.ProvNum, 1);
    assert.equal(t.gateway.notes.at(-1).isSigned, 'false', 'never signed by Confirm');
  } finally { await t.close(); }
});

test('a doctor\'s note goes under their own provider; "Patient\'s primary provider" sends none', async () => {
  const t = await startApp();
  try {
    await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', 'prov.2': 'drsmith' } });
    let id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'composite on thirty' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /<option value="2" selected>/);
    let { version } = formState(page.text);
    await confirm(t, t.as.doctor, id, version);
    assert.equal(t.gateway.procs.at(-1).ProvNum, 2);

    id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: 'composite on thirty' });
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    ({ version } = formState(page.text));
    // The first note is already in Open Dental for today, so Confirm asks once; the second tap writes.
    await confirm(t, t.as.doctor, id, version, { provNum: '0' });
    ({ version } = formState((await t.request('GET', `/draft/${id}`, t.as.doctor)).text));
    const r = await confirm(t, t.as.doctor, id, version, { provNum: '0' });
    assert.match(r.location, /done/);
    assert.equal(t.gateway.procs.at(-1).ProvNum, undefined);
  } finally { await t.close(); }
});
