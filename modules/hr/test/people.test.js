'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const { start, WHO, tmp } = require('./helpers'); const { readPeople, createPeople } = require('../lib/people'); const { owner, admin, staff } = WHO;
const P = (login, name, o = {}) => ({ login, name, roles: ['assistant'], on: true, hr: true, ...o });
const run = (name, fn) => test(name, async () => { t0.now = null; const t = await start({ suite: () => t0.now }); try { await fn(t); } finally { await t.close(); } });
const t0 = { now: null }; const use = (people, top = {}) => { t0.now = { at: String(Math.random()), ...readPeople(JSON.stringify({ people, ...top })) }; };

test('people.json: read strictly, kept when half-written, gone when the file is gone', () => {
  const r = readPeople(JSON.stringify({ invite: '/settings/people/invite', people: [P('a', ' A  B '), P('a', 'Twice'), { name: 'No login' }, P('c', 'C', { on: 'yes', ref: 'x', works: 'temp', password: 'zz' })] })); assert.deepEqual(r.people.map((x) => x.login), ['a', 'c']); assert.equal(r.people[0].name, 'A B'); assert.equal(r.people[0].title, 'Dental assistant'); assert.deepEqual([r.people[1].on, r.people[1].ref, r.people[1].temp], [false, null, true]); assert.ok(!JSON.stringify(r).includes('zz'));
  for (const bad of ['https://evil.example/x', '//evil.example', '/m/other', 'javascript:x']) assert.equal(readPeople(JSON.stringify({ people: [], invite: bad })).invite, null, bad); assert.equal(readPeople('{'), null);
  const f = path.join(tmp(), 'people.json'); const get = createPeople(f); assert.equal(get(), null); fs.writeFileSync(f, JSON.stringify({ people: [P('a', 'A')] })); assert.equal(get().people.length, 1); fs.writeFileSync(f, '{"people":[{"lo'); assert.equal(get().people.length, 1); fs.rmSync(f); assert.equal(get(), null); assert.equal(createPeople(null)(), null);
});
run('add records from the suite, or link one with the same name', async (t) => {
  const hana = await t.person('Hana Hygienist'); use([P('hana', 'hana hygienist'), P('terry', 'Terry Temp', { works: 'temp' }), P('off', 'Off Person', { on: false })]); const h = (await t.get('/people', admin)).text; assert.ok(h.includes('Link to the record') && h.includes('Terry Temp') && !h.includes('Off Person'));
  assert.equal((await t.post('/team', staff, { all: 'yes' })).status, 404); assert.equal((await t.post('/team', admin, { login: 'nobody' })).status, 404); assert.equal((await t.post('/team', admin, { all: 'yes' })).status, 303); const all = t.store().people.all(); assert.equal(all.length, 2); assert.equal(t.store().people.get(hana).login, 'hana'); assert.equal(all.find((x) => x.login === 'terry').temp, true); assert.ok(!(await t.get('/people', admin)).text.includes('no record yet'));
});
run('an invite’s login lands on its own record, and never takes over another', async (t) => {
  const a = await t.person('Andy Assistant'); const h = await t.person('Hana Hygienist', { login: 'hana' }); use([P('andy', 'Andy A', { ref: a }), P('mallory', 'M', { ref: h })]); const w = await t.get('/welcome', staff); assert.equal(w.status, 200); assert.ok(w.text.includes('Welcome, Andy')); assert.equal(t.store().people.get(a).login, 'andy'); assert.equal(t.store().people.get(h).login, 'hana');
  assert.equal((await t.post('/me/edit', staff, { rev: t.store().people.get(a).rev, phone: '555-0100', en0: 'Ari', next: 'welcome' })).loc, '/welcome?saved=1'); assert.ok((await t.get('/welcome', { user: 'new', name: 'N', roles: 'front' })).text.includes('isn’t set up yet'));
});
run('Invite shows only when the Dashboard offers it, for people without a login', async (t) => {
  const a = await t.person('Andy Assistant'); const h = await t.person('Hana Hygienist', { login: 'hana' }); use([P('hana', 'Hana')]); assert.ok(!(await t.get(`/person/${a}`, owner)).text.includes('Invite')); use([P('hana', 'Hana')], { invite: '/settings/people/invite' }); const p = (await t.get(`/person/${a}`, owner)).text; assert.ok(p.includes('action="/settings/people/invite"') && p.includes(`name="ref" value="${a}"`)); assert.ok(!(await t.get(`/person/${h}`, owner)).text.includes('>Invite<'));
});
run('says when a login doesn’t match the record', async (t) => {
  const h = await t.person('Hana Hygienist', { login: 'hana' }); const f = await t.person('Fred Former', { login: 'fred', status: 'former' }); const see = async (id, l) => { use(l); return (await t.get(`/person/${id}`, owner)).text; };
  assert.ok((await see(f, [P('fred', 'Fred')])).includes('login still works')); assert.ok(!(await see(f, [P('fred', 'Fred', { on: false })])).includes('login still works')); assert.ok((await see(h, [P('hana', 'H', { hr: false })])).includes('can’t open HR Portal yet')); assert.ok((await see(h, [P('hana', 'H', { on: false })])).includes('turned off'));
});
run('Make their login opens the Dashboard’s own form, and an invited login waits for an OK', async (t) => {
  const a = await t.person('Andy Assistant'); const top = { invite: '/settings/staff/invite', add: '/settings/staff/add-person' }; use([], top); const x = t.store().people.get(a); x.want = 'andya'; t.store().people.save(x); const h = (await t.get(`/person/${a}`, owner)).text; assert.ok(h.includes('action="/settings/staff/add-person"') && h.includes('name="login" value="andya"') && h.includes('Asked for the login') && !h.includes('>Invite<')); assert.ok((await t.get('/admin', admin)).text.includes('is asking for a login'));
  use([P('andya', 'Andy A', { on: false, asking: true, ref: a })], top); assert.ok((await t.get(`/person/${a}`, owner)).text.includes('waits for your OK')); assert.ok((await t.get('/admin', admin)).text.includes('Andy A made a login')); assert.equal(t.store().people.get(a).login || '', ''); assert.equal(readPeople(JSON.stringify({ people: [], add: 'https://evil.example' })).add, null);
});
