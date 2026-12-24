'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { start, WHO } = require('./helpers'); const F = require('../lib/flow'); const R = require('../lib/required'); const { getForm } = require('../lib/forms'); const { makePdf } = require('../lib/pdf');
let m; let andy; let hana; let mona; let olive;
const err = (r) => (r.text.match(/tdc-msg-error[^]*?<div>([^<]*)/) || [])[1] || '';
const many = (o) => Buffer.from(new URLSearchParams(o).toString());
const state = (pid) => Object.fromEntries(R.check(m.store.person(pid), { docs: m.store.docs(), settings: m.store.settings() }).map((c) => [c.item.id, c.state]));
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AR//Z', 'base64');
test.before(async () => { m = await start(); await m.everyone(); [andy, hana, mona, olive] = ['andy', 'hana', 'mona', 'olive'].map((u) => m.person(u).id); });
test.after(() => m.close());

test('every employee has a checklist; the owner and applicants don’t', async () => {
  assert.equal(state(andy).i9, 'missing'); assert.equal(state(andy).confidentiality, 'missing'); assert.deepEqual(state(olive), {});
  assert.equal(state(andy)['orientation-checklist'], undefined, 'new hires only');
  const x = m.store.person(andy); m.store.savePerson({ ...x, start: '2099-01-01' }); assert.equal(state(andy)['orientation-checklist'], 'missing'); m.store.savePerson(x);
  const r = await m.post('/people', WHO.admin, { name: 'Ap Plicant', kind: 'applicant' }); assert.deepEqual(state(r.loc.split('/').pop()), {});
  assert.equal((await m.get('/required', WHO.staff)).status, 404);
  assert.match((await m.get('/required', WHO.admin)).text, /Andy Assistant/);
  const t = (await m.get('/tiles/required', WHO.admin)).json; assert.equal(t.value, '3'); assert.doesNotMatch(JSON.stringify(t), /Andy|Hana/);
});
test('send all missing: one of each, no repeats, and nobody sends their own', async () => {
  await m.post('/required/send', WHO.admin); const n = m.store.docs().length;
  assert.equal(state(hana).confidentiality, 'waiting'); assert.equal(state(mona).confidentiality, 'missing');
  await m.post('/required/send', WHO.admin); assert.equal(m.store.docs().length, n);
  await m.post('/required/send', WHO.owner); assert.equal(state(mona).confidentiality, 'waiting');
  const id = m.store.docs().find((d) => d.personId === hana && d.formId === 'safe-workplace').id; await m.sign(WHO.other, id); assert.equal(state(hana)['safe-workplace'], 'done');
  assert.match((await m.get('/', WHO.other)).text, /Required forms: 1 of/);
});
test('overdue, and due again each year', async () => {
  const docs = m.store.docs(); const s = { ...m.store.settings(), required: { 'safe-workplace': { who: 'all', every: 12 }, confidentiality: { who: 'all', every: 0 } } }; const at = (days) => new Date(Date.now() + days * 864e5);
  const st = (d) => R.check(m.store.person(hana), { docs, settings: s, now: at(d) }).map((c) => c.state);
  assert.deepEqual(st(1).sort(), ['done', 'waiting']); assert.deepEqual(st(20).sort(), ['done', 'overdue']); assert.deepEqual(st(370).sort(), ['overdue', 'renew']);
});
test('I-9 and W-4 are ticked off with a date; nothing is stored but that', async () => {
  assert.match(err(await m.post(`/people/${hana}/outside`, WHO.admin, { item: 'i9' })), /date/);
  await m.post(`/people/${hana}/outside`, WHO.admin, { item: 'i9', date: '2026-12-01' }); assert.equal(state(hana).i9, 'done');
  assert.equal((await m.post(`/people/${mona}/outside`, WHO.admin, { item: 'i9', date: '2026-12-01' })).status, 400, 'not your own');
  await m.post(`/people/${hana}/outside`, WHO.admin, { item: 'i9', undo: 'yes' }); assert.equal(state(hana).i9, 'missing');
});
test('push one filled-in form to several people', async () => {
  const f = { form: 'policy-update-ack', 'm.effective': '2027-01-01', 'm.changes': 'New parking rule' };
  assert.match(err(await m.call('POST', '/send', WHO.admin, many([['form', 'policy-update-ack'], ['person', andy]]))), /fill in/i); assert.ok(!m.store.docs().some((d) => d.formId === 'policy-update-ack'), 'nothing half-sent');
  await m.call('POST', '/send', WHO.admin, many([...Object.entries(f), ['person', andy], ['person', hana]]));
  const sent = m.store.docs().filter((d) => d.formId === 'policy-update-ack'); assert.equal(sent.length, 2); assert.ok(sent.every((d) => d.values.m.changes === 'New parking rule' && d.turn === 'person'));
  assert.equal((await m.call('POST', '/send', WHO.staff, many([...Object.entries(f), ['person', hana]]))).status, 404);
  for (const id of ['offer', 'investigation', 'harassment-report']) assert.equal((await m.get(`/send?form=${id}`, WHO.owner)).status, 404);
});
test('take back a form nobody has signed', async () => {
  const id = m.store.docs().find((d) => d.personId === andy && d.formId === 'policy-update-ack').id;
  assert.equal((await m.post(`/doc/${id}/delete`, WHO.staff)).status, 400); assert.equal((await m.post(`/doc/${id}/delete`, WHO.admin)).status, 303); assert.equal(m.store.doc(id), null);
  const signed = m.store.docs().find((d) => d.sigs.length).id; assert.equal((await m.post(`/doc/${signed}/delete`, WHO.owner)).status, 400);
});
test('signed on paper: needs the scan, a date and a check', async () => {
  const id = m.store.docs().find((d) => d.personId === andy && d.formId === 'confidentiality').id;
  assert.equal((await m.post(`/doc/${id}/onpaper`, WHO.staff)).status, 400);
  await m.post(`/doc/${id}/onpaper`, WHO.admin); assert.equal((await m.sign(WHO.staff, id, { 'e.role': 'An employee' })).status, 400);
  const file = (x = {}) => m.post(`/doc/${id}/filepaper`, WHO.admin, { rev: m.rev(id), signedOn: '2026-12-20', checked: 'yes', ...x });
  assert.match(err(await file()), /Attach the scan/);
  await m.call('POST', `/doc/${id}/file`, WHO.admin, JPG, { type: 'image/jpeg' });
  assert.match(err(await file({ checked: '' })), /Tick the box/); assert.match(err(await file({ signedOn: '2099-01-01' })), /future/);
  assert.equal((await file()).status, 303); const d = m.store.doc(id); assert.equal(d.status, 'done'); assert.ok(F.verify(d, m.store)); assert.equal(state(andy).confidentiality, 'done');
  d.files[0].sha256 = 'x'; assert.equal(F.verify(d, m.store), false, 'the scan is part of the seal');
  assert.equal(d.archive.files.length, 2); assert.equal((await m.call('POST', `/doc/${id}/file`, WHO.staff, JPG)).status, 400, 'only the office adds to a finished form');
});
test('every form prints blank, with lines and nothing saved', async () => {
  const n = m.store.docs().length;
  for (const id of ['time-off', 'offer', 'application', 'orientation-checklist']) { const r = await m.get(`/blank/${id}`, WHO.owner); assert.equal(r.status, 200, id); assert.match(r.text, /hr-signline/); assert.doesNotMatch(r.text, /undefined|Not filled in/); }
  assert.equal((await m.get('/blank/offer', WHO.staff)).status, 404); assert.equal(m.store.docs().length, n);
});
test('finished forms are saved as PDF by person; complaints are not', async () => {
  const d = m.store.docs().find((x) => x.personId === hana && x.formId === 'safe-workplace'); const f = d.archive.files[0];
  assert.match(f, /^Hana Hygienist \([0-9a-f]{4}\)\/Personnel file\/\d{4}-\d\d-\d\d Safe workplace agreement [0-9a-f]{6}\.pdf$/);
  assert.equal(fs.readFileSync(path.join(m.store.archive, f)).subarray(0, 5).toString(), '%PDF-');
  const c = await m.begin(WHO.staff, 'harassment-report', '', { route: 'admin' }); await m.sign(WHO.staff, c, { 'e.what': 'x' }); await m.sign(WHO.admin, c, { 'd.policy': 'yes', 'd.steps': 'y' });
  assert.equal(m.store.doc(c).status, 'done'); assert.equal(m.store.doc(c).archive, undefined);
  await m.post(`/doc/${d.id}/void`, WHO.admin, { note: 'Wrong form' }); assert.match(m.store.doc(d.id).archive.files[0], /CANCELLED\.pdf$/); assert.equal(fs.existsSync(path.join(m.store.archive, f)), false);
  assert.equal(state(hana)['safe-workplace'], 'missing', 'cancelled doesn’t count');
  assert.equal((await m.get(`/doc/${m.store.docs().find((x) => x.personId === andy && x.status === 'done' && !x.route).id}/pdf`, WHO.other)).status, 404);
});
test('dates use the office’s day, not UTC', async () => {
  const was = process.env.TZ; process.env.TZ = 'America/Los_Angeles'; const id = await m.begin(WHO.staff, 'hazard'); const d = m.store.doc(id); d.created = '2026-12-24T02:22:00.000Z'; m.store.saveDoc(d);
  assert.match((await m.get(`/doc/${id}/print`, WHO.staff)).text, /December 23, 2026/); if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
});
test('automatic sending: off at first; when on, a new employee gets their forms at once', async () => {
  const add = async (name) => (await m.post('/people', WHO.admin, { name, kind: 'employee', start: '2099-01-01' })).loc.split('/').pop();
  assert.equal(state(await add('New One')).confidentiality, 'missing');
  await m.post('/required/list', WHO.owner, { autoSend: 'on', dueDays: '7', 'who.confidentiality': 'all', 'every.confidentiality': '0', 'who.offer': 'all', 'who.harassment-report': 'all' });
  assert.deepEqual(Object.keys(m.store.settings().required), ['confidentiality'], 'pay forms and complaints can’t be on the list');
  assert.equal(state(await add('New Two')).confidentiality, 'waiting');
});
test('the starting list only names forms that can be tracked', () => { for (const id of Object.keys(R.DEFAULTS)) assert.ok(R.OUTSIDE.some((o) => o.id === id) || R.canRequire(getForm(id)), id); });
test('PDF: long text runs over pages, odd characters are safe, offsets are right', () => {
  const b = makePdf({ title: 'Tést (1) \\', practice: 'P', sub: 's', footer: 'f', items: [{ p: `${'word '.repeat(3000)}${'x'.repeat(400)} 漢字 ☑ “q”` }, { table: { label: 't', cols: ['a', 'b'], rows: [['z '.repeat(2000), '1']] } }] }).toString('latin1');
  assert.ok(Number(/\/Count (\d+)/.exec(b)[1]) > 3); const x = Number(/startxref\n(\d+)/.exec(b)[1]); assert.equal(b.slice(x, x + 4), 'xref');
  const off = [...b.slice(x).matchAll(/^(\d{10}) 00000 n/gm)].map((q) => Number(q[1])); off.forEach((o, i) => assert.ok(b.startsWith(`${i + 1} 0 obj`, o)));
});
