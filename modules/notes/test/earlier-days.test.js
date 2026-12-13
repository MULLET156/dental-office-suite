'use strict';
// Earlier days (0.4.0): go back to yesterday or up to 30 days to write a note after the visit.
// Made-up patients only; "today" in tests is 2026-11-16.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, fakeGateway, fakeClaude, formState } = require('./helpers');

const YESTERDAY = '2026-11-15';
const NOTE = 'Tooth 14: O composite. 2 carpules lidocaine 2% with epi 1:100k. Consent given. Patient tolerated well.';

function withYesterday(g) {
  g.appointments = [
    { AptNum: 61, PatNum: 101, AptDateTime: `${YESTERDAY} 09:00:00`, AptStatus: 'Complete', ProcDescript: 'Comp #14' },
    { AptNum: 62, PatNum: 8133, AptDateTime: `${YESTERDAY} 10:00:00`, AptStatus: 'Complete', ProcDescript: 'Comp #14' },
    { AptNum: 63, PatNum: 8133, AptDateTime: '2026-11-16 10:00:00', AptStatus: 'Scheduled', ProcDescript: 'Comp #30' },
  ];
  g.procs.push(
    { ProcNum: 950, PatNum: 101, CodeNum: 5, ProcStatus: 'C', ProcDate: YESTERDAY, ToothNum: '14', Surf: 'O', Priority: 0, ProcFee: 150 },
    { ProcNum: 951, PatNum: 8133, CodeNum: 5, ProcStatus: 'C', ProcDate: YESTERDAY, ToothNum: '14', Surf: 'O', Priority: 0, ProcFee: 150 },
  );
  return g;
}

test('home: Previous day shows that day\'s patients; days are kept between 30 days ago and today', async () => {
  const t = await startApp({ gateway: withYesterday(fakeGateway()) });
  try {
    let r = await t.request('GET', '/', t.as.doctor);
    assert.match(r.text, /Today(&#39;|')s patients/);
    assert.match(r.text, /href="\/m\/notes\/\?day=2026-11-15#today"[^>]*>.*Previous day/);
    assert.doesNotMatch(r.text, /Next day/, 'no days after today');

    r = await t.request('GET', `/?day=${YESTERDAY}`, t.as.doctor);
    assert.match(r.text, /Patients on Sun, Nov 15/);
    assert.match(r.text, /D\. Applewood/);
    assert.match(r.text, /name="day" value="2026-11-15"/, 'Start note carries the day');
    assert.match(r.text, /Next day/);
    assert.match(r.text, />Today</);

    r = await t.request('GET', '/?day=2027-01-01', t.as.doctor);
    assert.match(r.text, /Today(&#39;|')s patients/, 'a future day shows today');
    r = await t.request('GET', '/?day=2025-01-01', t.as.doctor);
    assert.match(r.text, /Patients on Sat, Oct 17/, 'further back than 30 days stops at 30 days');
    assert.match(r.text, /aria-disabled="true"[^>]*>.*Previous day/);
    r = await t.request('GET', '/?day=not-a-day', t.as.doctor);
    assert.match(r.text, /Today(&#39;|')s patients/);
  } finally { await t.close(); }
});

test('a note for yesterday is drafted from yesterday\'s work and goes on yesterday\'s procedures (demo Open Dental)', async () => {
  const claude = fakeClaude(() => ({ draft: { note_text: NOTE, warnings: [] } }));
  const t = await startApp({ claude, gateway: withYesterday(fakeGateway()) });
  try {
    const r0 = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '101', day: YESTERDAY } });
    assert.equal(r0.status, 303, r0.text);
    const id = r0.location.split('/').pop();
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Note for Sun, Nov 15/);
    assert.match(page.text, /name="proc" value="950" checked/, 'yesterday\'s procedure');
    assert.doesNotMatch(page.text, /name="proc" value="900"/, 'not today\'s');
    // What Claude was given: yesterday's completed work.
    assert.ok(claude.requests.some((q) => JSON.stringify(q).includes('"date":"2026-11-15"') || JSON.stringify(q).includes('2026-11-15')));

    // The home list for yesterday shows the draft; today's doesn't.
    assert.match((await t.request('GET', `/?day=${YESTERDAY}`, t.as.doctor)).text, new RegExp(`/draft/${id}`));

    const f = new URLSearchParams({ version: formState(page.text).version, noteText: NOTE, noteType: 'group', proc: '950', action: 'confirm' });
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: f });
    assert.match(r.location || '', /done/, r.text);
    const w = t.gateway.notes.find((n) => n.PatNum === 101);
    assert.deepEqual(w.ProcNums, [950]);

    // Yesterday's list now says the note is written.
    assert.match((await t.request('GET', `/?day=${YESTERDAY}`, t.as.doctor)).text, /Note written/);
  } finally { await t.close(); }
});

test('real Open Dental: Confirm for an earlier day only for the test patient until tested', async () => {
  const claude = fakeClaude(() => ({ draft: { note_text: NOTE, warnings: [] } }));
  const g = withYesterday(fakeGateway({ stage: 'live', fake: false, opendental: 'real' }));
  const t = await startApp({ claude, gateway: g, demoOnly: false, stage: 'live', writePatNums: 'all' });
  try {
    // Another patient: drafted fine, Confirm refused with a reason, nothing written.
    let r = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '101', day: YESTERDAY } });
    const id = r.location.split('/').pop();
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Earlier day: Confirm not ready yet/);
    r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: new URLSearchParams({ version: formState(page.text).version, noteText: NOTE, noteType: 'group', proc: '950', action: 'confirm' }) });
    assert.doesNotMatch(r.location || '', /done/);
    assert.equal(g.writes().length, 0);

    // The test patient: written on yesterday's procedure.
    r = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '8133', day: YESTERDAY } });
    const id2 = r.location.split('/').pop();
    page = await t.request('GET', `/draft/${id2}`, t.as.doctor);
    assert.doesNotMatch(page.text, /Confirm not ready yet/);
    r = await t.request('POST', `/draft/${id2}`, { ...t.as.doctor, body: new URLSearchParams({ version: formState(page.text).version, noteText: NOTE, noteType: 'group', proc: '951', action: 'confirm' }) });
    assert.match(r.location || '', /done/, r.text);
    assert.deepEqual(g.notes.find((n) => n.PatNum === 8133).ProcNums, [951]);

    // Today's notes are unchanged: any patient.
    r = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '101' } });
    page = await t.request('GET', `/draft/${r.location.split('/').pop()}`, t.as.doctor);
    assert.doesNotMatch(page.text, /Earlier day/);
  } finally { await t.close(); }
});

test('search keeps the day: a patient found on an earlier day gets a note for that day', async () => {
  const claude = fakeClaude(() => ({ draft: { note_text: NOTE, warnings: [] } }));
  const t = await startApp({ claude, gateway: withYesterday(fakeGateway()) });
  try {
    let r = await t.request('GET', `/?day=${YESTERDAY}`, t.as.doctor);
    assert.match(r.text, /name="day" value="2026-11-15"><input type="search"/);
    r = await t.request('GET', `/?day=${YESTERDAY}&q=8133`, t.as.doctor);
    assert.match(r.text, /\?pat=8133&amp;day=2026-11-15/);
    r = await t.request('GET', `/?pat=8133&day=${YESTERDAY}`, t.as.doctor);
    assert.match(r.text, /Note for Sun, Nov 15/);
    assert.match(r.text, /<input type="hidden" name="pat" value="8133"><input type="hidden" name="day" value="2026-11-15">/);
  } finally { await t.close(); }
});
