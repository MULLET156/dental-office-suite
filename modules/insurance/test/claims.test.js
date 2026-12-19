'use strict';
// Claims to chase, pre-authorizations and claim help (roadmap #487 items 4-7). Invented data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, fakeGateway, fakeClaude } = require('./helpers');

const HELP = {
  why: 'The insurer needs an x-ray to pay for the crown.',
  fixes: ['resend_with_attachments', 'appeal'],
  attachments: ['xrays', 'narrative'],
  claim_note: 'Fx cusp #30, decay under old filling. X-ray and narrative attached.',
  narrative: 'Tooth #30 had a fractured cusp and decay under an old filling. A crown was needed to restore it.',
  missing: ['date of the fracture'],
};
const draftIdFrom = (html) => (html.match(/action="\/m\/insurance\/draft\/([A-Za-z0-9_-]+)"/) || [])[1];

test('Claims to chase: paid $0, paid short, not paid after 30 days, short by insurer, pre-auths', async (t) => {
  const a = await startApp(t);
  const r = await a.request('GET', '/claims');
  assert.equal(r.status, 200);
  assert.match(r.text, /Paid \$0/);
  assert.match(r.text, /Paid short/);
  assert.match(r.text, /Not paid after 30 days/);
  assert.match(r.text, /\/claims\/901\?patient=101/);
  assert.match(r.text, /\/claims\/902\?patient=102/);
  assert.match(r.text, /\/claims\/903\?patient=103/);
  assert.match(r.text, /Harbor Mutual/); // short-by-insurer table
  assert.match(r.text, /D6010/); // pre-authorization
  assert.match(r.text, /data-kind="claims"[^>]*aria-current="page"/);
});

test('Claims: an older gateway says what to update', async (t) => {
  const gateway = fakeGateway(); gateway.o.claimsReports = false;
  const a = await startApp(t, { gateway });
  const r = await a.request('GET', '/claims');
  assert.equal(r.status, 200);
  assert.match(r.text, /gateway 0\.53/);
});

