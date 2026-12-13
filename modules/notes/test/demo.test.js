'use strict';
// Against the shared demo Open Dental (opendental-claude `npm run demo`): real gateway, invented
// practice. Runs only when NOTES_DEMO_GATEWAY is set. CI starts the demo for it. On Windows:
// double-click start-demo.cmd in opendental-claude, then `set NOTES_DEMO_GATEWAY=http://127.0.0.1:8787`
// and `npm test`. Claude is still faked, so no Anthropic key is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeDraft, editForm, fakeClaude } = require('./helpers');
const { createOd, openDentalKind } = require('../lib/od');

const URL_ = process.env.NOTES_DEMO_GATEWAY;
// The gateway's notes preset (notes only), Connector 0.41.
const KEY = process.env.NOTES_DEMO_KEY || 'odg_test_notes_key_0008';
const skip = URL_ ? false : 'set NOTES_DEMO_GATEWAY to run against the demo Open Dental';
const demoOd = () => createOd({ url: URL_, key: KEY, fetch });
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('demo Open Dental: detected as demo with TDC_DEMO_ONLY=on; patients, priorities and Auto Notes read', { skip }, async () => {
  const od = demoOd();
  assert.equal(openDentalKind(await od.health()), 'demo');
  const t = await startApp({ od, demoOnly: true, today: localToday });
  try {
    assert.ok(!t.app.state.paused, t.app.state.paused);
    assert.equal(t.app.state.openDental, 'demo');
    const r = await t.request('GET', '/?q=a', t.as.doctor);
    assert.equal(r.status, 200);
    assert.match(r.text, /#\d+/);
    assert.ok((await od.priorities()).length);
    assert.ok((await od.autoNotes()).some((n) => n.prompts.length), 'Auto Notes with prompts');
  } finally { await t.close(); }
});

test('demo Open Dental: default notes and Auto Notes for notes; a note from an Auto Note is written as an addendum', { skip }, async () => {
  const { runClaudeTool } = require('../lib/drafting');
  const { formState } = require('./helpers');
  const od = demoOd();
  const d = await runClaudeTool(od, 0, localToday(), 'get_default_notes', { codes: ['D2740', 'D2391'] });
  assert.ok(d.default_notes.every((n) => n.default_note), 'demo codes have default notes');
  assert.ok((await od.autoNotes()).length >= 3);
  const patient = (await od.searchPatients('a'))[0];
  const done = ((await od.read('od_get_procedures', { pat_num: patient.PatNum, status: 'C', max_rows: 50 })).results || []).find((p) => (p.procCode || p.ProcCode) !== '~GRP~');
  assert.ok(done, 'the invented patient has a completed procedure');
  const claude = fakeClaude(() => ({ draft: { note_text: 'Crown prep #30. Shade ___(Shade). Temp cemented with TempBond.', started_from: 'auto_note', template_names: ['Crown prep'], warnings: [] } }));
  const t = await startApp({ od, claude, demoOnly: true, today: localToday });
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: patient.PatNum, kind: 'note', dictation: 'crown prep thirty temp tempbond', noteStart: 'autonote' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Started from: Auto Note · Crown prep/);
    const text = `Crown prep #30. Shade A2. Temp cemented with TempBond. (test ${Date.now()})`;
    const c = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version: formState(page.text).version, noteText: text, noteType: 'addendum', addendumProc: String(done.ProcNum), action: 'confirm' }) });
    assert.match(c.location || '', /\/done\//, 'confirmed');
    const notes = await od.read('od_get_procedure_notes', { pat_num: patient.PatNum, proc_num: done.ProcNum });
    assert.ok(JSON.stringify(notes.results || notes).includes(text.slice(-20)), 'note read back');
  } finally { await t.close(); }
});

test('demo Open Dental: the notes key reads providers and unsigned notes per provider', { skip }, async () => {
  const od = demoOd();
  const { providerList } = require('../lib/providers');
  const provs = providerList((await od.read('od_list_providers', {})).results);
  assert.ok(provs.length >= 1, 'the demo has providers');
  const all = await od.report('unsigned_notes', { days: 3650, limit: 50 });
  const one = await od.report('unsigned_notes', { days: 3650, limit: 50, provider: provs[0].provNum });
  assert.ok(one.rows.every((r) => r.Provider === provs[0].abbr), 'only that provider');
  assert.ok(one.rows.length <= all.rows.length);
  const t = await startApp({ od, demoOnly: true, today: localToday });
  try {
    const s = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', [`prov.${provs[0].provNum}`]: 'drsmith' } });
    assert.equal(s.status, 200);
    const r = await t.request('GET', '/unsigned?days=90', t.as.doctor);
    assert.equal(r.status, 200);
    assert.match(r.text, /Unsigned notes/);
    const tile = (await t.request('GET', '/tiles/unsigned', t.as.doctor)).json();
    assert.ok(/^\d+$/.test(tile.value), JSON.stringify(tile));
  } finally { await t.close(); }
});

test('demo Open Dental: Sign on the provider\'s tap signs the note through the real gateway (sign_note)', { skip }, async () => {
  const od = demoOd();
  const { providerList } = require('../lib/providers');
  const provs = providerList((await od.read('od_list_providers', {})).results);
  const row = (await od.report('unsigned_notes', { days: 3650, limit: 50 })).rows[0];
  assert.ok(row, 'the demo has an unsigned note');
  const prov = provs.find((p) => p.abbr === row.Provider);
  assert.ok(prov);
  const t = await startApp({ od, demoOnly: true, today: localToday });
  try {
    await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', [`prov.${prov.provNum}`]: 'drsmith' } });
    let r = await t.request('GET', `/unsigned/${row.ProcNum}?pat=${row.PatNum}`, t.as.doctor);
    assert.equal(r.status, 200);
    const h = (/name="h" value="([0-9a-f]{64})"/.exec(r.text) || [])[1];
    assert.ok(h, 'Sign shows for the note\'s own provider');
    r = await t.request('POST', `/unsigned/${row.ProcNum}`, { ...t.as.doctor, body: { pat: String(row.PatNum), h, action: 'sign' } });
    assert.equal(r.status, 200, r.text.slice(0, 2000));
    assert.match(r.text, /Reviewed and signed by .*signed in as drsmith/);
    const notes = (await od.read('od_get_procedure_notes', { pat_num: row.PatNum, proc_num: row.ProcNum })).results;
    const latest = notes.filter((n) => Number(n.ProcNum) === Number(row.ProcNum)).sort((a, b) => Number(b.ProcNoteNum) - Number(a.ProcNoteNum))[0];
    assert.equal(String(latest.isSigned), 'true');
    // A second tap signs nothing.
    r = await t.request('POST', `/unsigned/${row.ProcNum}`, { ...t.as.doctor, body: { pat: String(row.PatNum), h, action: 'sign' } });
    assert.equal(r.status, 403);
  } finally { await t.close(); }
});
