'use strict';
// The whole module with a fake gateway and a fake Claude. Invented data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp, fakeGateway, fakeClaude } = require('./helpers');

const PHOTO = Buffer.from('not really a jpeg, invented test bytes').toString('base64');
const CARD_ANSWER = {
  carrier: 'Example Dental PPO', payer_id: '99001', group_number: 'FAKE-100', group_name: 'Coastal Schools', member_id: 'NEW555',
  subscriber_name: 'DANA APPLEWOOD', plan_type: 'PPO', phone: '800-555-0100', claims_address: 'PO Box 1', unclear: ['member id'], is_dental: true,
};
const BOOKLET_ANSWER = {
  carrier: 'Example Dental PPO', benefit_year: 'calendar', annual_max: 2000, deductible_individual: 50, deductible_family: null,
  coverage: [{ category: 'preventive', percent: 100 }, { category: 'restorative', percent: 80 }, { category: 'crowns', percent: 60 }, { category: 'endo', percent: 80 }],
  frequencies: [{ item: 'bitewings', count: 1, per: '12_months', text: 'Bitewings once in any 12 months' }, { item: 'pano', count: 1, per: 'n_years', n: 5, text: 'Panoramic once every 5 years' }],
  waiting_periods: [{ category: 'crowns', months: 12 }], missing_tooth_clause: true, downgrades: 'Posterior composites paid as amalgam',
  plain_summary: ['Your plan pays up to $2,000 a year.', 'Cleanings are covered in full.'],
};
const EOB_ANSWER = {
  carrier: 'Example Dental PPO', claim_number: 'C-1', lines: [{ date: '2026-11-01', code: 'D2740', tooth: '30', billed: 1200, allowed: 1000, paid: 500, patient_owes: 500, reason_codes: ['45'] }],
  total_paid: 500, total_patient_owes: 500, reasons: [{ code: '45', plain: 'The fee is above what the plan allows; the office writes off the difference.' }], plain_summary: ['Insurance paid half the crown.'],
};

const draftIdFrom = (url) => url.split('/').pop();

test('health, signature, manifest', async (t) => {
  const a = await startApp(t);
  const h = await fetch(`http://127.0.0.1:${a.port}/health`).then((r) => r.json());
  assert.deepEqual({ ok: h.ok, contract: h.contract }, { ok: true, contract: 1 });
  const unsigned = await fetch(`http://127.0.0.1:${a.port}/`);
  assert.equal(unsigned.status, 401);
  const m = JSON.parse((await a.request('GET', '/manifest.json', { user: 'dashboard', roles: 'system' })).text);
  assert.equal(m.id, 'insurance');
  assert.equal(m.opendental, 'write');
  assert.deepEqual(m.uses, ['ai', 'flex']);
  assert.equal(m.contract, 1);
  assert.ok(m.tiles.some((x) => x.id === 'verify'));
  assert.ok(!m.roles.includes('assistant'));
});

test('roles: assistants are kept out; doctors view and print but cannot read cards', async (t) => {
  const a = await startApp(t);
  assert.equal((await a.request('GET', '/patient/101', { roles: 'assistant' })).status, 403);
  assert.equal((await a.request('GET', '/patient/101', { roles: 'doctor' })).status, 200);
  assert.equal((await a.request('GET', '/patient/101/print', { roles: 'hygienist' })).status, 200);
  assert.equal((await a.request('GET', '/patient/101/read?kind=card', { roles: 'doctor' })).status, 403);
  assert.equal((await a.request('POST', '/patient/101/read', { roles: 'doctor', body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } })).status, 403);
  assert.equal((await a.request('GET', '/settings', { roles: 'front' })).status, 403);
  assert.equal((await a.request('GET', '/settings', { roles: 'admin' })).status, 200);
});

test('breakdown (full reports): maximum, deductible, coverage, limits, estimate for planned work', async (t) => {
  const a = await startApp(t);
  const r = await a.request('GET', '/patient/101', { roles: 'doctor' });
  assert.equal(r.status, 200);
  assert.match(r.text, /Example Dental PPO/);
  // DESIGN §5 Names (#143): the tab title has the Open Dental number, never the name.
  assert.match(r.text, /<title>Pt #101 · Insurance<\/title>/);
  assert.doesNotMatch(/<title>[^<]*/.exec(r.text)[0], /Applewood|Dana/);
  // Benefits left, shared design: $1,100 of $1,500 (1500 max − 400 used), green (at or above $500).
  assert.match(r.text, /class="tdc-benefits" data-status="ok"[\s\S]*?\$1,100<\/span> of \$1,500 left/);
  assert.match(r.text, /--tdc-pct:73\.3%/);
  assert.match(r.text, /not a live check with the insurer/);
  assert.match(r.text, /\$50\.00 of \$50\.00/); // deductible met
  assert.match(r.text, /Crowns<\/th><td class="ins-mono">50%/);
  assert.match(r.text, /used by 2 patients/);
  // Crown: 50% of 1200 = 600 insurance, 600 patient. Prophy: 100% preventive.
  assert.match(r.text, /D2740[\s\S]*?\$600\.00[\s\S]*?\$600\.00/);
});

test('breakdown (only the old reports): partial, says so, no crash', async (t) => {
  const a = await startApp(t, { gateway: fakeGateway({ level: 'basic' }) });
  const r = await a.request('GET', '/patient/101', { roles: 'front' });
  assert.equal(r.status, 200);
  assert.match(r.text, /Partial breakdown/);
  assert.match(r.text, /\$1,100<\/span> of \$1,500 left/);
  assert.match(r.text, /not known/); // no coverage % yet
});

test('patient sheet: one page, ends with the exact notice, nothing stored', async (t) => {
  const a = await startApp(t);
  const r = await a.request('GET', '/patient/101/print', { roles: 'doctor' });
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('This sheet is for reference only. It is an estimate based on the information we have, not a guarantee of payment. Please contact your insurance company to confirm your benefits.'));
  assert.match(r.text, /\/shared\/logo-horizontal\.png/);
  // DESIGN §5 Back inside a module: a page title the shell can put "‹ Back" in, and no Back of its own.
  assert.match(r.text, /<header class="tdc-pagehead ins-noprint"><h2>/);
  assert.doesNotMatch(r.text, />Back<\/a>/);
  // Planned treatment: what insurance pays and what the patient pays, each estimated (crown 1200 at 50%, cleaning 100 at 100%).
  assert.match(r.text, /<th>Insurance pays \(estimate\)<\/th><th>Your part \(estimate\)<\/th>/);
  assert.match(r.text, /<tfoot><tr><th>Total<\/th><td class="ins-mono">\$1,300\.00<\/td><td class="ins-mono">\$700\.00<\/td><td class="ins-mono">\$600\.00<\/td>/);
  assert.deepEqual(fs.readdirSync(a.dir).filter((f) => !f.endsWith('.json')), []);
});

