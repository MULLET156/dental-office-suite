'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const zlib = require('node:zlib');
const { FORMS, GROUPS, fieldsOf, OFFICIAL, ownerOnly } = require('../lib/forms'); const { start, WHO, JPG } = require('./helpers'); const { owner, lockedOwner, admin, staff, other } = WHO;
const run = (name, fn, o) => test(name, async () => { const t = await start(o); try { await fn(t); } finally { await t.close(); } });
const two = async (t) => ({ andy: await t.person('Andy Assistant', { login: 'andy', start: '2025-01-06' }), hana: await t.person('Hana Hygienist', { login: 'hana' }), mona: await t.person('Mona Manager', { login: 'mona' }) });
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
const OFFER = { 'm.position': 'Assistant', 'm.start': '2027-01-04', 'm.reports': 'Olive', 'm.schedule': 'Mon–Thu', 'm.class': 'Regular full-time', 'm.overtime': 'Non-exempt: paid overtime', 'm.rate': '31.75', 'm.payday': '5th and 20th' };
// (The forms list isn't here: an office manager can start pay and medical forms for themself.)
const pages = async (t, w, more = []) => { let all = ''; for (const u of ['/', '/admin', '/people', '/me', '/desk', '/required', '/required/list', '/send', '/history', '/settings', '/expiring', '/tiles/desk', '/tiles/required', ...more]) all += (await t.get(u, w)).text; return all; };

