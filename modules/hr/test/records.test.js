'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const { createVault } = require('../lib/vault'); const { createStore, KINDS } = require('../lib/store'); const L = require('../lib/licenses'); const D = require('../lib/dates'); const { KEY, tmp } = require('./helpers');
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));

test('nothing on disk can be read without the key', () => {
  const dir = tmp(); const s = createStore({ dir, key: KEY });
  s.people.save({ id: s.newId(), name: 'Zelda Sample', phone: '555-0100' }); s.medical.save({ id: s.newId(), note: 'Zelda medical' }); s.saveFile(Buffer.from('Zelda picture')); s.log({ what: 'Added', name: 'Zelda' });
  const all = files(dir); assert.ok(all.length >= 5);
  for (const f of all) { const b = fs.readFileSync(f); assert.ok(!b.includes('Zelda') && !b.includes('555-0100') && !Buffer.from(b.toString('latin1'), 'base64').includes('Zelda'), f); }
});
test('a wrong key opens nothing and changes nothing', () => {
  const dir = tmp(); const s = createStore({ dir, key: KEY }); s.people.save({ id: s.newId(), name: 'A' }); const before = files(dir).map((f) => fs.readFileSync(f).toString('hex')).join();
  assert.throws(() => createStore({ dir, key: crypto.randomBytes(32).toString('hex') }), (e) => e.code === 'WRONG_KEY');
  assert.equal(files(dir).map((f) => fs.readFileSync(f).toString('hex')).join(), before);
  fs.rmSync(path.join(dir, 'key-check.enc')); assert.throws(() => createStore({ dir, key: KEY }), (e) => e.code === 'WRONG_KEY');
});
test('a changed or swapped file is refused', () => {
  const dir = tmp(); const v = createVault(dir, KEY); v.write('a.enc', Buffer.from('one')); v.write('b.enc', Buffer.from('two'));
  fs.copyFileSync(path.join(dir, 'a.enc'), path.join(dir, 'b.enc')); assert.throws(() => v.read('b.enc'));
  const b = fs.readFileSync(path.join(dir, 'a.enc')); b[b.length - 1] ^= 1; fs.writeFileSync(path.join(dir, 'a.enc'), b); assert.throws(() => v.read('a.enc'));
});
test('records and history survive a restart, and a history line cut short by a crash', () => {
  const dir = tmp(); let s = createStore({ dir, key: KEY }); const id = s.newId(); s.people.save({ id, name: 'A' }); s.log({ n: 1 }); s.log({ n: 2 });
  const f = path.join(dir, 'history.log'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').slice(0, -20));
  s = createStore({ dir, key: KEY }); assert.equal(s.people.get(id).name, 'A'); assert.deepEqual(s.history(), [{ n: 1 }]);
  s.log({ n: 3 }); assert.deepEqual(createStore({ dir, key: KEY }).history(), [{ n: 1 }, { n: 3 }]);
});
test('reminder steps: 90, 60, 30, last day, lapsed', () => {
  const at = (d) => L.stage(d, '2026-06-15').step;
  assert.equal(at('2026-09-14'), 'ok'); assert.equal(at('2026-09-13'), 90); assert.equal(at('2026-08-14'), 60); assert.equal(at('2026-07-15'), 30); assert.equal(at('2026-06-15'), 30); assert.equal(at('2026-06-14'), 'lapsed'); assert.equal(at(''), 'none');
  assert.equal(L.words(0), 'Last day is today'); assert.equal(L.words(-1), 'Lapsed yesterday'); assert.equal(L.words(1), '1 day left');
});
test('only confirmed, current, non-medical entries of people who work here count', () => {
  const kindOf = (id) => KINDS.find((k) => k.id === id); const ok = { at: 'x' }; const c = (id, person, kind, expires, confirmed = ok) => ({ id, person, kind, expires, confirmed, added: id });
  const people = [{ id: 'p', status: 'active' }, { id: 'f', status: 'former' }, { id: 'l', status: 'leave' }];
  const licenses = [c('1', 'p', 'cpr', '2026-06-01'), c('2', 'p', 'cpr', '2028-06-01'), c('3', 'p', 'dea', '2026-07-01'), c('4', 'p', 'dea', '2029-07-01', null), c('5', 'f', 'cpr', '2026-06-20'), c('6', 'p', 'ce', '2026-06-20'), c('7', 'p', 'hepb', '2026-06-20'), c('8', 'l', 'cpr', '2026-06-01'), c('9', 'p', 'gone', '2026-06-01')];
  const e = L.expiring({ people, licenses, kindOf, now: '2026-06-15' });
  assert.deepEqual(e.map((x) => x.c.id), ['8', '3']); assert.equal(e[1].renewal, true);
});
test('days follow the office clock, and Feb 29 birthdays work', () => {
  assert.equal(D.today('America/Los_Angeles', new Date('2026-12-24T03:00:00Z')), '2026-12-23');
  assert.equal(D.untilBirthday({ m: 2, d: 29 }, '2027-02-27'), 1); assert.equal(D.untilBirthday({ m: 1, d: 1 }, '2026-12-31'), 1); assert.equal(D.isDay('2026-02-30'), false);
});
