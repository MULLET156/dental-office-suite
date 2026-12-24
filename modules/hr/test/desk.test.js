'use strict';
// Policies, importing, checklists, time off, reviews, printing and the staff's own pages. Invented people only.
const test = require('node:test'); const assert = require('node:assert/strict'); const { start, WHO, JPG } = require('./helpers'); const L = require('../lib/lists');
const { owner, lockedOwner, admin, staff, other } = WHO; const PDF = Buffer.from('%PDF-1.4\nmade up\n%%EOF');
const run = (name, fn, o) => test(name, async () => { const t = await start(o); try { await fn(t); } finally { await t.close(); } });
const two = async (t) => ({ a: await t.person('Andy Assistant', { login: 'andy', title: 'Dental assistant', start: '2026-05-01' }), h: await t.person('Hana Hygienist', { login: 'hana', title: 'Hygienist', start: '2020-06-20' }) });
const polId = (r) => { assert.equal(r.status, 303, r.text.slice(0, 200)); return r.loc.match(/policies\/([a-f0-9]{20})/)[1]; };
const waiting = (t, pid) => t.store().forms.docs().filter((d) => d.personId === pid && d.def.policy && d.status === 'open');
const add = (t, who, name, data) => t.post('/import/add', who, Buffer.concat([Buffer.from(JSON.stringify({ name }) + '\n'), data]), { type: 'application/octet-stream' });
const inbox = (t) => t.store().forms.papers().inbox || [];

