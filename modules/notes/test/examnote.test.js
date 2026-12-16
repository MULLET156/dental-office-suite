'use strict';
// Start from Treatment Planner's exam note (#91). Made-up data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findExamNote, startFromExam } = require('../lib/examnote');
const { startApp, makeDraft, TODAY } = require('./helpers');

const block = (day) => `Exam note (Treatment Planner, ${day}):
Findings:
- #3 MOD: Caries/decay

Diagnosis and treatment planned:
- #30: Cracked Tooth (fractured distal cusp)
  Plan: D2740 crown - porcelain/ceramic (priority 2)

Discussed: crown on 30 first.

Treatment plan drafted with Treatment Planner; reviewed by the provider.`;

test('findExamNote: only the block for that day, without the header and the closing line', () => {
  const plans = [{ Note: `Old note text.\n\n${block('2026-11-10')}` }, { Note: `Summary.\n\n${block(TODAY)}` }];
  const e = findExamNote(plans, TODAY);
  assert.match(e, /^Findings:\n- #3 MOD: Caries\/decay/);
  assert.match(e, /Discussed: crown on 30 first\.$/);
  assert.doesNotMatch(e, /Exam note \(Treatment Planner|drafted with Treatment Planner|Old note/);
  assert.equal(findExamNote(plans, '2026-11-11'), '');
  assert.equal(findExamNote([{ Note: '' }, {}], TODAY), '');
  assert.equal(startFromExam('Tolerated well.', 'Findings: x'), 'Findings: x\n\nTolerated well.');
  assert.equal(startFromExam('Findings: x\n\nTolerated well.', 'Findings: x'), 'Findings: x\n\nTolerated well.', 'only once');
});

test('draft page offers the exam note; Start puts it first; then the card goes away', async () => {
  const t = await startApp();
  try {
    t.gateway.plans.push({ TreatPlanNum: 7, PatNum: 8133, Heading: 'Active Treatment Plan', TPStatus: 'Active', Note: `Plan note.\n\n${block(TODAY)}` });
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    let page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.match(page.text, /Exam note from Treatment Planner/);
    const version = (/name="version" value="(\d+)"/.exec(page.text) || [])[1];
    const text = (/<textarea[^>]*id="note-text"[^>]*>([\s\S]*?)<\/textarea>/.exec(page.text) || [])[1];
    const r = await t.request('POST', `/draft/${id}`, { ...t.as.doctor, body: { action: 'exam', version, note: text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') } });
    assert.equal(r.status, 303);
    page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.doesNotMatch(page.text, /Exam note from Treatment Planner/);
    const d = t.store.getDraft(id);
    assert.match(d.note.text, /^Findings:\n- #3 MOD: Caries\/decay/);
    assert.ok(d.examUsed);
  } finally { await t.close(); }
});

test('no exam note today: no card', async () => {
  const t = await startApp();
  try {
    const id = await makeDraft(t, { who: t.as.doctor, patNum: 8133, dictation: '', noteStart: 'blocks' });
    const page = await t.request('GET', `/draft/${id}`, t.as.doctor);
    assert.doesNotMatch(page.text, /Exam note from Treatment Planner/);
  } finally { await t.close(); }
});

test('link from Treatment Planner (/?pat=&start=exam): one tap drafts with the exam note first; again → the open draft', async () => {
  const t = await startApp();
  try {
    t.gateway.plans.push({ TreatPlanNum: 8, PatNum: 8133, Heading: 'Active Treatment Plan', TPStatus: 'Active', Note: block(TODAY) });
    let page = await t.request('GET', '/?pat=8133&start=exam', t.as.doctor);
    assert.equal(page.status, 200);
    assert.match(page.text, /exam note from Treatment Planner goes first/);
    assert.match(page.text, /name="start" value="exam"/);
    const r = await t.request('POST', '/draft', { ...t.as.doctor, body: { pat: '8133', start: 'exam', dictation: '', noteStart: 'blocks' } });
    assert.equal(r.status, 303);
    const id = r.location.split('/draft/')[1];
    const d = t.store.getDraft(id);
    assert.match(d.note.text, /^Findings:\n- #3 MOD: Caries\/decay/);
    assert.ok(d.examUsed);
    page = await t.request('GET', '/?pat=8133&start=exam', t.as.doctor);
    assert.equal(page.status, 303);
    assert.match(page.location, new RegExp(`/draft/${id}$`));
    // Without start=exam nothing changes.
    page = await t.request('GET', '/?pat=8133', t.as.doctor);
    assert.doesNotMatch(page.text, /name="start" value="exam"/);
  } finally { await t.close(); }
});
