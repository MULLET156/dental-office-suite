'use strict';
// A group note already written straight in Open Dental (Ryan, 2026-12-16). Invented data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft, formState, TODAY } = require('./helpers');
const { groupNotesOn } = require('../lib/existing');

function addGroupNote(g, { patNum = 8133, day = TODAY, text = 'Composite #30 placed by hand in Open Dental.', signed = false } = {}) {
  const procNum = 5000 + g.procs.length;
  g.procs.push({ ProcNum: procNum, PatNum: patNum, CodeNum: 9, ProcStatus: 'EC', ProcDate: day, ToothNum: '', Surf: '', Priority: 0, ProcFee: 0 });
  g.notes.push({ ProcNoteNum: 90000 + g.notes.length, PatNum: patNum, ProcNum: procNum, Note: text, isSigned: signed ? 'true' : 'false' });
  return procNum;
}

test('groupNotesOn: that day only, with text; other days and empty ones left out', async () => {
  const t = await startApp();
  try {
    const { createOd } = require('../lib/od');
    const g = t.gateway;
    const od = createOd({ url: 'http://127.0.0.1:8787', key: 'odg_test_voice_key_0003', fetch: g.fetch });
    addGroupNote(g, { day: '2026-01-02' });
    addGroupNote(g, { text: '' });
    const n = addGroupNote(g, { signed: true });
    const r = await groupNotesOn(od, 8133, TODAY);
    assert.deepEqual(r.map((x) => x.procNum), [n]);
    assert.equal(r[0].signed, true);
    assert.match(r[0].preview, /placed by hand/);
  } finally { await t.close(); }
});

test('draft shows the existing group note; first Confirm asks, second Confirm writes', async () => {
  const t = await startApp();
  try {
    const n = addGroupNote(t.gateway);
    const home = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.match(home.text, /Already a group note in Open Dental today/);
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /id="existing"/);
    assert.match(page.text, new RegExp(`/edit/${n}\\?pat=8133`));
    let { version } = formState(page.text);
    const first = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'Composite placed. Shade A2.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(first.location, /#existing$/);
    assert.equal(t.gateway.writes().length, 0, 'nothing written on the first Confirm');
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Open Dental already has a group note for this visit/);
    ({ version } = formState(page.text));
    const second = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'Composite placed. Shade A2.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(second.location, /done/);
  } finally { await t.close(); }
});

test('no group note yet: no card, Confirm writes first time', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.doesNotMatch(page.text, /id="existing"/);
    const { version } = formState(page.text);
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version, noteText: 'Composite placed. Shade A2.', noteType: 'group', proc: '902', action: 'confirm' }) });
    assert.match(r.location, /done/);
  } finally { await t.close(); }
});