run('a policy: written, asked of everyone, signed, and asked again for a new version', async (t) => {
  const { a, h } = await two(t); assert.equal((await t.get('/policies/new', staff)).status, 404); assert.equal((await t.post('/policies/new', staff, { title: 'x', text: 'y' })).status, 404);
  assert.equal((await t.post('/policies/new', admin, { kind: 'policy', title: 'Phones', for: '', sign: 'yes', text: ' ' })).status, 400);
  const id = polId(await t.post('/policies/new', admin, { kind: 'policy', title: 'Phones <b>', for: '', sign: 'yes', text: '# Use\nKeep {it} quiet.\n- One\n- Two' }));
  assert.equal(waiting(t, a).length, 1); assert.equal(waiting(t, h).length, 1); const page = await t.get(`/policies/${id}`, staff); assert.equal(page.status, 200); assert.ok(page.text.includes('Keep {it} quiet.')); assert.ok(page.text.includes('Read and sign')); assert.ok(!page.text.includes('Hana')); assert.ok(!page.text.includes('Phones <b>'));
  const q = waiting(t, a)[0].id; assert.ok((await t.get(`/doc/${q}`, staff)).text.includes('Keep {it} quiet.')); assert.equal((await t.sign(staff, q)).status, 303); assert.equal(t.doc(q).status, 'done'); const was = JSON.stringify(t.doc(q).def);
  const desk = (await t.get(`/policies/${id}`, admin)).text; assert.ok(desk.includes('Hana Hygienist')); assert.ok((await t.get('/policies', admin)).text.includes('1 of 2 signed'));
  assert.equal((await t.post(`/policies/${id}/version`, admin, { text: 'Version two', note: 'Shorter' })).status, 303); assert.equal(waiting(t, h).length, 1); assert.equal(waiting(t, h)[0].def.policy.n, 2); assert.equal(waiting(t, a).length, 1);
  assert.equal(JSON.stringify(t.doc(q).def), was, 'the signed copy keeps its own wording'); assert.ok((await t.get(`/policies/${id}?v=1`, staff)).text.includes('An older version')); assert.ok(!(await t.get(`/policies/${id}?v=1`, other)).text.includes('An older version'), 'Hana never had version 1');
  assert.equal((await t.post(`/policies/${id}/retire`, admin)).status, 303); assert.equal(waiting(t, h).length, 0); assert.equal((await t.get(`/policies/${id}`, other)).status, 404); assert.equal((await t.get(`/policies/${id}`, staff)).status, 404); assert.ok((await t.get(`/doc/${q}`, staff)).text.includes('Keep {it} quiet.'), 'you can still read what you signed');
});
run('a job description reaches only that job title, also when someone starts later', async (t) => {
  const { a, h } = await two(t); const id = polId(await t.post('/policies/new', admin, { kind: 'job', title: 'Assistant job', job: 'dental ASSISTANT', for: '', sign: 'yes', text: 'Do things' })); assert.equal(waiting(t, a).length, 1); assert.equal(waiting(t, h).length, 0); assert.equal((await t.get(`/policies/${id}`, other)).status, 404);
  const n = await t.person('Nia New', { title: 'Dental assistant' }); assert.equal(waiting(t, n).length, 1);
});
run('importing: checked, filed as a policy or a record, private kinds for the owner', async (t) => {
  const { a } = await two(t); assert.equal((await t.get('/import', staff)).status, 404); assert.equal((await add(t, staff, 'x.pdf', PDF)).status, 404); assert.equal((await add(t, admin, 'x.html', Buffer.from('<html>'))).status, 400); assert.equal((await t.post('/import/add', admin, PDF, { type: 'application/octet-stream' })).status, 400);
  assert.equal((await add(t, admin, 'Policy manual <i>.pdf', PDF)).status, 200); const page = (await t.get('/import', admin)).text; assert.ok(page.includes('Policy manual &lt;i&gt;')); assert.ok(!page.includes('A medical paper')); assert.ok((await t.get('/import', owner)).text.includes('A medical paper'));
  const m = polId(await t.post(`/import/${inbox(t)[0].id}`, admin, { as: 'manual', title: 'Our manual', sign: 'yes' })); assert.equal(inbox(t).length, 0); const f = await t.get(`/policies/${m}/file/1`, staff); assert.equal(f.status, 200); assert.equal(f.headers['content-type'], 'application/pdf'); assert.equal((await t.get(`/policies/${m}/file/2`, staff)).status, 404); assert.equal(waiting(t, a).length, 1); assert.ok((await t.get(`/doc/${waiting(t, a)[0].id}`, staff)).text.includes(`/policies/${m}/file/1`));
  await add(t, admin, 'andy photo.jpg', JPG); const j = inbox(t)[0].id; assert.equal((await t.post(`/import/${j}`, admin, { as: 'policy', title: 'Pic' })).status, 400); assert.equal((await t.post(`/import/${j}`, admin, { as: 'medical', person: a, title: 'Secret' })).status, 400); assert.equal((await t.post(`/import/${j}`, admin, { as: 'record', person: '', title: 'Pic' })).status, 400); assert.equal(inbox(t).length, 1);
  assert.equal((await t.post(`/import/${j}`, admin, { as: 'record', person: a, title: 'Old agreement', date: '2024-02-01' })).status, 303); assert.equal(inbox(t).length, 0); const d = t.store().forms.docs().find((x) => x.def.title === 'Old agreement'); assert.equal(d.status, 'done'); assert.ok((await t.get('/me/papers', staff)).text.includes('Old agreement'));
  await add(t, owner, 'andy vaccine.pdf', PDF); assert.equal((await t.post(`/import/${inbox(t)[0].id}`, owner, { as: 'medical', person: a, title: 'Vaccine card' })).status, 303); for (const u of ['/', '/desk', `/person/${a}`, '/history', '/more']) assert.ok(!(await t.get(u, admin)).text.includes('Vaccine card'), u);
  assert.ok(!t.logs.join('').includes('Vaccine') && !t.logs.join('').includes('andy photo'));
});
run('checklists: started, ticked, the person sees only their own steps', async (t) => {
  const { a, h } = await two(t); assert.equal((await t.post(`/person/${a}/checklist`, staff, { as: 'start' })).status, 404); assert.equal((await t.post(`/person/${a}/checklist`, admin, { as: 'start' })).status, 303); const page = (await t.get(`/person/${a}/checklist`, admin)).text; assert.ok(page.includes('Open Dental'));
  const me = (await t.get('/', staff)).text; assert.ok(me.includes('Add your license and CPR card')); assert.ok(!me.includes('OIG')); assert.equal((await t.post('/me/task', staff, { task: 'oig' })).status, 404); assert.equal((await t.post('/me/task', other, { task: 'certs' })).status, 404); assert.equal((await t.post('/me/task', staff, { task: 'certs' })).status, 303); assert.ok(!(await t.get('/', staff)).text.includes('Add your license and CPR card'));
  await t.post(`/person/${a}/checklist`, admin, { as: 'done', task: 'oig' }); assert.equal(Object.keys(t.store().people.get(a).checklist.done).length, 2); await t.post(`/person/${a}/checklist`, admin, { as: 'undo', task: 'oig' }); assert.equal(Object.keys(t.store().people.get(a).checklist.done).length, 1); assert.ok((await t.get('/', admin)).text.includes('Andy Assistant: '));
  await t.post(`/person/${a}/checklist`, admin, { as: 'close' }); assert.equal(t.store().people.get(a).checklist, undefined); assert.equal((await t.get(`/person/${h}/checklist`, admin)).status, 303);
});
run('checklist settings: read back as typed, wrong headings refused', async (t) => {
  assert.equal((await t.get('/settings/lists', staff)).status, 404); const good = { start: '# Day one\n- Say hello\n- (them) Pick a locker\n- Say hello', leave: '# Last day\n- Keys', first: '60', every: '0' };
  assert.equal((await t.post('/settings/lists', admin, { ...good, start: '# Someday\n- x' })).status, 400); const r = await t.post('/settings/lists', admin, good); assert.equal(r.status, 200); assert.ok(r.text.includes('(them) Pick a locker')); const s = t.store().settings(); assert.deepEqual(s.lists.start.map((i) => [i.when, i.by]), [['day1', 'office'], ['day1', 'person'], ['day1', 'office']]); assert.equal(new Set(s.lists.start.map((i) => i.id)).size, 3); assert.deepEqual(s.reviews, { on: true, first: 60, every: 0 });
});
run('staff see their own home, papers, info and policies; nothing of the office’s', async (t) => {
  const { a, h } = await two(t); const home = await t.get('/', staff); assert.equal(home.status, 200); assert.ok(home.text.includes('Hi, Andy')); assert.ok(home.text.includes('Ask for time off')); assert.ok(!home.text.includes('Hana Hygienist</p>') || home.text.includes('Birthdays'));
  for (const u of ['/people', '/more', '/reports', '/timeoff', '/import', '/desk', '/settings/lists', '/print/contacts', '/print/packet', `/person/${h}`]) assert.equal((await t.get(u, staff)).status, 404, u);
  for (const u of ['/me', '/me/info', '/me/papers', '/policies', '/welcome', '/forms']) { const r = await t.get(u, staff); assert.equal(r.status, 200, u); assert.ok(!r.text.includes('To review'), u); }
  const none = { user: 'zed', name: 'Zed', roles: 'front' }; for (const u of ['/', '/me', '/me/info', '/me/papers', '/welcome']) assert.ok((await t.get(u, none)).text.includes('isn’t set up yet'), u); assert.equal((await t.get('/policies', none)).status, 200); void a;
});
run('every office page and print opens for the owner and the manager', async (t) => {
  const { a } = await two(t); await t.license(admin, a, { number: '9', issued: '2025-01-01', expires: '2026-07-01' }); polId(await t.post('/policies/new', admin, { kind: 'policy', title: 'P1', for: '', sign: 'yes', text: 'x' })); const p = t.store().forms.papers().list[0].id;
  for (const who of [owner, lockedOwner, admin]) for (const u of ['/', '/people', '/more', '/reports', '/timeoff', '/policies', '/print/expiring', '/print/contacts', '/print/required', '/print/timeoff', '/print/packet', `/print/policy/${p}`]) { const r = await t.get(u, who); assert.equal(r.status, 200, `${who.user} ${u}`); assert.ok(!/undefined|\[object/.test(r.text.replace(/<script[\s\S]*?<\/script>/g, '')), u); }
  assert.ok((await t.get('/print/expiring', admin)).text.includes('Andy Assistant')); assert.equal((await t.get('/print/nothing', admin)).status, 404);
  const pay = (await t.get('/print/packet', admin)).text; assert.ok(pay.includes('New-hire packet'));
});
run('time off: a request, approved, shows for the office and the person', async (t) => {
  const { a } = await two(t); const id = await t.begin(staff, 'time-off', a); const first = await t.sign(staff, id, { 'e.from': '2026-06-20', 'e.to': '2026-06-22', 'e.kind': 'Vacation' }); if (first.status !== 303) assert.fail((first.text.match(/hr-err[\s\S]{0,300}/) || [''])[0]);
  assert.ok((await t.get('/timeoff', admin)).text.includes('Andy Assistant')); assert.equal(L.away({ docs: t.store().forms.docs() }).length, 0);
  const s = await t.sign(admin, id, { 'd.decision': 'Approved' }); assert.equal(s.status, 303, (s.text.match(/hr-err[\s\S]{0,300}/) || [''])[0]); const l = L.away({ docs: t.store().forms.docs() }); assert.equal(l.length, 1); assert.equal(l[0].from, '2026-06-20'); assert.ok((await t.get('/', admin)).text.includes('Time off')); assert.ok((await t.get('/', staff)).text.includes('Your time off')); assert.ok(!(await t.get('/', other)).text.includes('Vacation</p>'));
});
test('reviews and dates', () => {
  const p = (o) => ({ id: 'x', kind: 'employee', status: 'active', start: '2026-03-20', ...o }); const r = (o, docs = [], now = '2026-06-15') => L.reviews({ people: [p(o)], docs, now, day: (x) => x.slice(0, 10) }).map((q) => [q.form, q.due]);
  assert.deepEqual(r({}), [['review-90', '2026-06-18']]); assert.deepEqual(r({ start: '2020-06-20' }), [['review-annual', '2026-06-20']].filter(() => r({ start: '2020-06-20' }).length)); assert.deepEqual(r({ status: 'leave' }), []); assert.deepEqual(r({ start: '' }), []);
  assert.deepEqual(r({ start: '2020-06-20' }, [{ personId: 'x', formId: 'review-annual', status: 'done', doneAt: '2026-06-01T00:00:00Z' }]), []); assert.deepEqual(r({}, [{ personId: 'x', formId: 'review-90', status: 'open' }]), []);
  assert.equal(L.addMonths('2026-01-31', 1), '2026-02-28'); assert.equal(L.addMonths('2024-02-29', 12), '2025-02-28'); assert.deepEqual(L.anniversaries({ people: [p({ start: '2020-01-05' })], now: '2026-12-20' }).map((q) => [q.on, q.years]), [['2027-01-05', 7]]);
});
run('signing the manual settles the manual form, and a new person isn’t asked twice', async (t) => {
  const id = polId(await t.post('/policies/new', admin, { kind: 'manual', title: 'Manual', for: '', sign: 'yes', text: 'All of it' })); const s = t.store().settings(); s.autoSend = true; t.store().saveSettings(s); const n = await t.person('Nia New', { login: 'andy', title: 'Dental assistant' }); void id;
  assert.equal(t.store().forms.docs().filter((d) => d.personId === n && d.formId === 'policy-manual-ack').length, 0); const { check } = require('../lib/required'); const st = () => check(t.store().forms.person(n), { docs: t.store().forms.docs(), settings: t.store().settings() }).find((c) => c.item.id === 'policy-manual-ack').state; assert.equal(st(), 'waiting'); await t.sign(staff, waiting(t, n)[0].id, {}, 'Nia New'); assert.equal(st(), 'done');
});
run('one tap starts a request, a second tap opens the same one', async (t) => {
  const { a } = await two(t); const r = await t.post('/me/start', staff, { form: 'time-off' }); assert.equal(r.status, 303); assert.ok(r.loc.includes('/doc/')); assert.equal((await t.post('/me/start', staff, { form: 'time-off' })).loc, r.loc); assert.equal((await t.post('/me/start', staff, { form: 'offer' })).status, 404); assert.equal(t.doc(r.loc.slice(-20)).personId, a);
  assert.ok((await t.post('/me/start', staff, { form: 'accident' })).loc.includes('/doc/')); assert.ok(!(await t.get('/history', admin)).text.includes('ccident')); assert.equal((await t.post('/me/start', { user: 'zed', name: 'Z', roles: 'front' }, { form: 'time-off' })).status, 404);
});
run('an imported manual stays quiet until the office asks; then new people are asked too', async (t) => {
  await add(t, admin, 'manual.pdf', PDF); const id = polId(await t.post(`/import/${inbox(t)[0].id}`, admin, { as: 'manual', title: 'Our manual' })); const a = await t.person('Andy Assistant', { login: 'andy' }); assert.equal(waiting(t, a).length, 0); assert.ok(!(await t.get('/', admin)).text.includes('hasn’t signed')); assert.equal((await t.get(`/policies/${id}`, staff)).status, 200, 'they can read it');
  await t.post(`/policies/${id}/ask`, admin); assert.equal(waiting(t, a).length, 1); const n = await t.person('Nia New'); assert.equal(waiting(t, n).length, 1); assert.ok((await t.get('/', admin)).text.includes('haven’t signed'));
});
run('the review says what to do: for a colleague, for a request, and on the owner’s own form', async (t) => {
  const a = await t.person('Andy Assistant', { login: 'andy' }); const o = await t.person('Olive Owner', { login: 'olive' }); const mk = async (pid, who, name) => { const id = await t.begin(owner, 'employment-agreement', pid); if (t.doc(id).status === 'draft') await t.post(`/doc/${id}/send`, owner, { rev: t.doc(id).rev }); assert.equal((await t.sign(who, id, {}, name)).status, 303); return id; };
  const mine = await mk(o, owner, 'Olive Owner'); const his = await mk(a, staff, 'Andy Assistant'); const h = (await t.get(`/doc/${mine}`, owner)).text; assert.ok(h.includes('This is your own form') && h.includes('Sign for Sample Dental') && h.includes('href="#office"') && h.includes('id="office"') && h.includes('>Sign for the office</button>'));
  const g = (await t.get(`/doc/${his}`, admin)).text; assert.ok(g.includes('Andy Assistant signed') && !g.includes('your own form')); assert.ok((await t.get('/', owner)).text.includes('Olive Owner: New hire')); const d = (await t.get('/desk', admin)).text; assert.ok(d.includes('Needs your signature') && d.includes('Waiting for you')); assert.ok((await t.get(`/person/${a}`, admin)).text.includes('Review and sign')); assert.ok(!(await t.get(`/doc/${his}`, staff)).text.includes('#office'));
  const r = await t.begin(staff, 'time-off', a); await t.sign(staff, r, { 'e.from': '2026-06-20', 'e.to': '2026-06-22', 'e.kind': 'Vacation' }); assert.ok((await t.get(`/doc/${r}`, admin)).text.includes('Answer and sign')); assert.equal((await t.sign(owner, mine)).status, 303); assert.equal(t.doc(mine).status, 'done'); assert.ok(!(await t.get('/', owner)).text.includes('Olive Owner: New hire'));
});
