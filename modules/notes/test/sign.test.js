'use strict';
// Sign on the note's own provider's tap (dental-office-suite#5, gateway 0.42.0 sign_note).
// Made-up patients only; the fake gateway checks like the real one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp, fakeGateway, makeDraft } = require('./helpers');

const TEXT = 'Tooth 30: O composite. 2 carpules lidocaine 2% with epi 1:100k. Consent given. Tolerated well.';

function withNotes(g) {
  g.notes.push(
    { ProcNoteNum: 500, PatNum: 8133, ProcNum: 902, Note: TEXT, isSigned: 'false' },
    { ProcNoteNum: 501, PatNum: 101, ProcNum: 900, Note: 'Tooth 19: O composite. Tolerated well.', isSigned: 'false' },
  );
  return g;
}
async function linkProviders(t) {
  const r = await t.request('POST', '/settings', { ...t.as.owner, body: { action: 'providers', 'prov.1': 'drsmith', 'prov.2': 'hyg1' } });
  assert.equal(r.status, 200);
}
const hashOf = (html) => (/name="h" value="([0-9a-f]{64})"/.exec(html) || [])[1];

test('sign: the provider reads the note, taps Sign, and Open Dental holds it signed with the line', async () => {
  const g = withNotes(fakeGateway());
  const t = await startApp({ gateway: g });
  try {
    await linkProviders(t);
    let r = await t.request('GET', '/unsigned/902?pat=8133', t.as.doctor);
    assert.equal(r.status, 200);
    assert.match(r.text, /Tooth 30: O composite/);
    assert.match(r.text, /Sign as /);
    const h = hashOf(r.text);
    assert.ok(h);
    assert.equal(g.writes().length, 0, 'reading writes nothing');

    r = await t.request('POST', '/unsigned/902', { ...t.as.doctor, body: { pat: '8133', h, action: 'sign' } });
    assert.equal(r.status, 200, r.text);
    assert.match(r.text, /Signed in Open Dental/);
    assert.match(r.text, /Reviewed and signed by .*signed in as drsmith/);
    const latest = g.notes.filter((n) => n.ProcNum === 902).pop();
    assert.equal(latest.isSigned, 'true');
    assert.ok(g.calls.some((c) => c.path === '/v1/actions/sign_note'));

    // Signed now: no Sign button, and a second tap signs nothing.
    r = await t.request('GET', '/unsigned/902?pat=8133', t.as.doctor);
    assert.doesNotMatch(r.text, /Sign as /);
    assert.match(r.text, /already signed/);
    const before = g.notes.length;
    r = await t.request('POST', '/unsigned/902', { ...t.as.doctor, body: { pat: '8133', h, action: 'sign' } });
    assert.equal(r.status, 403);
    assert.equal(g.notes.length, before);

    // The signing record: who, when, which note, a fingerprint — no note text.
    const sig = JSON.parse(fs.readFileSync(path.join(t.dir, 'signatures.json'), 'utf8'))[0];
    assert.equal(sig.login, 'drsmith');
    assert.equal(sig.procNum, 902);
    assert.equal(sig.shownHash, h);
    assert.ok(!JSON.stringify(sig).includes('composite'), 'no note text kept');
  } finally { await t.close(); }
});

