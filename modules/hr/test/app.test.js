'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const { start, WHO, JPG } = require('./helpers'); const { MANIFEST } = require('../lib/app');
const { owner, admin, staff, other } = WHO;
const run = (name, fn, o) => test(name, async () => { const t = await start(o); try { await fn(t); } finally { await t.close(); } });
/** Andy (assistant, with a login) and Hana, both on file. */
async function two(t) { return { andy: await t.person('Andy Assistant', { login: 'andy', title: 'Assistant' }), hana: await t.person('Hana Hygienist', { login: 'hana', title: 'Hygienist' }) }; }

run('only signed requests get in; /health is open', async (t) => {
  assert.equal((await t.get('/', owner, { sign: false })).status, 401); const h = await t.get('/health', owner, { sign: false }); assert.equal(h.status, 200); assert.equal(h.json.ok, true);
  assert.equal((await t.get('/', { user: 'x', name: 'X', roles: 'visitor' })).status, 403); assert.equal(MANIFEST.opendental, 'none');
});
run('staff see only their own record', async (t) => {
  const { andy, hana } = await two(t); const lic = await t.license(owner, hana, { number: 'H-123' }); await t.post(`/license/${lic}/file`, owner, JPG, { type: 'image/jpeg' });
  for (const u of ['/expiring', '/history', '/settings', '/person/new', `/person/${hana}`, `/person/${hana}/edit`, `/person/${hana}/license`, `/person/${hana}/delete`, `/license/${lic}`, `/license/${lic}/edit`, `/license/${lic}/file/0`, `/person/${andy}/edit`, `/person/${andy}/medical`, `/person/${andy}/delete`]) { const r = await t.get(u, staff); assert.equal(r.status, 404, u); assert.ok(!r.text.includes('Hana')); }
  for (const u of ['/settings', '/person/new', `/person/${hana}/edit`, `/person/${hana}/license`, `/person/${hana}/delete`, `/license/${lic}/edit`, `/license/${lic}/confirm`, `/license/${lic}/delete`, `/license/${lic}/file`, `/person/${andy}/edit`]) assert.equal((await t.post(u, staff, { name: 'x', typed: 'Hana Hygienist', sure: 'yes', kind: 'cpr' })).status, 404, u);
  assert.equal((await t.get('/tiles/expiring', staff)).status, 403); const me = await t.get('/', staff); assert.equal(me.status, 200); assert.ok(me.text.includes('Hi, Andy')); assert.ok(!me.text.includes('/person/new'));
  assert.ok((await t.get('/me', { user: 'new', name: 'New One', roles: 'front' })).text.includes('isn’t set up yet'));
});
run('the medical part is the owner’s alone, and never on lists, tiles or the manager’s history', async (t) => {
  const { hana } = await two(t); const r = await t.post(`/person/${hana}/license`, owner, { kind: 'hepb', medical: '1', issued: '2026-01-05', note: 'Series done' }); const id = r.loc.split('/').pop();
  await t.post(`/license/${id}/file`, owner, JPG, { type: 'image/jpeg' });
  for (const w of [admin, other, staff]) for (const u of [`/person/${hana}/medical`, `/license/${id}`, `/license/${id}/file/0`, `/license/${id}/edit`, `/person/${hana}/license?medical=1`]) assert.equal((await t.get(u, w)).status, 404, u);
  assert.equal((await t.post(`/person/${hana}/license`, admin, { kind: 'hepb', medical: '1' })).status, 404); assert.equal((await t.post(`/person/${hana}/license`, admin, { kind: 'hepb' })).status, 400);
  for (const w of [admin, other]) for (const u of ['/', '/admin', '/people', '/me', '/history', '/expiring', '/settings', `/person/${hana}`]) assert.ok(!/hepatitis|medical/i.test((await t.get(u, w)).text), `${w.user} ${u}`);
  assert.ok(!/hepatitis/i.test((await t.get(`/person/${hana}`, owner)).text.replace(/Hepatitis B, accident/, ''))); assert.ok(!/hepatitis/i.test((await t.get('/tiles/expiring', owner)).text));
  assert.ok((await t.get(`/person/${hana}/medical`, owner)).text.includes('Series done')); assert.ok(/Hepatitis/.test((await t.get('/history', owner)).text));
});
run('staff add their own; the office confirms or sends it back', async (t) => {
  const { andy } = await two(t); const id = await t.license(staff, andy, { expires: '2026-06-20', number: 'C-9' }); let tile = (await t.get('/tiles/expiring', owner)).json; assert.equal(tile.value, '0');
  assert.deepEqual((await t.post(`/license/${id}/file`, staff, JPG, { type: 'image/jpeg' })).json, { ok: true }); assert.ok((await t.get('/people', admin)).text.includes('1 to check'));
  assert.equal((await t.post(`/license/${id}/confirm`, staff, { rev: 2 })).status, 404);
  assert.equal((await t.post(`/license/${id}/return`, admin, { rev: 2, why: 'Too blurry' })).status, 303); assert.ok((await t.get(`/license/${id}`, staff)).text.includes('Too blurry'));
  await t.post(`/license/${id}/file`, staff, JPG, { type: 'image/jpeg' }); assert.equal((await t.post(`/license/${id}/confirm`, admin, { rev: 3 })).status, 400, 'stale page'); assert.equal((await t.post(`/license/${id}/confirm`, admin, { rev: 4 })).status, 303);
  assert.equal((await t.get(`/license/${id}/edit`, staff)).status, 404); assert.equal((await t.post(`/license/${id}/file`, staff, JPG, { type: 'image/jpeg' })).status, 400);
  tile = (await t.get('/tiles/expiring', admin)).json; assert.equal(tile.value, '1'); assert.equal(tile.items[0].text, 'CPR / BLS: 5 days left'); assert.ok(!JSON.stringify(tile).includes('Andy')); assert.ok((await t.get('/me', staff)).text.includes('Renew your CPR'));
  t.now.at = '2026-06-25T19:00:00Z'; assert.equal((await t.get('/tiles/expiring', admin)).json.status, 'alert');
});
run('an office manager can’t vouch for their own', async (t) => {
  const mona = await t.person('Mona Manager', { login: 'mona' }); const id = await t.license(admin, mona, { expires: '2028-01-01' }); assert.equal(t.store().licenses.get(id).confirmed, null);
  assert.equal((await t.post(`/license/${id}/confirm`, admin, { rev: 1 })).status, 400); assert.equal((await t.post(`/license/${id}/confirm`, owner, { rev: 1 })).status, 303);
  assert.equal((await t.post(`/license/${id}/edit`, admin, { rev: 2, kind: 'cpr', expires: '2030-01-01' })).status, 303); assert.equal(t.store().licenses.get(id).confirmed, null, 'changed dates need checking again');
});
run('uploads: only real JPG, PNG or PDF, up to 10 MB, four each', async (t) => {
  const { hana } = await two(t); const id = await t.license(owner, hana); const up = (b, type = 'image/jpeg') => t.post(`/license/${id}/file`, owner, b, { type });
  assert.equal((await up(Buffer.from('<html><script>alert(1)</script>'))).status, 400); assert.equal((await up(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml')).status, 400); assert.match((await up(Buffer.concat([JPG, Buffer.alloc(10 * 1024 * 1024)]))).json.message, /10 MB/);
  assert.equal((await up(Buffer.from('%PDF-1.4 x'), 'text/html')).status, 200); for (let i = 0; i < 3; i++) assert.equal((await up(JPG)).status, 200); assert.equal((await up(JPG)).status, 400);
  const pdf = await t.get(`/license/${id}/file/0`, owner); assert.equal(pdf.headers['content-type'], 'application/pdf'); assert.match(pdf.headers['content-disposition'], /^attachment/); assert.equal(pdf.headers['x-content-type-options'], 'nosniff'); assert.ok((await t.get(`/license/${id}/file/1`, owner)).raw.equals(JPG));
});
run('forms check what’s typed, and escape it', async (t) => {
  const bad = (b) => t.post('/person/new', owner, { name: 'Pat Sample', status: 'active', ...b });
  for (const b of [{ name: '' }, { start: '2026-02-30' }, { bm: '2' }, { bm: '2', bd: '30' }, { address: 'SSN 123-45-6789' }]) assert.equal((await bad(b)).status, 400, JSON.stringify(b));
  const id = await t.person('<b>Bo</b> "Q"', { login: 'bo' }); const h = (await t.get(`/person/${id}`, owner)).text; assert.ok(!h.includes('<b>Bo')); assert.ok(h.includes('&lt;b&gt;Bo'));
  assert.equal((await bad({ login: 'bo' })).status, 400); assert.equal((await t.post(`/person/${id}/license`, owner, { kind: 'cpr', issued: '2026-02-02', expires: '2026-01-01' })).status, 400); assert.equal((await t.post(`/person/${id}/license`, owner, { kind: 'nope' })).status, 400);
});
run('two people editing: the second is told, nothing is lost', async (t) => {
  const { hana } = await two(t); const f = { name: 'Hana Hygienist', status: 'active', login: 'hana', rev: 1 }; assert.equal((await t.post(`/person/${hana}/edit`, owner, { ...f, title: 'Lead' })).status, 303);
  assert.equal((await t.post(`/person/${hana}/edit`, admin, { ...f, title: 'Other' })).status, 400); assert.equal(t.store().people.get(hana).title, 'Lead');
});
run('history says who, what and which fields, never the contents', async (t) => {
  const { hana } = await two(t); await t.post(`/person/${hana}/edit`, admin, { name: 'Hana Hygienist', status: 'active', login: 'hana', title: 'Hygienist', phone: '555-0177', rev: 1 }); await t.get(`/person/${hana}`, admin); await t.get(`/person/${hana}`, admin);
  const h = (await t.get('/history', owner)).text; assert.ok(h.includes('Changed: Employee record') && h.includes('phone') && h.includes('Mona Manager')); assert.ok(!h.includes('555-0177')); assert.equal(t.store().history().filter((e) => e.what === 'Viewed').length, 1);
});
run('deleting is the owner’s, needs the name, and takes the files along', async (t) => {
  const { hana } = await two(t); const id = await t.license(owner, hana); await t.post(`/license/${id}/file`, owner, JPG, { type: 'image/jpeg' }); const file = t.store().licenses.get(id).files[0].id;
  assert.equal((await t.post(`/person/${hana}/delete`, admin, { typed: 'Hana Hygienist' })).status, 404); assert.equal((await t.post(`/person/${hana}/delete`, owner, { typed: 'Hana' })).status, 400); assert.ok(t.store().people.get(hana));
  assert.equal((await t.post(`/person/${hana}/delete`, owner, { typed: 'hana hygienist' })).status, 303); assert.equal(t.store().people.get(hana), null); assert.throws(() => t.store().readFile(file)); assert.ok((await t.get('/history', owner)).text.includes('Deleted record'));
});
run('the server log has no names, record ids or query strings', async (t) => {
  const { hana } = await two(t); const id = await t.license(owner, hana); await t.get(`/person/${hana}?saved=1&q=Hana`, owner); await t.get(`/license/${id}`, admin); const l = t.logs.join('\n');
  assert.ok(l.includes('/person/:id')); assert.ok(!l.includes(hana) && !l.includes(id) && !l.includes('Hana') && !l.includes('?') && !l.includes('Manager'));
});
run('settings: kinds go on and off, and new ones can be added', async (t) => {
  const { hana } = await two(t); await t.license(owner, hana, { expires: '2026-06-20' }); assert.equal((await t.post('/settings', admin, { kind: 'cpr', on: 'no' })).status, 303); assert.equal((await t.get('/tiles/expiring', admin)).json.value, '0');
  assert.equal((await t.post('/settings', admin, { name: 'Laser certificate' })).status, 303); assert.equal((await t.post('/settings', admin, { name: 'laser certificate' })).status, 400); assert.ok((await t.get(`/person/${hana}/license`, admin)).text.includes('Laser certificate')); assert.equal((await t.post('/settings', admin, { kind: 'hepb', on: 'no' })).status, 404);
});
run('an office manager’s pages never mention pay, except the note not to put it here', async (t) => {
  const { hana } = await two(t); for (const u of ['/', '/admin', '/people', '/me', '/expiring', '/history', '/settings', '/person/new', `/person/${hana}`, `/person/${hana}/edit`, `/person/${hana}/license`]) assert.ok(!/\b(pay|wages?|salary|payroll)\b/i.test((await t.get(u, admin)).text.replace(/No Social Security numbers, birth years, pay or health details here\./, '')), u);
});
run('everything is still there after a restart', async (t) => { const { hana } = await two(t); const id = await t.license(owner, hana, { number: 'K-1' }); t.reopen(); assert.ok((await t.get(`/license/${id}`, owner)).text.includes('K-1')); });
for (const why of ['no-key', 'wrong-key']) run(`${why}: says so, saves nothing`, async (t) => {
  assert.equal((await t.get('/health', owner, { sign: false })).status, 200); const r = await t.get('/admin', owner); assert.equal(r.status, 503); assert.ok(r.text.includes(why === 'no-key' ? 'isn’t ready yet' : 'HR is locked')); assert.equal((await t.post('/person/new', owner, { name: 'Pat' })).status, 503); assert.equal((await t.get('/tiles/expiring', owner)).json.status, 'warn'); assert.equal((await t.get('/manifest.json', owner)).json.id, 'hr');
}, { noStore: why });

test('renewals: the person is told on every page of the suite, once, and only about their own', async () => {
  const t = await start(); try { const a = await t.person('Andy Assistant', { login: 'andy', phone: '555-0100', email: 'andy@example.com' }); const h = await t.person('Hana Hygienist', { login: 'hana' }); const tile = async (w) => JSON.parse((await t.get('/tiles/mine', w)).text); const before = Number((await tile(staff)).value);
    await t.license(admin, a, { number: '1', issued: '2024-07-01', expires: '2026-07-10' }); await t.license(admin, h, { number: '2', issued: '2024-07-01', expires: '2027-07-10' }); const x = await tile(staff); assert.equal(Number(x.value), before + 1); assert.equal(x.status, 'warn'); assert.ok(x.items[0].text.startsWith('Renew your CPR')); assert.equal((await t.get(x.items[0].href, staff)).status, 200); assert.ok(!JSON.stringify(await tile(other)).includes('Renew'));
    const e = (await t.get('/expiring', admin)).text; assert.ok(e.includes('sms:5550100') && e.includes('mailto:andy%40example.com')); await t.post(`/person/${a}/license`, staff, { kind: 'cpr', number: '3', issued: '2026-06-01', expires: '2028-06-01' }); assert.equal(Number((await tile(staff)).value), before, 'quiet while the new one waits to be checked'); assert.ok(!(await t.get('/', staff)).text.includes('Renew your'));
    await t.license(admin, h, { number: '4', kind: 'cpr', issued: '2020-01-01', expires: '2020-02-01' }); assert.equal((await tile(other)).status !== 'alert', true, 'an old one that was replaced doesn’t count');
  } finally { await t.close(); }
});
test('adding a certificate with its file: the entry first, plain answers for the page', async () => {
  const t = await start(); try { const a = await t.person('Andy Assistant', { login: 'andy' }); const u = `/person/${a}/license`; assert.ok((await t.get(u, staff)).text.includes('Choose a PDF or picture')); const bad = await t.post(u, staff, { kind: '', reply: 'json' }); assert.equal(bad.status, 400); assert.equal(JSON.parse(bad.text).ok, false);
    const r = JSON.parse((await t.post(u, staff, { kind: 'cpr', number: '1', reply: 'json' })).text); assert.ok(r.ok && /\/license\/[a-f0-9]{20}$/.test(r.url)); const p = r.url.replace(/^\/m\/hr/, ''); assert.equal((await t.post(`${p}/file`, staff, Buffer.from('%PDF-1.4\nx\n%%EOF'), { type: 'application/pdf' })).status, 200); assert.ok((await t.get(p, staff)).text.includes('Open the PDF'));
  } finally { await t.close(); }
});