test('card: read → check → Confirm updates the existing coverage, writes a commlog, reads back; photo never stored', async (t) => {
  const claude = fakeClaude({ record_card: CARD_ANSWER });
  const a = await startApp(t, { claude });
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } });
  assert.equal(r.status, 200, r.text);
  const { url, html } = JSON.parse(r.text);
  assert.match(html, /NEW555/);
  assert.match(html, /Different/); // member ID differs from FAKE101
  // Claude got the photo, and NO Open Dental tools: just the record tool.
  assert.equal(claude.calls.length, 1);
  assert.deepEqual(claude.calls[0].tools.map((x) => x.name), ['record_card']);
  assert.equal(claude.calls[0].messages[0].content[0].type, 'image');
  // The photo is nowhere on disk and not in the logs.
  const disk = fs.readdirSync(a.dir).map((f) => fs.readFileSync(path.join(a.dir, f), 'utf8')).join('\n');
  assert.ok(!disk.includes(PHOTO));
  assert.ok(!a.logs.join('\n').includes(PHOTO));

  const id = draftIdFrom(url);
  const draft = a.store.getDraft(id);
  assert.equal(draft.coverage.action, 'update');
  assert.equal(draft.plan.choice, 'existing');
  // Real Open Dental and patient 101: refused (writes go to 8133 only).
  a.app.state.openDental = 'real';
  let c = await a.request('POST', `/draft/${id}`, { body: a.form({ version: draft.version, action: 'confirm', plan: '1' }) });
  assert.equal(c.status, 303);
  assert.equal(a.gateway.o.writes.length, 0);
  assert.match((await a.request('GET', `/draft/${id}`)).text, /test patient/);
  // Demo: allowed.
  a.app.state.openDental = 'demo';
  const v = a.store.getDraft(id).version;
  c = await a.request('POST', `/draft/${id}`, { body: a.form({ version: v, action: 'confirm', plan: '1', ordinal: '1', relationship: '0', subscriber: '', memberId: 'NEW555', carrier: 'Example Dental PPO', groupNumber: 'FAKE-100' }) });
  assert.equal(c.status, 303);
  assert.match(c.location, /\/done\//);
  assert.deepEqual(a.gateway.o.writes.map((w) => w.tool), ['od_ins_update_coverage', 'od_add_commlog', 'od_ins_mark_verified']);
  assert.deepEqual(a.gateway.o.insverify.map((v) => [v.PatPlanNum, v.kind]), [[21, 'enrollment']]);
  // Only what changed, with what Open Dental showed for it (opendental-claude#56).
  assert.deepEqual(a.gateway.o.writes[0].args.changes, { subscriber_id: 'NEW555' });
  assert.deepEqual(a.gateway.o.writes[0].args.expect, { subscriber_id: 'FAKE101' });
  assert.equal(a.gateway.o.subs.find((s) => s.InsSubNum === 11).SubscriberID, 'NEW555');
  const done = await a.request('GET', c.location.replace('/m/insurance', ''));
  assert.match(done.text, /Saved and checked/);
  assert.equal(a.store.getDraft(id), null);
  // History: who and what, no member ID, no names.
  const hist = fs.readFileSync(path.join(a.dir, 'history.json'), 'utf8');
  assert.ok(!hist.includes('NEW555') && !hist.includes('Applewood'));
  assert.match(hist, /"result": "written"/);
});