test('sign: refused for another provider, a changed note, assistants, and an unlinked login', async () => {
  const g = withNotes(fakeGateway());
  const t = await startApp({ gateway: g });
  try {
    // Not linked yet: can read, can't sign.
    let r = await t.request('GET', '/unsigned/902?pat=8133', t.as.doctor);
    assert.doesNotMatch(r.text, /Sign as /);
    await linkProviders(t);

    // Another provider (the hygienist is HYG, the note is DOC's).
    r = await t.request('GET', '/unsigned/902?pat=8133', t.as.hygienist);
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.text, /Sign as /);
    assert.match(r.text, /Only the note(&#39;|')s own provider/);
    const h = hashOf((await t.request('GET', '/unsigned/902?pat=8133', t.as.doctor)).text);
    r = await t.request('POST', '/unsigned/902', { ...t.as.hygienist, body: { pat: '8133', h, action: 'sign' } });
    assert.equal(r.status, 403);

    // The note changed after it was shown: nothing signed, the new text is shown.
    g.notes.push({ ProcNoteNum: 502, PatNum: 8133, ProcNum: 902, Note: `${TEXT} Occlusion checked.`, isSigned: 'false' });
    r = await t.request('POST', '/unsigned/902', { ...t.as.doctor, body: { pat: '8133', h, action: 'sign' } });
    assert.equal(r.status, 409);
    assert.match(r.text, /Occlusion checked/);
    assert.ok(!g.notes.some((n) => n.isSigned === 'true'));

    assert.equal((await t.request('GET', '/unsigned/902?pat=8133', t.as.assistant)).status, 403);
    assert.equal((await t.request('GET', '/unsigned/999?pat=8133', t.as.doctor)).status, 404);
    assert.equal(g.writes().length, 0);
  } finally { await t.close(); }
});

test('real Open Dental: Sign works for any patient (first signature checked on 8133, 2026-12-13)', async () => {
  const g = withNotes(fakeGateway({ stage: 'live', fake: false, opendental: 'real' }));
  const t = await startApp({ gateway: g, demoOnly: false, stage: 'live', writePatNums: 'all' });
  try {
    await linkProviders(t);
    let r = await t.request('GET', '/unsigned/900?pat=101', t.as.doctor);
    assert.match(r.text, /Sign as /);
    assert.doesNotMatch(r.text, /test patient/);
    const h = hashOf(r.text);
    r = await t.request('POST', '/unsigned/900', { ...t.as.doctor, body: { pat: '101', h, action: 'sign' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(g.notes.filter((n) => n.isSigned === 'true').length, 1);
  } finally { await t.close(); }
});

test('the Unsigned notes list has a Review link for each note', async () => {
  const t = await startApp({ gateway: withNotes(fakeGateway()) });
  try {
    await linkProviders(t);
    const r = await t.request('GET', '/unsigned', t.as.doctor);
    assert.match(r.text, /href="\/m\/notes\/unsigned\/900\?pat=101"[^>]*>Review</);
  } finally { await t.close(); }
});

test('sign: group notes are signed for every patient (live check on 8133 passed 2026-12-14, #5)', async () => {
  const g = fakeGateway();
  g.procs.push({ ProcNum: 961, ProvNum: 1, PatNum: 101, CodeNum: 9, ProcStatus: 'EC', ProcDate: '2026-11-16', ToothNum: '', Surf: '', Priority: 0, ProcFee: 0 });
  g.notes.push({ ProcNoteNum: 521, PatNum: 101, ProcNum: 961, Note: 'Another group note.', isSigned: 'false' });
  const t = await startApp({ gateway: g, writePatNums: 'all' });
  try {
    await linkProviders(t);
    let r = await t.request('GET', '/unsigned/961?pat=101', t.as.doctor);
    assert.match(r.text, /Sign as /);
    const h = hashOf(r.text);
    r = await t.request('POST', '/unsigned/961', { ...t.as.doctor, body: { pat: '101', h, action: 'sign' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(g.notes.filter((n) => n.ProcNum === 961 && n.isSigned === 'true').length, 1);
  } finally { await t.close(); }
});

test('one-patient pages show the patient number in the title, never the name (DESIGN §5)', async () => {
  const t = await startApp({ gateway: withNotes(fakeGateway()) });
  try {
    await linkProviders(t);
    const pages = [await t.request('GET', '/unsigned/902?pat=8133', t.as.doctor), await t.request('GET', '/?pat=8133', t.as.doctor)];
    const id = await makeDraft(t, { who: t.as.doctor });
    pages.push(await t.request('GET', `/draft/${id}`, t.as.doctor));
    for (const r of pages) {
      const title = r.text.match(/<title>([^<]*)<\/title>/)[1];
      assert.equal(title, 'Pt #8133 · Smart Notes');
    }
  } finally { await t.close(); }
});

test('edit: the provider changes a written note; Open Dental keeps a new version; a stale page is refused', async () => {
  const g = withNotes(fakeGateway());
  const t = await startApp({ gateway: g });
  try {
    await linkProviders(t);
    let r = await t.request('GET', '/unsigned/902?pat=8133', t.as.doctor);
    assert.match(r.text, /href="[^"]*\/edit\/902\?pat=8133"/);
    r = await t.request('GET', '/edit/902?pat=8133', t.as.doctor);
    assert.equal(r.status, 200);
    assert.match(r.text, /Edit note/);
    const h = hashOf(r.text);
    const changed = TEXT.replace('Tolerated well.', 'Tolerated well. Post-op instructions given.');
    r = await t.request('POST', '/edit/902', { ...t.as.doctor, body: { pat: '8133', h, note: changed } });
    assert.equal(r.status, 200, r.text);
    assert.match(r.text, /Saved in Open Dental/);
    assert.equal(g.notes.filter((n) => n.ProcNum === 902).at(-1).Note, changed);
    // The page from before the edit is stale now: nothing is saved over the new text.
    r = await t.request('POST', '/edit/902', { ...t.as.doctor, body: { pat: '8133', h, note: 'something else' } });
    assert.equal(r.status, 409);
    assert.equal(g.notes.filter((n) => n.ProcNum === 902).at(-1).Note, changed);
    // Another provider can't; assistants can't.
    r = await t.request('GET', '/edit/902?pat=8133', t.as.hygienist);
    assert.match(r.text, /Not yours to edit/);
    assert.equal((await t.request('GET', '/edit/902?pat=8133', t.as.assistant)).status, 403);
    // Until the gateway has edit_note, the page says so and nothing changes.
    g.noEditNote = true;
    r = await t.request('GET', '/edit/902?pat=8133', t.as.doctor);
    r = await t.request('POST', '/edit/902', { ...t.as.doctor, body: { pat: '8133', h: hashOf(r.text), note: 'x y z.' } });
    assert.match(r.text, /doesn(&#39;|')t let Smart Notes edit notes yet/);
  } finally { await t.close(); }
});
