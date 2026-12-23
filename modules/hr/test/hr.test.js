'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { start, WHO } = require('./helpers'); const F = require('../lib/flow');
const { FORMS, fieldsOf } = require('../lib/forms');
let m; let andy; let mona;
test.before(async () => { m = await start(); await m.everyone(); andy = m.person('andy').id; mona = m.person('mona').id; });
test.after(() => m.close());
const err = (r) => (r.text.match(/tdc-msg-error[^]*?<div>([^<]*)/) || [])[1] || '';

test('signature needed, health is open, manifest is right', async () => {
  assert.equal((await m.call('GET', '/health', {}, undefined, { sign: false })).json.contract, 1);
  assert.equal((await m.call('GET', '/', {}, undefined, { sign: false })).status, 401);
  const man = (await m.get('/manifest.json', { user: 'dashboard', name: 'D', roles: 'system' })).json;
  assert.equal(man.id, 'hr'); assert.equal(man.opendental, 'none');
});
test('time off: staff signs, the office decides, both keep a sealed copy', async () => {
  const id = await m.begin(WHO.staff, 'time-off');
  assert.equal(m.store.doc(id).personName, 'Andy Assistant');
  assert.match(err(await m.sign(WHO.staff, id, {})), /Please fill in/);
  assert.match(err(await m.sign(WHO.staff, id, { 'e.kind': 'Vacation', 'e.from': '2027-02-01', 'e.to': '2027-02-05' }, 'Somebody Else')), /exactly as shown/);
  assert.equal((await m.sign(WHO.staff, id, { 'e.kind': 'Vacation', 'e.from': '2027-02-01', 'e.to': '2027-02-05' })).status, 303);
  assert.equal((await m.get('/tiles/desk', WHO.admin)).json.value, '1');
  assert.equal((await m.get('/tiles/desk', WHO.staff)).status, 403);
  assert.equal((await m.sign(WHO.staff, id, { 'd.decision': 'Approved' })).status, 400, 'staff can’t approve their own');
  assert.equal((await m.sign(WHO.admin, id, { 'd.decision': 'Approved' })).status, 303);
  const d = m.store.doc(id); assert.equal(d.status, 'done'); assert.equal(d.sigs.length, 2); assert.ok(F.verify(d, m.store));
  assert.match((await m.get(`/doc/${id}`, WHO.staff)).text, /Unchanged since it was signed/);
  assert.equal((await m.get(`/doc/${id}`, WHO.other)).status, 404, 'coworkers can’t open it');
});
test('changing a signed record is noticed', async () => {
  const id = await m.begin(WHO.staff, 'hazard'); await m.sign(WHO.staff, id, { 'e.where': 'Lab', 'e.what': 'Loose cord' }); await m.sign(WHO.admin, id, { 'd.fix': 'Taped down' });
  for (const change of [(d) => { d.values.e.what = 'Nothing'; }, (d) => { d.def.title = 'Other'; }, (d) => { d.sigs[0].at = '2020-01-01T00:00:00.000Z'; }, (d) => { d.personName = 'X'; }]) { const d = m.store.doc(id); change(d); assert.equal(F.verify(d, m.store), false); }
});
test('a signed form can’t be edited or deleted, only cancelled with a reason', async () => {
  const id = await m.begin(WHO.staff, 'hazard'); await m.sign(WHO.staff, id, { 'e.where': 'Lab', 'e.what': 'Wet floor' });
  assert.equal((await m.post(`/doc/${id}/save`, WHO.staff, { 'e.what': 'x' })).status, 400);
  assert.equal((await m.post(`/doc/${id}/delete`, WHO.admin)).status, 400);
  assert.equal((await m.post(`/doc/${id}/void`, WHO.admin, { note: '' })).status, 400);
  assert.equal((await m.post(`/doc/${id}/void`, WHO.admin, { note: 'Duplicate' })).status, 303);
  assert.equal(m.store.doc(id).status, 'void'); assert.ok(F.verify(m.store.doc(id), m.store));
});
test('pay forms: owners (unlocked) and the person only', async () => {
  assert.equal((await m.get('/new?form=offer', WHO.admin)).status, 404);
  assert.match(err(await m.post('/new', WHO.lockedOwner, { form: 'status-change', person: andy })), /Show owner numbers/);
  const id = await m.begin(WHO.owner, 'status-change', andy);
  assert.equal((await m.get(`/doc/${id}`, WHO.staff)).status, 404, 'drafts stay with the office');
  await m.sign(WHO.owner, id, { 'm.effective': '2027-01-01', 'm.changes.0.0': 'Hours', 'm.changes.0.2': 'SECRET-32' });
  assert.equal((await m.get(`/doc/${id}`, WHO.admin)).status, 404);
  const locked = await m.get(`/doc/${id}`, WHO.lockedOwner); assert.match(locked.text, /data-tdc-unlock/); assert.doesNotMatch(locked.text, /SECRET-32/);
  assert.doesNotMatch((await m.get(`/doc/${id}/print`, WHO.lockedOwner)).text, /SECRET-32/);
  assert.match((await m.get(`/doc/${id}`, WHO.staff)).text, /SECRET-32/);
  assert.equal((await m.post('/settings', WHO.admin, { adminPay: 'on' })).status, 404);
  await m.post('/settings', WHO.owner, { adminPay: 'on' }); assert.equal((await m.get(`/doc/${id}`, WHO.admin)).status, 200);
  await m.post('/settings', WHO.owner, { adminPay: 'off' }); assert.equal((await m.get(`/doc/${id}`, WHO.admin)).status, 404);
});
test('a harassment report goes only to the one the person chose', async () => {
  const id = await m.begin(WHO.staff, 'harassment-report', '', { route: 'owner' });
  await m.sign(WHO.staff, id, { 'e.what': 'Details' });
  assert.equal((await m.get(`/doc/${id}`, WHO.admin)).status, 404);
  assert.doesNotMatch((await m.get(`/people/${andy}`, WHO.admin)).text, /harassment or discrimination/);
  assert.doesNotMatch((await m.get('/desk', WHO.admin)).text, new RegExp(id));
  assert.equal((await m.get(`/doc/${id}`, WHO.owner)).status, 200);
  const two = await m.begin(WHO.staff, 'concern', '', { route: 'admin' }); await m.sign(WHO.staff, two, { 'e.what': 'About the owner' });
  assert.equal((await m.get(`/doc/${two}`, WHO.owner)).status, 404); assert.equal((await m.get(`/doc/${two}`, WHO.admin)).status, 200);
  const tile = (await m.get('/tiles/desk', WHO.owner)).json; assert.doesNotMatch(JSON.stringify(tile), /harassment|Andy/i);
});
test('managers’ working papers are never shown to the person', async () => {
  const id = await m.begin(WHO.owner, 'investigation', mona, { route: 'owner' });
  await m.sign(WHO.owner, id, { 'm.about': 'x', 'm.found': 'y', 'm.action': 'z' });
  assert.equal((await m.get(`/doc/${id}`, WHO.admin)).status, 404); assert.doesNotMatch((await m.get('/', WHO.admin)).text, new RegExp(id));
});
test('an office manager can’t act for the office on their own form', async () => {
  const id = await m.begin(WHO.admin, 'time-off', mona); await m.sign(WHO.admin, id, { 'e.kind': 'Vacation', 'e.from': '2027-03-01', 'e.to': '2027-03-02' });
  assert.equal((await m.sign(WHO.admin, id, { 'd.decision': 'Approved' })).status, 400);
  assert.equal((await m.sign(WHO.owner, id, { 'd.decision': 'Approved' })).status, 303);
});
test('an applicant signs in person: drawn signature and the witness are recorded', async () => {
  const r = await m.post('/people', WHO.admin, { name: 'Pat Applicant', kind: 'applicant' }); const pid = r.loc.split('/').pop();
  const id = await m.begin(WHO.admin, 'application', pid);
  const a = { 'e.phone': '541-555-0100', 'e.email': 'p@example.com', 'e.position': 'Assistant', 'e.authorized': 'Yes', 'e.contactNow': 'No' };
  assert.match(err(await m.sign(WHO.admin, id, a, 'Pat Applicant')), /draw the signature/i);
  assert.equal((await m.sign(WHO.admin, id, { ...a, strokes: '[[[10,10],[90,60]]]' }, 'Pat Applicant')).status, 303);
  const s = m.store.doc(id).sigs[0]; assert.equal(s.how, 'in person'); assert.equal(s.witness, 'mona');
});
test('people with a login must sign on their own', async () => {
  const id = await m.begin(WHO.admin, 'policy-update-ack', andy); await m.post(`/doc/${id}/send`, WHO.admin, { 'm.effective': '2027-01-01', 'm.changes': 'New rule' });
  assert.equal((await m.sign(WHO.admin, id, { strokes: '[[[1,1],[2,2]]]' }, 'Andy Assistant')).status, 400);
  assert.equal((await m.post(`/doc/${id}/decline`, WHO.admin, { note: 'Preferred not to' })).status, 303);
  assert.equal(m.store.doc(id).status, 'done'); assert.match((await m.get(`/doc/${id}`, WHO.staff)).text, /did not sign/);
});
test('signing an older copy of the page is refused', async () => {
  const id = await m.begin(WHO.staff, 'hazard'); const old = m.rev(id); await m.post(`/doc/${id}/save`, WHO.staff, { 'e.where': 'Lab' });
  assert.match(err(await m.post(`/doc/${id}/sign`, WHO.staff, { rev: old, consent: 'yes', typed: 'Andy Assistant', 'e.where': 'Lab', 'e.what': 'x' })), /changed since/);
});
test('Social Security numbers are refused', async () => {
  const id = await m.begin(WHO.staff, 'hazard'); const r = await m.post(`/doc/${id}/save`, WHO.staff, { 'e.what': '123-45-6789' });
  assert.match(err(r), /Social Security/); assert.equal(JSON.stringify(m.store.doc(id)).includes('6789'), false);
});
test('the new hire packet goes out in one go', async () => {
  const hana = m.person('hana').id; const ids = FORMS.filter((x) => x.packet).map((x) => x.id);
  const b = new URLSearchParams(); ids.forEach((x) => b.append('form', x));
  assert.equal((await m.call('POST', `/people/${hana}/packet`, WHO.admin, Buffer.from(b.toString()))).status, 303);
  assert.equal((await m.get('/tiles/mine', WHO.other)).json.value, String(ids.length));
  assert.equal((await m.call('POST', `/people/${hana}/packet`, WHO.other, Buffer.from(b.toString()))).status, 404);
});
test('attachments: real PDF, JPG or PNG only, and only for people who may open the form', async () => {
  const id = await m.begin(WHO.staff, 'ce-log');
  assert.equal((await m.call('POST', `/doc/${id}/file`, WHO.staff, Buffer.from('<html>'), { type: 'application/pdf' })).status, 400);
  assert.equal((await m.call('POST', `/doc/${id}/file`, WHO.staff, Buffer.from('%PDF-1.4 x'), { type: 'text/html' })).status, 200);
  const f = await m.get(`/doc/${id}/file/1`, WHO.staff); assert.match(f.headers['content-disposition'], /^attachment/); assert.equal(f.headers['content-type'], 'application/pdf');
  assert.equal((await m.get(`/doc/${id}/file/1`, WHO.other)).status, 404);
});
test('what people type is shown as text, never as HTML', async () => {
  const id = await m.begin(WHO.staff, 'hazard'); await m.sign(WHO.staff, id, { 'e.where': '<script>x</script>', 'e.what': '"><img src=x onerror=1>' });
  for (const u of [`/doc/${id}`, `/doc/${id}/print`]) { const t = (await m.get(u, WHO.staff)).text; assert.doesNotMatch(t, /<script>x|<img src=x/); }
});
test('no names, answers or form ids in the logs', () => { const t = JSON.stringify(m.logs); assert.doesNotMatch(t, /Andy|Applicant|Wet floor|[a-f0-9]{20}/); });
test('every form in the library can be started, filled in, signed, viewed and printed', async () => {
  const val = (f) => (f.type === 'select' ? f.opts[0] : f.type === 'yesno' ? 'Yes' : f.type === 'date' ? '2027-01-15' : f.type === 'check' ? 'yes' : 'Sample');
  const part = (x, ph) => Object.fromEntries(fieldsOf(x, ph).flatMap((f) => (f.t === 'rows' ? f.cols.map((_, c) => [`${ph}.${f.key}.0.${c}`, 'Sample']) : [[`${ph}.${f.key}`, val(f)]])));
  for (const x of FORMS) {
    const byStaff = x.start === 'staff'; const id = await m.begin(byStaff ? WHO.staff : WHO.owner, x.id, x.noPerson ? '' : andy, x.route ? { route: 'owner' } : {});
    let d = m.store.doc(id); let guard = 0;
    while (d.status !== 'done') {
      assert.ok(guard++ < 5, `${x.id} is stuck at ${d.status}/${d.turn}`);
      const who = d.status === 'open' && d.turn === 'person' ? WHO.staff : WHO.owner; const all = { ...part(x, 'm'), ...part(x, 'e'), ...part(x, 'd') };
      const pg = await m.get(`/doc/${id}`, who); assert.equal(pg.status, 200, x.id); assert.doesNotMatch(pg.text, /undefined|\[object|<script(?![^>]*src=)|\son\w+=/, x.id);
      const act = pg.text.includes(`/doc/${id}/send"`) ? 'send' : 'sign';
      const r = act === 'send' ? await m.post(`/doc/${id}/send`, who, all) : await m.sign(who, id, all); assert.equal(r.status, 303, `${x.id} ${act}: ${err(r)}`);
      d = m.store.doc(id);
    }
    assert.ok(F.verify(d, m.store), x.id); assert.equal((await m.get(`/doc/${id}/print`, WHO.owner)).status, 200, x.id);
  }
});
test('it all survives a restart', () => {
  const { createStore } = require('../lib/store'); const again = createStore({ dir: m.dir });
  assert.equal(again.docs().length, m.store.docs().length); for (const d of again.docs()) assert.ok(F.verify(d, again));
  assert.equal(fs.statSync(path.join(m.dir, 'people.json')).mode & 0o077, 0);
});