test('card for a patient with no insurance: new plan + add coverage; a retry never writes twice', async (t) => {
  const claude = fakeClaude({ record_card: { ...CARD_ANSWER, carrier: 'Brand New Dental', group_number: 'NEW-1', payer_id: '11111' } });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const r = await a.request('POST', '/patient/103/read', { body: { kind: 'card', mediaType: 'image/png', base64: PHOTO } });
  const id = draftIdFrom(JSON.parse(r.text).url);
  let d = a.store.getDraft(id);
  assert.equal(d.plan.choice, 'new');
  assert.equal(d.coverage.action, 'add');
  g.o.failNextWrite = 'od_add_commlog'; // fails after the plan and coverage were written
  let c = await a.request('POST', `/draft/${id}`, { body: a.form({ version: d.version, action: 'confirm', plan: 'new', coverage: 'add', ordinal: '1', relationship: '0' }) });
  assert.match(c.location, /\/draft\//);
  assert.deepEqual(g.o.writes.map((w) => w.tool), ['od_ins_create_plan', 'od_ins_add_coverage']);
  assert.equal(g.o.writes[1].args.relationship, 'Self');
  d = a.store.getDraft(id);
  assert.ok(d.steps.planNum && d.steps.coverage);
  c = await a.request('POST', `/draft/${id}`, { body: a.form({ version: d.version, action: 'confirm' }) });
  assert.match(c.location, /\/done\//);
  assert.deepEqual(g.o.writes.map((w) => w.tool), ['od_ins_create_plan', 'od_ins_add_coverage', 'od_add_commlog', 'od_ins_mark_verified']);
  assert.equal(g.o.patplans.filter((pp) => pp.PatNum === 103).length, 1);
});

test('booklet: differences flagged, shared plan needs a tick, Confirm updates only ticked lines and reads back', async (t) => {
  const claude = fakeClaude({ record_benefits: BOOKLET_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'booklet', text: 'Invented plan summary text.' } });
  assert.equal(r.status, 200, r.text);
  const { url, html } = JSON.parse(r.text);
  assert.match(html, /used by 2 patients/);
  assert.match(html, /Annual maximum/);
  assert.match(html, /\$1,500/); // before
  assert.match(html, /\$2,000/); // after
  const id = draftIdFrom(url);
  const d = a.store.getDraft(id);
  const keys = d.differences.filter((x) => x.change).map((x) => x.key).sort();
  assert.deepEqual(keys, ['annualMax', 'cov:crowns', 'cov:endo', 'freq:D0274', 'freq:D0330']);
  assert.ok(d.differences.find((x) => x.key === 'deductible').same);
  // Without the "all 2 patients" tick: refused, nothing written.
  let c = await a.request('POST', `/draft/${id}`, { body: `version=${d.version}&action=confirm&sel=annualMax&sel=cov%3Acrowns` });
  assert.equal(g.o.writes.length, 0);
  assert.match((await a.request('GET', `/draft/${id}`)).text, /used by 2 patients/);
  const v = a.store.getDraft(id).version;
  c = await a.request('POST', `/draft/${id}`, { body: `version=${v}&action=confirm&sel=annualMax&sel=cov%3Acrowns&sharedOk=1` });
  assert.match(c.location, /\/done\//);
  assert.deepEqual(g.o.writes.map((w) => w.tool), ['od_ins_set_benefits', 'od_add_commlog', 'od_ins_mark_verified']);
  assert.equal(g.o.writes[0].args.changes.length, 2); // one call for the plan
  assert.deepEqual(g.o.insverify.map((v) => [v.PatPlanNum, v.kind]), [[21, 'benefits']]);
  assert.deepEqual(g.o.writes[0].args.changes[0], { benefit_num: 1000, set: { monetary_amt: 2000 }, expect: { monetary_amt: 1500 } });
  assert.equal(g.o.benefits.find((b) => b.PlanNum === 1 && b.BenefitType === 1 && b.CovCatNum === 7).Percent, 60);
  assert.match(g.o.commlogs[0].Note, /^Benefits verified 11\/16\/2026 by Jo Front/);
  assert.match(g.o.commlogs[0].Note, /Waiting period: Crowns: 12 months/);
  const done = await a.request('GET', c.location.replace('/m/insurance', ''));
  assert.match(done.text, /Saved and checked/);
});

test('booklet: Open Dental changed in between → refused, nothing more written', async (t) => {
  const claude = fakeClaude({ record_benefits: BOOKLET_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url } = JSON.parse((await a.request('POST', '/patient/8133/read', { body: { kind: 'booklet', text: 'Invented.' } })).text);
  const id = draftIdFrom(url);
  g.o.benefits.find((b) => b.PlanNum === 2 && b.MonetaryAmt === 1000).MonetaryAmt = 1250; // someone edited it in Open Dental
  const d = a.store.getDraft(id);
  const c = await a.request('POST', `/draft/${id}`, { body: `version=${d.version}&action=confirm&sel=annualMax` });
  assert.match(c.location, /\/draft\//);
  assert.equal(g.o.commlogs.length, 0);
  assert.match((await a.request('GET', `/draft/${id}`)).text, /changed since this was read/);
});

test('EOB: plain-language summary, Confirm adds one commlog', async (t) => {
  const claude = fakeClaude({ record_eob: EOB_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const fileB64 = Buffer.from('%PDF-1.4 invented').toString('base64');
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'eob', mediaType: 'application/pdf', base64: fileB64 } });
  const { url, html } = JSON.parse(r.text);
  assert.match(html, /writes off the difference/);
  assert.equal(claude.calls[0].messages[0].content[0].type, 'document');
  const id = draftIdFrom(url);
  const c = await a.request('POST', `/draft/${id}`, { body: `version=${a.store.getDraft(id).version}&action=confirm` });
  assert.match(c.location, /\/done\//);
  assert.equal(g.o.commlogs.length, 1);
  assert.match(g.o.commlogs[0].Note, /Insurance paid \$500\.00; patient owes \$500\.00/);
});

test('no Connector write tools yet: Confirm explains and writes nothing', async (t) => {
  const claude = fakeClaude({ record_eob: EOB_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g, writeTools: false });
  const { url, html } = JSON.parse((await a.request('POST', '/patient/101/read', { body: { kind: 'eob', text: 'Invented EOB' } })).text);
  assert.match(html, /Saving waits for the Connector/);
  const id = draftIdFrom(url);
  const c = await a.request('POST', `/draft/${id}`, { body: `version=${a.store.getDraft(id).version}&action=confirm` });
  assert.match(c.location, /\/draft\//);
  assert.equal(g.o.commlogs.length, 0);
  assert.match((await a.request('GET', `/draft/${id}`)).text, /waits for the Connector/);
});

test('Mark benefits verified: commlog, and the tile stops listing the patient', async (t) => {
  const g = fakeGateway();
  const a = await startApp(t, { gateway: g });
  let tile = JSON.parse((await a.request('GET', '/tiles/verify')).text);
  // #433: "Tomorrow: 0 of 2 verified by Flex · 2 need a look" (103 has no insurance on file: also a look).
  assert.equal(tile.title, 'Insurance for Tuesday');
  assert.equal(tile.status, 'warn');
  assert.equal(tile.value, '2');
  assert.equal(tile.label, 'need a look · 0 of 2 verified by Flex');
  assert.match(tile.items[0].text, /never verified/);
  assert.match(tile.items[1].text, /no insurance on file/);
  const c = await a.request('POST', '/patient/101/verify', { body: a.form({ note: 'Spoke to the plan' }) });
  assert.match(c.location, /\/done\//);
  assert.match(g.o.commlogs[0].Note, /^Benefits verified 11\/16\/2026 by Jo Front \(TDC Insurance\): Spoke to the plan/);
  tile = JSON.parse((await a.request('GET', '/tiles/verify')).text);
  assert.equal(tile.value, '1'); // only 103, no insurance on file
  assert.equal(tile.label, 'need a look · 1 of 2 verified by Flex');
  const page = await a.request('GET', '/patient/101');
  assert.match(page.text, /<span class="tdc-chip" data-status="ok">Verified [A-Z][a-z]{2} \d{1,2}, \d{4}<\/span>/); // set here, so not "by Flex"
});

test('a stale form (someone else saved) is refused', async (t) => {
  const claude = fakeClaude({ record_eob: EOB_ANSWER });
  const a = await startApp(t, { claude });
  const { url } = JSON.parse((await a.request('POST', '/patient/101/read', { body: { kind: 'eob', text: 'x' } })).text);
  const id = draftIdFrom(url);
  const c = await a.request('POST', `/draft/${id}`, { body: 'version=999&action=confirm' });
  assert.match(c.location, /\/draft\//);
  assert.equal(a.gateway.o.commlogs.length, 0);
});

test('TDC_DEMO_ONLY and a real gateway: patient pages pause; logs hold no names or bodies', async (t) => {
  const a = await startApp(t, { gateway: fakeGateway({ opendental: 'real' }), demoOnly: true });
  const r = await a.request('GET', '/patient/101');
  assert.equal(r.status, 503);
  assert.match(r.text, /real Open Dental/);
  const all = a.logs.join('\n');
  assert.ok(!all.includes('Applewood'));
  assert.ok(!all.includes('q='));
});

test('uploads are checked before anything goes to Claude', async (t) => {
  const claude = fakeClaude({ record_card: CARD_ANSWER });
  const a = await startApp(t, { claude });
  const bad = await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'application/zip', base64: PHOTO } });
  assert.equal(bad.status, 422);
  const empty = await a.request('POST', '/patient/101/read', { body: { kind: 'card' } });
  assert.equal(empty.status, 422);
  assert.equal(claude.calls.length, 0);
});

test('Mark benefits verified also sets Open Dental\'s verification date; without that tool, the commlog alone', async (t) => {
  const g = fakeGateway();
  const a = await startApp(t, { gateway: g });
  await a.request('POST', '/patient/101/verify', { body: a.form({ note: '' }) });
  assert.deepEqual(g.o.insverify.map((v) => [v.PatPlanNum, v.kind]), [[21, 'benefits']]);

  const g2 = fakeGateway();
  const without = () => g2.buildInsuranceTools().filter((x) => x.name !== 'od_ins_mark_verified');
  const a2 = await startApp(t, { gateway: { ...g2, buildInsuranceTools: without } });
  const c = await a2.request('POST', '/patient/101/verify', { body: a2.form({ note: '' }) });
  assert.match(c.location, /\/done\//);
  assert.equal(g2.o.commlogs.length, 1);
  assert.equal(g2.o.insverify.length, 0);
});

test('frequency rules are compared by what they mean, not how Open Dental stores them', () => {
  const { freqMeaning, compareBooklet } = require('../lib/compare');
  assert.equal(freqMeaning({ Quantity: 12, QuantityQualifier: 5, TimePeriod: 0 }), freqMeaning({ Quantity: 1, QuantityQualifier: 1, TimePeriod: 5 }));
  assert.equal(freqMeaning({ Quantity: 5, QuantityQualifier: 4 }), freqMeaning({ Quantity: 60, QuantityQualifier: 5 }));
  assert.notEqual(freqMeaning({ Quantity: 1, QuantityQualifier: 1, TimePeriod: 2 }), freqMeaning({ Quantity: 1, QuantityQualifier: 1, TimePeriod: 5 }));
  const plan = { benefits: [{ BenefitNum: 1, PlanNum: 1, PatPlanNum: 0, BenefitType: 5, ProcCode: 'D0274', Quantity: 12, QuantityQualifier: 5, TimePeriod: 0 }] };
  const doc = { annualMax: null, deductibleIndividual: null, deductibleFamily: null, coverage: [], waitingPeriods: [], missingToothClause: null, downgrades: '', benefitYear: 'calendar',
    frequencies: [{ item: 'bitewings', code: 'D0274', count: 1, per: '12_months', n: null, text: 'once in 12 months' }] };
  const d = compareBooklet(doc, plan, []);
  assert.equal(d.length, 1);
  assert.equal(d[0].same, true);
  assert.equal(d[0].change, null);
});

test('booklet: new rows are added with the API\'s words (frequency and coverage)', async (t) => {
  const claude = fakeClaude({ record_benefits: BOOKLET_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url } = JSON.parse((await a.request('POST', '/patient/8133/read', { body: { kind: 'booklet', text: 'Invented.' } })).text);
  const id = draftIdFrom(url);
  const d = a.store.getDraft(id);
  const pano = d.differences.find((x) => x.key === 'freq:D0330').change;
  assert.deepEqual(pano, { set: { benefit_type: 'Limitations', proc_code: 'D0330', coverage_level: 'None', quantity: 5, quantity_qualifier: 'Years', time_period: 'None' } });
  const crowns = d.differences.find((x) => x.key === 'cov:crowns').change;
  assert.deepEqual(crowns, { set: { benefit_type: 'CoInsurance', cov_cat_num: 7, percent: 60, time_period: 'None', coverage_level: 'None' } });
  const c = await a.request('POST', `/draft/${id}`, { body: `version=${d.version}&action=confirm&sel=freq%3AD0330&sel=cov%3Acrowns&sel=annualMax` });
  assert.match(c.location, /\/done\//);
  const done = await a.request('GET', c.location.replace('/m/insurance', ''));
  assert.match(done.text, /Saved and checked/);
});

test('card: "Self" with someone else as subscriber is caught before anything is written', async (t) => {
  const claude = fakeClaude({ record_card: { ...CARD_ANSWER, carrier: 'Brand New Dental', group_number: 'NEW-2' } });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url } = JSON.parse((await a.request('POST', '/patient/103/read', { body: { kind: 'card', mediaType: 'image/png', base64: PHOTO } })).text);
  const id = draftIdFrom(url);
  const d = a.store.getDraft(id);
  await a.request('POST', `/draft/${id}`, { body: a.form({ version: d.version, action: 'confirm', plan: 'new', ordinal: '1', relationship: '0', subscriber: '101' }) });
  assert.equal(g.o.writes.length, 0); // refused before anything was written
  assert.match((await a.request('GET', `/draft/${id}`)).text, /&quot;Self&quot; means the patient is the subscriber|"Self" means the patient is the subscriber/);
});

test('booklet: a retry after a failure writes nothing twice', async (t) => {
  const claude = fakeClaude({ record_benefits: BOOKLET_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url } = JSON.parse((await a.request('POST', '/patient/8133/read', { body: { kind: 'booklet', text: 'Invented.' } })).text);
  const id = draftIdFrom(url);
  g.o.failNextWrite = 'od_add_commlog'; // benefits saved, then the commlog fails
  let d = a.store.getDraft(id);
  let c = await a.request('POST', `/draft/${id}`, { body: `version=${d.version}&action=confirm&sel=annualMax&sel=freq%3AD0330` });
  assert.match(c.location, /\/draft\//);
  assert.equal(g.o.writes.filter((w) => w.tool === 'od_ins_set_benefits').length, 1);
  const rows = g.o.benefits.length;
  d = a.store.getDraft(id);
  c = await a.request('POST', `/draft/${id}`, { body: `version=${d.version}&action=confirm` });
  assert.match(c.location, /\/done\//);
  assert.equal(g.o.writes.filter((w) => w.tool === 'od_ins_set_benefits').length, 1); // not sent again
  assert.equal(g.o.benefits.length, rows); // the new pano row wasn't added twice
  assert.equal(g.o.commlogs.length, 1);
});

test('benefits left: amber below the low line, alert chip without a maximum', () => {
  const { benefitsLeft } = require('../lib/pages');
  assert.match(benefitsLeft({ annualMax: 1500, used: 1455, remaining: 45, carrier: 'Example' }), /data-status="warn"[\s\S]*\$45<\/span> of \$1,500 left/);
  assert.match(benefitsLeft({ annualMax: 1500, used: 0, remaining: 1500 }), /data-status="ok"/);
  assert.match(benefitsLeft({ annualMax: null }), /tdc-chip" data-status="alert">No ins max on file/);
  process.env.INSURANCE_LOW = '50';
  assert.match(benefitsLeft({ annualMax: 1500, remaining: 45 }), /data-status="warn"/);
  assert.match(benefitsLeft({ annualMax: 1500, remaining: 60 }), /data-status="ok"/);
  delete process.env.INSURANCE_LOW;
});

test('Claude 5.5: no forced tool choice; a text-only answer gets one reminder, then works', async (t) => {
  const claude = fakeClaude({ record_card: CARD_ANSWER, textFirst: true });
  const a = await startApp(t, { claude });
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } });
  assert.equal(r.status, 200, r.text);
  assert.equal(claude.calls.length, 2);
  assert.deepEqual(claude.calls[0].tool_choice, { type: 'auto' });
  assert.ok(claude.calls[0].max_tokens >= 16000);
  // The reminder sends the first answer back unchanged (thinking included).
  assert.equal(claude.calls[1].messages[1].role, 'assistant');
  assert.equal(claude.calls[1].messages[1].content[0].type, 'thinking');
  assert.match(claude.calls[1].messages[2].content, /Call record_card/);
});

test('Claude never calls the tool: a plain error, nothing kept', async (t) => {
  const claude = fakeClaude({});
  claude.answers.textFirst = true;
  const a = await startApp(t, { claude });
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'eob', text: 'Invented' } });
  assert.equal(r.status, 422);
  assert.match(JSON.parse(r.text).error, /Claude/);
  assert.equal(a.store.listDrafts().length, 0);
});

test('recheck file (CONTRACT §8): clears what was remembered, checks demo/real again, deletes the file', async (t) => {
  const { watchRecheck } = require('../lib/recheck');
  const g = fakeGateway();
  const a = await startApp(t, { gateway: g });
  assert.equal(a.app.state.openDental, 'demo');
  const file = path.join(a.dir, 'recheck');
  fs.writeFileSync(file, '');
  g.o.health.opendental = 'real'; // the Dashboard switched the gateway to the real Open Dental
  const w = watchRecheck({ file, onRecheck: () => a.app.recheck() });
  assert.equal(await w.tick(), true);
  assert.equal(fs.existsSync(file), false);
  assert.equal(a.app.state.openDental, null); // TDC_DEMO_ONLY: real → paused
  assert.match(a.app.state.paused, /real Open Dental/);
  assert.equal(await w.tick(), false); // nothing to do without the file
});

test('commlog saved but not confirmed (opendental-claude#71): Confirm again finds it, no duplicate', async (t) => {
  const claude = fakeClaude({ record_eob: EOB_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url } = JSON.parse((await a.request('POST', '/patient/101/read', { body: { kind: 'eob', text: 'Invented' } })).text);
  const id = draftIdFrom(url);
  g.o.savedButNotApplied = 'od_add_commlog';
  let c = await a.request('POST', `/draft/${id}`, { body: `version=${a.store.getDraft(id).version}&action=confirm` });
  assert.match(c.location, /\/draft\//);
  assert.equal(g.o.commlogs.length, 1);
  assert.match((await a.request('GET', `/draft/${id}`)).text, /checks the chart first/);
  c = await a.request('POST', `/draft/${id}`, { body: `version=${a.store.getDraft(id).version}&action=confirm` });
  assert.match(c.location, /\/done\//);
  assert.equal(g.o.commlogs.length, 1); // found, not written again
});

test('booklet "basic 80%, major 50%": each covered category compared; nothing dropped silently', async (t) => {
  const claude = fakeClaude({ record_benefits: { ...BOOKLET_ANSWER, coverage: [{ category: 'preventive', percent: 100 }, { category: 'basic', percent: 80 }, { category: 'major', percent: 50 }] } });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url, html } = JSON.parse((await a.request('POST', '/patient/101/read', { body: { kind: 'booklet', text: 'Invented.' } })).text);
  const d = a.store.getDraft(draftIdFrom(url));
  const cov = Object.fromEntries(d.differences.filter((x) => x.key.startsWith('cov:')).map((x) => [x.key, x]));
  // Office categories here: Restorative 80 (same), Endo (no row yet: added), Crowns 50 (same), Perio and Oral Surgery exist as categories.
  assert.equal(cov['cov:restorative'].same, true);
  assert.equal(cov['cov:crowns'].same, true);
  assert.deepEqual(cov['cov:endo'].change.set.percent, 80);
  assert.deepEqual(cov['cov:surgery'].change.set.cov_cat_num, 8);
  // No Prosth or Implants category in this office: listed as not compared, not dropped.
  assert.equal(cov['cov:prosth'].od, 'not compared');
  assert.equal(cov['cov:implants'].od, 'not compared');
  assert.match(html, /Coverage: Crowns \(major services\)/);
});

test('Mark benefits verified on a patient Confirm can\'t write to: says so, saves no draft (TDC-Insurance#6)', async (t) => {
  const a = await startApp(t);
  a.app.state.openDental = 'real'; // real data: 8133 only
  const r = await a.request('POST', '/patient/101/verify', { body: a.form({ note: '' }) });
  assert.equal(r.status, 200);
  assert.match(r.text, /test patient/);
  assert.equal(a.store.listDrafts().length, 0);
  assert.equal(a.gateway.o.commlogs.length, 0);
});

test('a verify draft left over from before has its own page and can be discarded', async (t) => {
  const a = await startApp(t);
  a.store.saveDraft({ id: 'stuckverify1', kind: 'verify', patNum: 101, version: 1, createdAt: new Date().toISOString(), by: { user: 'jfront', name: 'Jo Front' }, steps: {}, note: 'left over' });
  const page = await a.request('GET', '/draft/stuckverify1');
  assert.equal(page.status, 200);
  assert.match(page.text, /Mark benefits verified/);
  const c = await a.request('POST', '/draft/stuckverify1', { body: 'version=1&action=discard' });
  assert.equal(c.status, 303);
  assert.equal(a.store.getDraft('stuckverify1'), null);
});

test('tile names are "D. Applewood"; History uses aria-current, not aria-pressed', async (t) => {
  const a = await startApp(t);
  const tile = JSON.parse((await a.request('GET', '/tiles/verify')).text);
  assert.ok(tile.items.some((i) => i.text.includes('D. Applewood')), JSON.stringify(tile.items));
  const h = await a.request('GET', '/history', { roles: 'admin' });
  assert.match(h.text, /aria-current="page">Mine/);
  assert.doesNotMatch(h.text, /aria-pressed/);
});

test('the Claude model comes from Dashboard → Settings → Connections (TDC_AI_MODEL, CONTRACT §8); Settings keeps only call and prepay plans', async (t) => {
  const claude = fakeClaude({ record_card: CARD_ANSWER });
  const a = await startApp(t, { claude, appOpts: { settings: { get: (k) => (k === 'TDC_AI_MODEL' ? 'claude-opus-5-5' : '') } } });
  await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } });
  assert.equal(claude.calls[0].model, 'claude-opus-5-5');
  const page = await a.request('GET', '/settings', { roles: 'admin' });
  assert.match(page.text, /<span class="tdc-settings-here">Insurance<\/span>/);
  assert.match(page.text, /name="callCarriers"/);
  assert.doesNotMatch(page.text, /name="model"|name="flexUrl"|Test Claude|ANTHROPIC_API_KEY/);
});

test('card Confirm posted the way a browser does (form fields first, the clicked button last)', async (t) => {
  // The live test on 2026-12-02 found the coverage choice and the buttons both named "action":
  // a browser sends the choice first, so Confirm was taken as Save. Nothing was written.
  const claude = fakeClaude({ record_card: CARD_ANSWER });
  const g = fakeGateway();
  const a = await startApp(t, { claude, gateway: g });
  const { url, html } = JSON.parse((await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } })).text);
  // Only the buttons may be called "action".
  const named = [...html.matchAll(/<(input|select|textarea|button)[^>]*name="action"[^>]*>/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(named)], ['button']);
  // Every field in page order (checked radios and selected options only), then the button.
  const fields = [];
  for (const m of html.matchAll(/<(input|select)([^>]*)>([\s\S]*?<\/select>)?/g)) {
    const attrs = m[2]; const name = (attrs.match(/name="([^"]+)"/) || [])[1];
    if (!name) continue;
    if (m[1] === 'select') { const opt = (m[3].match(/<option value="([^"]*)"[^>]*selected/) || m[3].match(/<option value="([^"]*)"/))[1]; fields.push([name, opt]); continue; }
    if (/type="(radio|checkbox)"/.test(attrs) && !/ checked/.test(attrs)) continue;
    fields.push([name, (attrs.match(/value="([^"]*)"/) || [, ''])[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')]);
  }
  fields.push(['action', 'confirm']);
  const id = draftIdFrom(url);
  const c = await a.request('POST', `/draft/${id}`, { body: new URLSearchParams(fields).toString() });
  assert.match(c.location, /\/done\//);
  assert.ok(g.o.writes.some((w) => w.tool === 'od_add_commlog'));
});

test('WRITE_PATNUMS: empty means all patients; a list limits it', () => {
  const { parseWritePatNums } = require('../lib/writer');
  assert.equal(parseWritePatNums(''), 'all');
  assert.equal(parseWritePatNums(undefined), 'all');
  assert.equal(parseWritePatNums('ALL'), 'all');
  assert.deepEqual(parseWritePatNums('8133, 42'), [8133, 42]);
  assert.throws(() => parseWritePatNums('x'));
});

test('reading uses low thinking effort; History shows the read time only (#12)', async (t) => {
  const claude = fakeClaude({ record_benefits: BOOKLET_ANSWER });
  const a = await startApp(t, { claude });
  const { url } = JSON.parse((await a.request('POST', '/patient/8133/read', { body: { kind: 'booklet', text: 'Invented.' } })).text);
  assert.deepEqual(claude.calls[0].output_config, { effort: 'low' });
  assert.equal(claude.calls.length, 1);
  const id = draftIdFrom(url);
  const d = a.store.getDraft(id);
  assert.ok(Number.isInteger(d.readSeconds) && d.readSeconds >= 1);
  await a.request('POST', `/draft/${id}`, { body: `version=${d.version}&action=discard` });
  const h = await a.request('GET', '/history');
  assert.match(h.text, /read in \d+ s/);
});

test('gateway not up yet at start: retried within seconds, not logged as paused (#21)', async (t) => {
  const g = fakeGateway();
  g.o.down = true;
  const a = await startApp(t, { gateway: g, appOpts: { retryMs: 40, retryWindowMs: 5000 } });
  assert.ok(a.app.state.paused);
  g.o.down = false;
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(a.app.state.paused, '');
  assert.equal((await a.request('GET', '/patient/101')).status, 200);
  assert.ok(!a.logs.some((l) => /"paused"/.test(l)), a.logs.join('\n'));
});

test('gateway down past the window: logged once, then "resumed" when it is back (#21)', async (t) => {
  const g = fakeGateway();
  g.o.down = true;
  const a = await startApp(t, { gateway: g, appOpts: { retryMs: 20, retryWindowMs: 60 } });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(a.logs.filter((l) => /"paused"/.test(l)).length, 1);
  g.o.down = false;
  await a.app.checkStage();
  assert.equal(a.app.state.paused, '');
  assert.ok(a.logs.some((l) => /"resumed"/.test(l)));
});

test('calm home: names=0 hides names on the tile; Settings is the Dashboard door (#14)', async (t) => {
  const a = await startApp(t);
  const off = JSON.parse((await a.request('GET', '/tiles/verify', { headers: { 'x-tdc-office': 'tz=America/Los_Angeles;days=1,2,3,4;names=0' } })).text);
  assert.ok(off.items.length);
  assert.ok(off.items.every((i) => !/Applewood|[A-Z]\. [A-Z][a-z]/.test(i.text)), JSON.stringify(off.items));
  assert.ok(off.items.every((i) => i.text.length <= 60));
  assert.match(off.items[0].text, /never verified|last /);
  const m = JSON.parse((await a.request('GET', '/manifest.json')).text);
  assert.equal(m.settings.path, '/settings');
  assert.ok(m.settings.description.length <= 80);
  assert.deepEqual(m.settings.roles, ['owner', 'admin']);
  const home = await a.request('GET', '/', { roles: 'owner' });
  assert.doesNotMatch(home.text, /data-kind="setup"/);
  const s = await a.request('GET', '/settings', { roles: 'owner' });
  assert.match(s.text, /class="tdc-back" href="\/settings">‹ Settings/);
  assert.match(s.text, /<span class="tdc-settings-here">Insurance<\/span>/);
  assert.match(s.text, /class="tdc-setrow"/);
});

test('working with Flex: FLEX_URL from Dashboard → Connections, call and prepay plans (Ryan 2026-12-15/16)', async (t) => {
  const env = {};
  const a = await startApp(t, { appOpts: { settings: { get: (k) => env[k] || '' } } });
  const save = (fields) => a.request('POST', '/settings', { roles: 'owner', body: a.form({ part: 'flex', ...fields }) });
  // No FLEX_URL: no Flex link, and Settings points to Connections.
  let p = await a.request('GET', '/patient/101');
  assert.doesNotMatch(p.text, /Open in Flex/);
  let s = await a.request('GET', '/settings', { roles: 'owner' });
  assert.match(s.text, /href="\/settings\/connections#flex"/);
  assert.doesNotMatch(s.text, /name="flexUrl"/);
  // The Dashboard sends FLEX_URL: the link uses it. Only a myflex.app address is ever used.
  env.FLEX_URL = 'https://evil.example.com';
  p = await a.request('GET', '/patient/101');
  assert.doesNotMatch(p.text, /Open in Flex/);
  env.FLEX_URL = 'https://yourpractice.myflex.app:45622';
  assert.equal((await save({ callCarriers: 'Example Dental', prepayCarriers: '' })).status, 200);
  p = await a.request('GET', '/patient/101');
  // DESIGN §5 (#493): on the patient title row the Flex button says "Verify in Flex".
  assert.match(p.text, /<a class="tdc-btn tdc-flex tdc-flex-label" href="https:\/\/yourpractice\.myflex\.app:45622\/#\/pats\/details\/101" target="_blank" rel="noopener noreferrer" aria-label="Verify in Flex \(opens in a new tab\)"><img src="\/shared\/flex-mark\.png" alt="" width="22" height="22"><span>Verify in Flex<\/span><\/a>/);
  assert.match(p.text, /Verify by phone/);
  let tile = JSON.parse((await a.request('GET', '/tiles/verify')).text);
  assert.equal(tile.value, '2'); // 101 by phone, 103 no insurance on file
  assert.match(tile.items[0].text, /call the insurer/);
  // A prepay plan is "need a look" (#433), after the call plans, never counted as verified.
  await save({ callCarriers: '', prepayCarriers: 'example dental ppo' });
  tile = JSON.parse((await a.request('GET', '/tiles/verify')).text);
  assert.equal(tile.value, '2');
  assert.match(tile.items.map((i) => i.text).join('|'), /no insurance on file\|.*prepay plan/);
  p = await a.request('GET', '/patient/101');
  assert.match(p.text, /Prepay plan/);
  s = await a.request('GET', '/settings', { roles: 'owner' });
  assert.match(s.text, /example dental ppo/);
});

test('"No insurance on file" badge on a patient without a plan (Ryan 2026-12-15)', async (t) => {
  const a = await startApp(t);
  const none = await a.request('GET', '/patient/103');
  assert.match(none.text, /<span class="tdc-chip" data-status="warn">No insurance on file<\/span>/);
  const has = await a.request('GET', '/patient/101');
  assert.doesNotMatch(has.text, /No insurance on file<\/span>/);
});

test('Flex button on every patient row once the Flex address is set (Ryan 2026-12-15)', async (t) => {
  const env = {};
  const a = await startApp(t, { appOpts: { settings: { get: (k) => env[k] || '' } } });
  let home = await a.request('GET', '/?q=Applewood');
  assert.doesNotMatch(home.text, /aria-label="Open in Flex/);
  env.FLEX_URL = 'https://yourpractice.myflex.app:45622'; // from Dashboard → Settings → Connections
  home = await a.request('GET', '/?q=Applewood');
  assert.match(home.text, /class="tdc-btn tdc-flex" href="https:\/\/yourpractice\.myflex\.app:45622\/#\/pats\/details\/101"[^>]*><img src="\/shared\/flex-mark\.png"/);
  const list = await a.request('GET', '/');
  assert.match(list.text, /Ready for the visit[\s\S]*aria-label="Verify in Flex \(opens in a new tab\)"/); // the Ready rows say Verify in Flex
});

// ---- Card from Open Dental Imaging (#361, opendental-claude#147)
const PNG = Buffer.from('invented card picture').toString('base64');
function imagingGateway(extra = {}) {
  const g = fakeGateway();
  g.o.imaging = {
    readable: true,
    docs: { 101: [
      { DocNum: 9001, folder: 'Insurance', Description: 'Insurance-card-front.png', type: 'png', DateCreated: '2026-10-02 09:15:00', DateTStamp: '2026-10-02 09:15:00', size: 100 },
      { DocNum: 9002, folder: 'Insurance', Description: 'Eligibility 2026-11-01-primary', type: 'pdf', DateCreated: '2026-11-01 08:00:00', size: 100 },
      { DocNum: 9003, folder: 'Insurance', Description: 'Old card', type: 'jpg', DateCreated: '2024-03-04 10:00:00', DateTStamp: '2024-03-04 10:00:00', size: 100 },
    ] },
    files: { 9001: PNG, 9003: PNG },
    ...extra,
  };
  return g;
}

test('card from Imaging: lists card pictures with their dates, reads one, shows the saved date (Ryan 2026-12-15)', async (t) => {
  const claude = fakeClaude({ record_card: CARD_ANSWER });
  const a = await startApp(t, { gateway: imagingGateway(), claude });
  const page = await a.request('GET', '/patient/101/read?kind=card');
  assert.match(page.text, /Or read a card saved in Open Dental Imaging/);
  assert.match(page.text, /Saved Oct 2, 2026 \(1 month ago\)/);
  assert.match(page.text, /Saved Mar 4, 2024 \(2 years 8 months ago\)/);
  assert.match(page.text, /may be out of date/);
  assert.doesNotMatch(page.text, /Eligibility 2026/); // PDFs (Flex's eligibility reports) aren't card pictures
  // Read the old one: the picture goes to Claude, the draft carries the saved date and says it may be out of date.
  const r = await a.request('POST', '/patient/101/read-imaging', { roles: 'front', body: 'docNum=9003' });
  assert.equal(r.status, 303);
  const blocks = JSON.stringify(claude.calls[0].messages);
  assert.match(blocks, /"type":"image"/);
  assert.ok(blocks.includes(PNG));
  const id = r.location.split('/').pop();
  const d = a.store.getDraft(id);
  assert.deepEqual(d.source, { from: 'imaging', docNum: 9003, saved: '2024-03-04', changed: '2024-03-04' });
  assert.ok(!JSON.stringify(d).includes(PNG), 'the picture is never kept');
  const draft = await a.request('GET', `/draft/${id}`, { roles: 'front' });
  assert.match(draft.text, /data-status="warn"[\s\S]*Card picture saved Mar 4, 2024 \(2 years 8 months ago\)[\s\S]*Ask the patient for their current card/);
  const { commlogText } = require('../lib/writer');
  assert.match(commlogText({ ...d, coverage: { action: 'add', ordinal: 1 } }, { name: 'Front Desk' }, '2026-11-16'), /from a card picture in Imaging saved 3\/4\/2024/);
  await a.request('POST', `/draft/${id}`, { roles: 'front', body: `version=${d.version}&action=discard` });
  const h = await a.request('GET', '/history');
  assert.match(h.text, /card from Imaging, saved Mar 4, 2024/);
  assert.ok(!a.logs.some((l) => l.includes(PNG)), 'the picture is never logged');
});

test('card from Imaging: a recent card is a calm notice; another patient\'s or a missing file is refused plainly', async (t) => {
  const claude = fakeClaude({ record_card: CARD_ANSWER });
  const a = await startApp(t, { gateway: imagingGateway(), claude });
  const r = await a.request('POST', '/patient/101/read-imaging', { roles: 'front', body: 'docNum=9001' });
  const id = r.location.split('/').pop();
  const draft = await a.request('GET', `/draft/${id}`, { roles: 'front' });
  assert.match(draft.text, /data-status="info"[\s\S]*Card picture saved Oct 2[^<]*\(1 month ago\)/);
  const other = await a.request('POST', '/patient/102/read-imaging', { roles: 'front', body: 'docNum=9001' });
  assert.equal(other.status, 200);
  assert.match(other.text, /can(&#39;|')t be read here/);
  assert.equal(claude.calls.length, 1);
});

test('card from Imaging: not connected yet, or an older gateway', async (t) => {
  const a = await startApp(t, { gateway: imagingGateway({ readable: false }) });
  const page = await a.request('GET', '/patient/101/read?kind=card');
  assert.match(page.text, /Imaging isn(&#39;|')t connected yet; take a photo instead/);
  const old = fakeGateway(); old.o.imaging = 'none';
  const b = await startApp(t, { gateway: old });
  const p2 = await b.request('GET', '/patient/101/read?kind=card');
  assert.equal(p2.status, 200);
  assert.doesNotMatch(p2.text, /Imaging/);
  assert.match(p2.text, /Take a photo or choose a file/);
});

test('ready for the visit: next 3 clinic days, with why a check (or a full breakdown) is due (#487)', async (t) => {
  const g = fakeGateway();
  g.o.schedule = {
    '2026-11-17': [{ PatNum: 101, LName: 'Applewood', FName: 'Dana', Time: '10:00', IsNewPatient: true, Procedures: 'D0150, D0210' }],
    '2026-11-18': [{ PatNum: 101, LName: 'Applewood', FName: 'Dana', Time: '08:00', Procedures: 'D2740 #30' }],
    '2026-11-19': [],
  };
  const a = await startApp(t, { gateway: g });
  const home = await a.request('GET', '/');
  assert.match(home.text, /Ready for the visit · next 3 clinic days/);
  assert.match(home.text, /TUE, NOV 17[\s\S]*Full breakdown[\s\S]*new patient · never checked/i);
  assert.match(home.text, /WED, NOV 18[\s\S]*Full breakdown[\s\S]*treatment visit · never checked/i);
  assert.match(home.text, /THU, NOV 19[\s\S]*All caught up/i);
  // Checked last plan year: due again, and says why.
  g.o.insverify.push({ PatNum: 101, VerifyType: 1, DateLastVerified: '2025-12-20' });
  const a2 = await startApp(t, { gateway: g, appOpts: { now: () => Date.parse('2026-11-16T18:00:00Z') } });
  const h2 = await a2.request('GET', '/');
  assert.ok(/not checked since the plan year started|never checked/.test(h2.text));
});

test('patient sheet: split across two plan years when this year\'s maximum runs short (#487 item 3)', async (t) => {
  const g = fakeGateway();
  const a = await startApp(t, { gateway: g });
  const plenty = await a.request('GET', '/patient/101/print');
  assert.doesNotMatch(plenty.text, /split it across two plan years/); // enough left: nothing to split
  g.o.used[11] = 1300; // little left this year
  const b = await startApp(t, { gateway: g });
  const r = await b.request('GET', '/patient/101/print');
  assert.match(r.text, /If you split it across two plan years/);
  assert.match(r.text, /renews on <strong>January 1, 2027<\/strong>/);
  assert.match(r.text, /This plan year<\/th><\/tr><tr><td>prophylaxis - adult[\s\S]*After January 1, 2027<\/th><\/tr><tr><td>crown - porcelain\/ceramic, tooth 30/);
  assert.match(r.text, /lower your part by about <strong>\$[\d,]+\.\d\d<\/strong>/);
  assert.match(r.text, /ask the doctor/);
});

test('"Verified by Flex" when Open Dental\'s verified date was set outside Insurance (#359); 6-month window (#433)', async (t) => {
  const g = fakeGateway();
  const a = await startApp(t, { gateway: g });
  const lv = (d) => { g.o.insverify.length = 0; g.o.insverify.push({ PatPlanNum: 21, kind: 'benefits', date: d }); };
  lv('2026-09-01'); // 2.5 months ago: inside 6 months
  let p = await a.request('GET', '/patient/101');
  assert.match(p.text, /<span class="tdc-chip" data-status="ok">Verified by Flex Sep 1, 2026<\/span>/);
  let tile = JSON.parse((await a.request('GET', '/tiles/verify')).text);
  assert.equal(tile.label, 'need a look · 1 of 2 verified by Flex');
  lv('2026-01-02'); // over 6 months: due again
  const b = await startApp(t, { gateway: g });
  p = await b.request('GET', '/patient/101');
  assert.match(p.text, /<span class="tdc-chip" data-status="warn">Verified by Flex Jan 2, 2026<\/span>/);
  tile = JSON.parse((await b.request('GET', '/tiles/verify')).text);
  assert.equal(tile.value, '2');
});

test('Settings: Re-verify after (months), 1-24, default 6 (#433)', async (t) => {
  const a = await startApp(t);
  const s = await a.request('GET', '/settings', { roles: 'owner' });
  assert.match(s.text, /name="reverifyMonths"[^>]*value="6"/);
  assert.equal((await a.request('POST', '/settings', { roles: 'owner', body: a.form({ part: 'flex', reverifyMonths: '0' }) })).status, 400);
  assert.equal((await a.request('POST', '/settings', { roles: 'owner', body: a.form({ part: 'flex', reverifyMonths: '12' }) })).status, 200);
  assert.equal(a.store.getSettings().reverifyMonths, 12);
});

test('Eligible now? on the patient page; Ready flags a scheduled X-ray the plan won\'t cover yet, and a plan change (#487 item 1, #157)', async (t) => {
  const g = fakeGateway();
  const a = await startApp(t, { gateway: g });
  const p = await a.request('GET', '/patient/101');
  assert.match(p.text, /Eligible now\?/);
  assert.match(p.text, /<td>Bitewings<\/td><td class="ins-mono">Feb 1, 2026<\/td><td>1 per calendar year<\/td><td><span class="tdc-chip" data-status="warn">From Jan 1, 2027<\/span>/);
  assert.match(p.text, /<td>Cleaning<\/td>[\s\S]*?Covered now/);
  assert.match(p.text, /Scaling and root planing[\s\S]*?\(UR Mar 1, 2025, LL Feb 1, 2024\)/);
  // Verified this month, but bitewings are on the schedule and not covered yet: on the list, with why.
  g.o.insverify.push({ PatPlanNum: 21, kind: 'benefits', date: '2026-11-10' });
  g.o.schedule = { '2026-11-17': [{ PatNum: 101, LName: 'Applewood', FName: 'Dana', Time: '09:00', Procedures: 'D0274, D1110' }] };
  const b = await startApp(t, { gateway: g });
  let home = await b.request('GET', '/');
  assert.match(home.text, /bitewings not covered until 2027-01-01/);
  assert.doesNotMatch(home.text, /cleaning not covered/);
  // Plan changed after the verification (a later day): flagged.
  g.o.schedule = { '2026-11-17': [{ PatNum: 101, LName: 'Applewood', FName: 'Dana', Time: '09:00', Procedures: 'D1110' }] };
  g.o.coverageChanged[101] = '2026-11-12 10:00:00';
  const c = await startApp(t, { gateway: g });
  home = await c.request('GET', '/');
  assert.match(home.text, /plan changed/);
  g.o.coverageChanged[101] = '2026-11-10 15:00:00'; // the same day as the verification: that's the verifying itself
  const d = await startApp(t, { gateway: g });
  home = await d.request('GET', '/');
  assert.doesNotMatch(home.text, /plan changed/);
});

test('tooth numbers follow the office setting (TDC_TEETH, #436): FDI when set to fdi', async (t) => {
  const env = {};
  const a = await startApp(t, { appOpts: { settings: { get: (k) => env[k] || '' } } });
  let p = await a.request('GET', '/patient/101');
  assert.match(p.text, /<span class="tdc-chip">#30<\/span>/);
  env.TDC_TEETH = 'fdi';
  p = await a.request('GET', '/patient/101');
  assert.match(p.text, /<span class="tdc-chip">#46<\/span>/);
  const sheet = await a.request('GET', '/patient/101/print');
  assert.match(sheet.text, /tooth 46/);
});

test('card with no carrier read: says so instead of "tools not installed"', async (t) => {
  const claude = fakeClaude({ record_card: { ...CARD_ANSWER, carrier: '', group_number: '' } });
  const a = await startApp(t, { claude });
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } });
  assert.equal(r.status, 200, r.text);
  const { html } = JSON.parse(r.text);
  assert.match(html, /No carrier was read from the card/);
  assert.doesNotMatch(html, /once the Connector's insurance tools are installed/);
});

test('card: the carrier named differently on the card still finds the plan by its group (Delta Dental of Oregon vs DELTA OREGON)', async (t) => {
  const plan = (await (async () => { const g = fakeGateway(); return g.o.plans[0]; })());
  const claude = fakeClaude({ record_card: { ...CARD_ANSWER, carrier: 'Example Dental Insurance Company', group_number: plan.GroupNum, payer_id: '' } });
  const a = await startApp(t, { claude });
  const r = await a.request('POST', '/patient/101/read', { body: { kind: 'card', mediaType: 'image/jpeg', base64: PHOTO } });
  const { html } = JSON.parse(r.text);
  assert.match(html, new RegExp(`name="plan" value="${plan.PlanNum}"`));
  assert.doesNotMatch(html, /No plan in Open Dental matches/);
});