test('claim help: Claude gets no names; Confirm sets the note (with expect) and reads it back; received claim says Corrected/Replacement', async (t) => {
  const claude = fakeClaude({ record_claim_help: HELP });
  const a = await startApp(t, { claude });
  let r = await a.request('GET', '/claims/901?patient=101');
  assert.equal(r.status, 200);
  assert.match(r.text, /radiograph required/);
  assert.match(r.text, /Explain and draft a narrative/);
  r = await a.request('POST', '/claims/901/help', { body: a.form({ patient: '101' }) });
  assert.equal(r.status, 303);
  const sent = JSON.stringify(claude.calls[0].messages);
  assert.doesNotMatch(sent, /Applewood|Dana/);
  assert.equal(claude.calls[0].tool_choice?.type || 'auto', 'auto');
  r = await a.request('GET', '/claims/901?patient=101');
  assert.match(r.text, /needs an x-ray/);
  assert.match(r.text, /Corrected\/Replacement/);
  assert.doesNotMatch(r.text, /name="resend"/); // received: can't go back to Send Claims
  assert.match(r.text, /date of the fracture/);
  const id = draftIdFrom(r.text);
  assert.ok(id);
  r = await a.request('POST', `/draft/${id}`, { body: a.form({ version: '1', note: 'Fx cusp #30. X-ray attached.', narrative: HELP.narrative, action: 'confirm' }) });
  assert.equal(r.status, 303);
  assert.match(r.location, /\/done\//);
  const w = a.gateway.o.writes.filter((x) => x.tool === 'claim_set_note');
  assert.equal(w.length, 1);
  assert.deepEqual({ note: w[0].args.note, expect: w[0].args.expect, PatNum: w[0].args.PatNum, ClaimNum: w[0].args.ClaimNum }, { note: 'Fx cusp #30. X-ray attached.', expect: '', PatNum: 101, ClaimNum: 901 });
  assert.ok(!a.gateway.o.writes.some((x) => x.tool === 'claim_mark_resend'));
  const done = await a.request('GET', r.location.replace('/m/insurance', ''));
  assert.match(done.text, /Matches/);
  assert.match(done.text, /Back to the claim/);
  const h = await a.request('GET', '/history');
  assert.match(h.text, /claim note/);
  // History and logs hold no note or narrative text
  assert.ok(!a.logs.some((l) => /Fx cusp|fractured/.test(l)));
});

test('claim help: a sent claim with nothing paid can go back to Send Claims; an 80+ character note warns', async (t) => {
  const a = await startApp(t, { claude: fakeClaude({ record_claim_help: { ...HELP, attachments: ['perio_chart'] } }) });
  await a.request('POST', '/claims/902/help', { body: a.form({ patient: '102' }) });
  let r = await a.request('GET', '/claims/902?patient=102');
  assert.match(r.text, /name="resend"/);
  const id = draftIdFrom(r.text);
  const long = 'SRP UR: pockets 5-6 mm with bleeding, bone loss on x-rays; perio chart attached; please reprocess.';
  r = await a.request('POST', `/draft/${id}`, { body: a.form({ version: '1', note: long, narrative: 'x', resend: '1', action: 'confirm' }) });
  assert.match(r.location, /\/done\//);
  assert.equal(a.gateway.o.writes.find((x) => x.tool === 'claim_set_note').args.expect, 'old note');
  assert.ok(a.gateway.o.writes.some((x) => x.tool === 'claim_mark_resend'));
  assert.equal(a.gateway.o.claims.find((c) => c.ClaimNum === 902).ClaimStatus, 'U');
  const done = await a.request('GET', r.location.replace('/m/insurance', ''));
  assert.match(done.text, /first 80/);
  assert.match(done.text, /Send Claims/);
});

test('claim help: the note changed in Open Dental in between → refused, nothing written', async (t) => {
  const a = await startApp(t, { claude: fakeClaude({ record_claim_help: HELP }) });
  await a.request('POST', '/claims/902/help', { body: a.form({ patient: '102' }) });
  let r = await a.request('GET', '/claims/902?patient=102');
  const id = draftIdFrom(r.text);
  a.gateway.o.claims.find((c) => c.ClaimNum === 902).ClaimNote = 'someone else changed it';
  r = await a.request('POST', `/draft/${id}`, { body: a.form({ version: '1', note: 'new', narrative: 'x', action: 'confirm' }) });
  r = await a.request('GET', '/claims/902?patient=102');
  assert.match(r.text, /changed in Open Dental since it was read/);
  assert.equal(a.gateway.o.claims.find((c) => c.ClaimNum === 902).ClaimNote, 'someone else changed it');
  assert.ok(!a.gateway.o.writes.some((x) => x.tool === 'claim_mark_resend'));
});

test('claim help: roles, wrong patient, print, discard', async (t) => {
  const a = await startApp(t, { claude: fakeClaude({ record_claim_help: HELP }) });
  let r = await a.request('POST', '/claims/901/help', { roles: 'doctor', body: a.form({ patient: '101' }) });
  assert.equal(r.status, 403);
  r = await a.request('GET', '/claims/901?patient=102'); // not this patient's claim
  assert.equal(r.status, 404);
  r = await a.request('GET', '/claims/901?patient=101', { roles: 'doctor' });
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /Explain and draft a narrative/);
  await a.request('POST', '/claims/901/help', { body: a.form({ patient: '101' }) });
  r = await a.request('GET', '/claims/901?patient=101');
  const id = draftIdFrom(r.text);
  const pr = await a.request('GET', `/claims/901/narrative?patient=101&draft=${id}`);
  assert.equal(pr.status, 200);
  assert.match(pr.text, /fractured cusp/);
  r = await a.request('POST', `/draft/${id}`, { body: a.form({ version: '1', action: 'discard' }) });
  assert.equal(r.status, 303);
  assert.match(r.location, /\/claims\/901\?patient=101/);
  assert.equal(a.gateway.o.writes.length, 0);
});

test('real Open Dental: claim notes save for any patient (live test passed on 8133, #513)', async (t) => {
  const gateway = fakeGateway(); gateway.o.health = { ...gateway.o.health, opendental: 'real' };
  const a = await startApp(t, { gateway, demoOnly: false, writePatNums: 'all', claude: fakeClaude({ record_claim_help: HELP }) });
  await a.request('POST', '/claims/901/help', { body: a.form({ patient: '101' }) });
  let r = await a.request('GET', '/claims/901?patient=101');
  const id = draftIdFrom(r.text);
  r = await a.request('POST', `/draft/${id}`, { body: a.form({ version: '1', note: 'x', narrative: 'y', action: 'confirm' }) });
  assert.match(r.location, /\/done\//);
  assert.equal(a.gateway.o.writes.filter((w) => w.tool === 'claim_set_note').length, 1);
});

test('Claims: prepay plans (Settings) are folded away, not in the lists to chase; remarks read as words', async (t) => {
  const gateway = fakeGateway();
  gateway.o.claims.push({ ClaimNum: 904, PatNum: 104, LName: 'Cedar', FName: 'Jo', CarrierName: 'Prepay Example Plan', ClaimType: 'P', ClaimStatus: 'R', DateService: '2026-10-09', DateSent: '2026-10-10', DateReceived: '2026-10-30', ClaimNote: '', ReasonUnderPaid: '', CorrectionType: 'Original', AttachedFlags: '', Attachments: 0,
    procs: [{ ProcNum: 604, ProcCode: 'D1110', Descript: 'prophylaxis - adult', ToothNum: '', Surf: '', FeeBilled: 131, InsPayEst: 131, InsPayAmt: 0, WriteOff: 0, Remarks: '', ProcNote: '', GroupNote: '', PrevSameCode: '', LastPerioChart: '', LastBWX: '', LastFMX: '', LastPANO: '' }] });
  const a = await startApp(t, { gateway });
  a.store.saveSettings({ ...a.store.getSettings(), prepayCarriers: 'Prepay Example' });
  const r = await a.request('GET', '/claims');
  const chase = r.text.split('Prepay plans · paid to the patient')[0];
  assert.doesNotMatch(chase, /\/claims\/904/);
  assert.match(r.text, /<details class="ins-prepay">[\s\S]*\/claims\/904\?patient=104/);
  assert.doesNotMatch(r.text, /Prepay Example Plan<\/span>[^<]*<\/strong>/); // not in Short by insurer either
  assert.doesNotMatch(r.text.split('Short by insurer')[1].split('</table>')[0], /Prepay Example/);
  assert.match(r.text, /1 insurer remark/);
});