test('every form is well made', () => {
  const ids = new Set();
  for (const x of FORMS) {
    assert.ok(!ids.has(x.id), x.id); ids.add(x.id); assert.ok(GROUPS.includes(x.group) && x.title && x.about, x.id); assert.ok(['manager', 'staff', 'both'].includes(x.start), x.id);
    assert.ok(x.signers.length && x.signers.every((s) => ['person', 'manager'].includes(s)), x.id); const keys = fieldsOf(x).map((f) => `${f.by}.${f.key}`); assert.equal(new Set(keys).size, keys.length, `${x.id} repeats a field`);
    if (x.start !== 'manager') assert.equal(fieldsOf(x, 'm').length, 0, x.id); if (fieldsOf(x, 'e').length) assert.ok(x.signers.includes('person'), x.id); if (fieldsOf(x, 'd').length) assert.equal(x.signers.at(-1), 'manager', x.id);
    const flat = fieldsOf(x).filter((f) => f.t === 'f').map((f) => f.key); for (const b of x.body) for (const s of [b.text, ...(b.items || [])].filter(Boolean)) for (const [, k] of s.matchAll(/\{([\w-]+)\}/g)) assert.ok(['practice', 'name', 'today', ...flat].includes(k), `${x.id}: {${k}}`);
  }
  for (const o of require('../lib/required').OUTSIDE.filter((x) => x.id !== 'i9')) assert.match(OFFICIAL.find((x) => x.id === o.id).print, /\.gov\/.*\.pdf$/, `${o.id} has no form to print`);
  for (const o of OFFICIAL) assert.match(o.url, /^https:\/\/[^/]*(\.gov|\.state\.[a-z]{2}\.us)(\/|$)/);
});
test('no form asks for what must stay out, and forms with pay are the owner’s', () => {
  for (const x of FORMS) for (const f of fieldsOf(x)) {
    assert.doesNotMatch(f.label, /social security|date of birth|\bage\b|graduat|routing|criminal|salary history|marital/i, `${x.id}: ${f.label}`);
    if (!ownerOnly(x)) assert.doesNotMatch(`${f.label} ${(f.cols || []).join(' ')}`, /\b(pay rate|hourly|salary|wage|starting pay|final pay)\b(?! given)/i, `${x.id}: ${f.label}`);
  }
});
run('sent, read, signed: sealed, kept, and never changed after', async (t) => {
  const { andy } = await two(t); const id = await t.begin(admin, 'safe-workplace', andy); assert.ok((await t.get('/me', staff)).text.includes('Safe workplace agreement'));
  assert.equal((await t.get('/tiles/mine', staff)).json.value, '1'); assert.equal((await t.sign(staff, id, { consent: '' })).status, 400); assert.equal((await t.sign(staff, id, {}, 'Someone Else')).status, 400); assert.equal((await t.sign(admin, id)).status, 400, 'nobody signs for someone with a login');
  assert.equal((await t.post(`/doc/${id}/sign`, staff, { rev: 0, consent: 'yes', typed: staff.name })).status, 400, 'an old page'); assert.equal((await t.sign(staff, id, { strokes: '[[[1,2],[30,40]]]' })).status, 303);
  const d = t.doc(id); assert.equal(d.status, 'done'); assert.match(d.sigs[0].hash, /^[0-9a-f]{64}$/); assert.equal(d.sigs[0].user, 'andy'); assert.ok(d.def.body.length, 'keeps the wording it was signed on');
  assert.ok((await t.get(`/doc/${id}`, staff)).text.includes('Unchanged since it was signed')); for (const a of ['save', 'sign', 'send', 'delete']) assert.equal((await t.post(`/doc/${id}/${a}`, owner, { rev: d.rev })).status, 400, a);
  d.def.body[0].items[0] = 'Something else'; t.store().forms.saveDoc(d); assert.ok((await t.get(`/doc/${id}`, owner)).text.includes('no longer matches'));
  const pdf = await t.get(`/doc/${id}/pdf`, staff); assert.equal(pdf.raw.subarray(0, 5).toString(), '%PDF-');
});
run('pay forms: owner after unlocking, and the person. Office managers never learn they exist', async (t) => {
  const { hana, andy } = await two(t); const id = await t.begin(owner, 'offer', hana); assert.equal((await t.sign(owner, id, OFFER)).status, 303); const dd = await t.begin(staff, 'direct-deposit', andy);
  for (const x of [id, dd]) for (const a of ['', '/print', '/pdf']) { assert.equal((await t.get(`/doc/${x}${a}`, admin)).status, 404); }
  assert.equal((await t.get(`/doc/${id}`, staff)).status, 404); const seen = await pages(t, admin, [`/person/${hana}`, `/person/${andy}`]); assert.doesNotMatch(seen.replace(/>Mona Manager<\/a>[^]*?<\/p><\/div>/g, ''), /Offer letter|Direct deposit|31\.75|W-4|Pay history|Pay forms/, 'her own list may name them'); assert.equal((await t.get('/new?form=offer', admin)).status, 404); assert.equal((await t.get('/blank/offer', admin)).status, 404); assert.equal((await t.post('/new', admin, { form: 'offer', person: hana })).status, 404);
  assert.equal((await t.post(`/person/${andy}/send`, admin, { form: 'direct-deposit' })).status, 404); const lock = (await t.get(`/doc/${id}`, lockedOwner)).text; assert.ok(lock.includes('data-tdc-unlock') && !lock.includes('31.75')); assert.ok((await t.get(`/doc/${id}`, owner)).text.includes('31.75')); assert.ok((await t.get(`/doc/${id}`, other)).text.includes('31.75'), 'the person sees their own');
  assert.ok((await t.get(`/person/${hana}`, owner)).text.includes('Offer letter')); assert.ok((await t.get(`/person/${hana}/zip`, lockedOwner)).text.includes('data-tdc-unlock'));
});
run('medical forms: owner and the person only', async (t) => {
  const { andy, mona } = await two(t); const id = await t.begin(staff, 'accident', andy); await t.sign(staff, id, { 'e.when': '2026-12-01', 'e.time': '9', 'e.where': 'Op 2', 'e.kind': 'Cut or burn', 'e.what': 'Burn on hand' });
  assert.equal((await t.get(`/doc/${id}`, admin)).status, 404); assert.doesNotMatch(await pages(t, admin, [`/person/${andy}`]), /Injury, exposure|Burn on hand/); assert.doesNotMatch((await t.get('/tiles/desk', owner)).text, /Injury/); assert.ok((await t.get('/desk', owner)).text.includes('Injury, exposure')); assert.ok(!(await t.get(`/person/${andy}`, owner)).text.includes('Injury, exposure'), 'only on the medical page'); assert.ok((await t.get(`/person/${andy}/medical`, owner)).text.includes('Injury, exposure'));
  assert.equal((await t.post('/new', admin, { form: 'accident', person: andy })).status, 400); const own = await t.begin(admin, 'accident', mona); assert.equal((await t.get(`/doc/${own}`, admin)).status, 200);
});
run('a concern reaches only who it was sent to', async (t) => {
  const { andy } = await two(t); const id = await t.begin(staff, 'concern', andy, { route: 'admin' }); await t.sign(staff, id, { 'e.what': 'About the owner' }); assert.equal((await t.get(`/doc/${id}`, admin)).status, 200); assert.equal((await t.get(`/doc/${id}`, owner)).status, 404); assert.doesNotMatch(await pages(t, owner, [`/person/${andy}`]), /Concern or problem report<\/a><\/p>\s*<div class="tdc-row-chips"/);
  assert.ok(!t.store().history().some((h) => /Concern/.test(h.label))); const del = await t.post(`/person/${andy}/delete`, owner, { typed: 'Andy Assistant' }); assert.ok(del.text.includes('can’t be deleted')); assert.ok(t.store().people.get(andy));
}, { copies: true });
run('staff can’t reach anyone else’s forms or the office pages', async (t) => {
  const { andy, hana } = await two(t); const id = await t.begin(admin, 'safe-workplace', hana); for (const u of ['/desk', '/required', '/required/list', '/send', '/official', `/doc/${id}`, `/doc/${id}/print`, `/person/${andy}/zip`, '/tiles/none']) assert.equal((await t.get(u, staff)).status, 404, u); assert.equal((await t.get('/tiles/desk', staff)).status, 403);
  assert.equal((await t.post('/new', staff, { form: 'time-off', person: hana })).status, 303); assert.equal(t.store().forms.docs().at(-1).personId, andy, 'always for themself'); assert.equal((await t.post('/new', staff, { form: 'safe-workplace', person: andy })).status, 404); assert.equal((await t.post(`/person/${andy}/send`, staff, { all: 'yes' })).status, 404); assert.equal((await t.post('/settings/copies', admin)).status, 404); assert.equal((await t.get(`/person/${andy}/zip`, admin)).status, 404);
});
run('required forms: who has what, send what’s missing, and mark papers kept elsewhere', async (t) => {
  const { andy } = await two(t); assert.equal((await t.get('/tiles/required', admin)).json.value, '3'); await t.post(`/person/${andy}/send`, owner, { all: 'yes' }); const mine = t.store().forms.docs().filter((d) => d.personId === andy); assert.ok(mine.length >= 5 && mine.some((d) => d.formId === 'direct-deposit')); await t.post(`/person/${andy}/send`, owner, { all: 'yes' }); assert.equal(t.store().forms.docs().filter((d) => d.personId === andy).length, mine.length, 'nobody gets the same form twice');
  assert.equal((await t.post(`/person/${andy}/outside`, admin, { item: 'i9', date: '2026-01-05' })).status, 303); assert.equal((await t.post(`/person/${andy}/outside`, admin, { item: 'w4', date: '2026-01-05' })).status, 404); assert.ok(t.store().people.get(andy).records.i9);
  assert.equal((await t.post('/required/list', admin, { 'who.confidentiality': 'all', 'every.confidentiality': '12', dueDays: '7' })).status, 200); const q = t.store().settings().required; assert.deepEqual(q.confidentiality, { who: 'all', every: 12 }); assert.ok(q['direct-deposit'] && q.w4, 'a manager’s save leaves the owner’s items alone'); assert.ok(!q['safe-workplace']); assert.ok(t.store().settings().kinds.length > 5, 'other settings survive');
  const a = await t.person('Pat Applicant', { status: 'applicant' }); assert.ok(!(await t.get(`/person/${a}`, owner)).text.includes('Required forms <'));
});
run('new people get their forms by themselves when that’s on', async (t) => {
  await t.post('/required/list', owner, { 'who.confidentiality': 'all', 'who.safe-workplace': 'team', autoSend: 'on' }); const a = await t.person('Terry Temp', { temp: 'yes' }); const b = await t.person('Emery Employee'); const of = (id) => t.store().forms.docs().filter((d) => d.personId === id).map((d) => d.formId).sort(); assert.deepEqual(of(a), ['confidentiality']); assert.deepEqual(of(b), ['confidentiality', 'safe-workplace']);
});
run('on paper: print, sign, attach the scan, file', async (t) => {
  await two(t); const id0 = await t.person('Terry Temp', { temp: 'yes' }); const id = await t.begin(admin, 'confidentiality', id0, { paper: 'yes' }); assert.equal(t.doc(id).turn, 'paper'); const file = (o = {}) => t.post(`/doc/${id}/filepaper`, admin, { rev: t.doc(id).rev, signedOn: '2026-01-05', checked: 'yes', ...o }); assert.equal((await file()).status, 400, 'no scan yet');
  assert.equal((await t.post(`/doc/${id}/file`, admin, Buffer.from('<html>'), { type: 'image/jpeg' })).status, 400); assert.equal((await t.post(`/doc/${id}/file`, admin, JPG, { type: 'image/jpeg' })).status, 200); assert.equal((await file()).status, 303); assert.equal(t.doc(id).status, 'done'); assert.ok((await t.get(`/doc/${id}/file/1`, admin)).raw.equals(JPG));
});
run('in person: someone without a login draws a signature beside a manager', async (t) => {
  const id0 = await t.person('Terry Temp', { temp: 'yes' }); const id = await t.begin(admin, 'temp-confidentiality', id0); assert.equal((await t.sign(admin, id, {}, 'Terry Temp')).status, 400, 'needs the drawing'); assert.equal((await t.sign(admin, id, { strokes: '[[[1,2],[30,40]]]' }, 'Terry Temp')).status, 303); const s = t.doc(id).sigs[0]; assert.equal(s.witness, 'mona'); assert.equal(s.user, null);
});
run('staff correct their own phone, address and contacts, and nothing else', async (t) => {
  const { andy } = await two(t); assert.equal((await t.post('/me/edit', staff, { rev: 1, phone: '555-0199', address: '9 New St', en0: 'Ari', name: 'Boss', title: 'Owner', status: 'former', login: 'x' })).status, 303); const x = t.store().people.get(andy); assert.equal(x.phone, '555-0199'); assert.equal(x.emergency[0].name, 'Ari'); assert.deepEqual([x.name, x.title, x.status, x.login], ['Andy Assistant', '', 'active', 'andy']);
  assert.equal((await t.post('/me/edit', staff, { rev: 1, phone: '1' })).status, 400, 'an old page'); assert.equal((await t.post('/me/edit', staff, { rev: 2, phone: '123-45-6789' })).status, 400); const h = (await t.get('/history', admin)).text; assert.ok(h.includes('Changed their own') && !h.includes('555-0199')); assert.equal((await t.get('/me/edit', { user: 'new', name: 'N', roles: 'front' })).status, 404);
});
run('each signed form is copied to the owner’s folder by itself, sorted by kind', async (t) => {
  const { andy } = await two(t); const ok = await t.begin(admin, 'safe-workplace', andy); await t.sign(staff, ok); const dd = await t.begin(staff, 'direct-deposit', andy); await t.sign(staff, dd, { 'e.choice': 'Paper paycheck' });
  const c = await t.begin(staff, 'concern', andy, { route: 'admin' }); await t.sign(staff, c, { 'e.what': 'x' }); await t.sign(admin, c, { 'd.response': 'y' }); const names = () => files(t.out).map((f) => path.relative(t.out, f).split(path.sep).join('/')); assert.equal(names().length, 2, 'concerns are left out'); assert.ok(names().some((n) => /^Assistant, Andy \(....\)\/Personnel file\/\d{4}-\d\d-\d\d Safe workplace agreement .*\.pdf$/.test(n)) && names().some((n) => n.includes('/Pay/')));
  await t.post(`/doc/${ok}/void`, admin, { note: 'Wrong one' }); assert.ok(names().some((n) => n.endsWith('CANCELLED.pdf'))); assert.equal(names().length, 2); fs.rmSync(files(t.out)[0]); assert.equal(t.sweep(), 1); assert.equal(names().length, 2); assert.ok((await t.get('/settings', owner)).text.includes('2 of 2')); assert.ok(!(await t.get('/settings', admin)).text.includes('own folder'));
}, { copies: true });
run('one folder per employee: it follows a new name, and moves under _Archived when they leave', async (t) => {
  const { andy } = await two(t); const twin = await t.person('Andy Assistant'); const id = await t.begin(admin, 'safe-workplace', andy); await t.sign(staff, id); await t.post(`/person/${andy}/zip`, owner); const id2 = await t.begin(admin, 'safe-workplace', twin); await t.sign(admin, id2, { strokes: '[[[1,2],[30,40]]]' }, 'Andy Assistant'); const tops = () => fs.readdirSync(t.out).sort(); const names = () => files(t.out).map((f) => path.relative(t.out, f).split(path.sep).join('/')).sort(); assert.equal(tops().length, 2, 'same name, two folders');
  const edit = async (o) => { const x = t.store().people.get(andy); assert.equal((await t.post(`/person/${andy}/edit`, owner, { rev: x.rev, name: x.name, status: x.status, login: x.login, ...o })).status, 303); }; await edit({ name: 'Andy Q. Newname Jr' }); assert.ok(tops().some((n) => n.startsWith('Newname Jr, Andy Q. (')), tops().join()); assert.equal(names().length, 3);
  await edit({ status: 'former', login: '' }); assert.ok(names().filter((n) => /^_Archived\/Newname Jr, Andy Q. \(....\)\//.test(n)).length === 2, names().join()); assert.equal(tops().length, 2); assert.ok(t.doc(id).archive.files.every((f) => fs.existsSync(path.join(t.out, f)))); assert.equal(t.sweep(), 0); assert.equal(names().length, 3);
  await edit({ status: 'active' }); assert.ok(names().every((n) => !n.startsWith('_Archived/'))); assert.equal(names().length, 3); assert.ok((await t.get(`/doc/${id}`, owner)).text.includes('Unchanged since'));
}, { copies: true });
run('no folder: signing still works, and the copies catch up later', async (t) => { const { andy } = await two(t); fs.rmSync(t.out, { recursive: true }); const id = await t.begin(admin, 'safe-workplace', andy); assert.equal((await t.sign(staff, id)).status, 303); assert.ok((await t.get('/settings', owner)).text.includes('Not connected')); fs.mkdirSync(t.out); assert.equal(t.sweep(), 1); assert.equal(files(t.out).length, 1); }, { copies: true });
/** Names and contents, read the way an unzip program does: from the directory at the end. */
function unzip(b) { const e = b.lastIndexOf(Buffer.from('504b0506', 'hex')); const out = {}; let p = b.readUInt32LE(e + 16); for (let i = 0; i < b.readUInt16LE(e + 10); i++) { const [m, cs, us, n, x, k, off] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt32LE(p + 24), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)]; const name = b.subarray(p + 46, p + 46 + n).toString(); const s = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28); const d = b.subarray(s, s + cs); out[name] = m ? zlib.inflateRawSync(d) : d; assert.equal(out[name].length, us); p += 46 + n + x + k; } return out; }
run('the whole file as a zip, medical and pay included', async (t) => {
  const { andy } = await two(t); const lic = await t.license(owner, andy, { expires: '2028-01-01' }); await t.post(`/license/${lic}/file`, owner, JPG, { type: 'image/jpeg' }); await t.post(`/person/${andy}/license`, owner, { kind: 'hepb', medical: '1', issued: '2026-01-01' });
  const acc = await t.begin(staff, 'accident', andy); await t.sign(staff, acc, { 'e.when': '2026-12-01', 'e.time': '9', 'e.where': 'Op', 'e.kind': 'Other', 'e.what': 'x' }); await t.sign(owner, acc, { 'd.fix': 'z' }); const dd = await t.begin(staff, 'direct-deposit', andy); await t.sign(staff, dd, { 'e.choice': 'Paper paycheck' });
  const z = await t.get(`/person/${andy}/zip`, owner); assert.equal(z.headers['content-type'], 'application/zip'); const f = unzip(z.raw); const n = Object.keys(f).sort(); assert.equal(n.length, 5, n.join()); assert.ok(n.includes('Employee record.pdf') && n.some((x) => x.startsWith('Medical/') && x.includes('Injury')) && n.some((x) => x.startsWith('Pay/'))); assert.ok(f[n.find((x) => x.endsWith('.jpg'))].equals(JPG)); assert.ok(f['Employee record.pdf'].subarray(0, 5).toString() === '%PDF-');
  assert.equal((await t.post(`/person/${andy}/zip`, owner)).status, 303); assert.ok(files(t.out).some((x) => /Whole file .*\.zip$/.test(x)));
}, { copies: true });
run('forms survive a restart and are unreadable on disk', async (t) => { const { andy } = await two(t); const id = await t.begin(staff, 'time-off', andy); await t.sign(staff, id, { 'e.kind': 'Vacation', 'e.from': '2027-01-04', 'e.to': '2027-01-05', 'e.notes': 'Zebra trip' }); for (const f of files(t.dir)) assert.ok(!fs.readFileSync(f).includes('Zebra')); t.reopen(); assert.ok((await t.get(`/doc/${id}`, staff)).text.includes('Unchanged since')); });
