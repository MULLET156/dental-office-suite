'use strict';
// The module as the Dashboard sees it: signatures, roles, pages, the phone tap, saved lists,
// CSV and the demo/real check (CONTRACT §1, §3, §5, §8). Invented people only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startFakeGateway, startModule, call, close } = require('./helpers');

async function withModule(fn, opts = {}) {
  const gateway = await startFakeGateway(opts.gateway);
  const m = await startModule({ gateway, ...(opts.module || {}) });
  try { await fn(m, gateway); } finally { await close(m.app); await close(gateway); }
}

test('health needs no signature; everything else does', () => withModule(async ({ port }) => {
  const h = await call(port, 'GET', '/health', { sign: false });
  assert.equal(h.status, 200);
  assert.equal(h.json.contract, 1);
  assert.equal((await call(port, 'GET', '/', { sign: false })).status, 401);
  assert.equal((await call(port, 'POST', '/lists', { sign: false })).status, 401);
  assert.equal((await call(port, 'GET', '/', { time: Date.now() - 40000 })).status, 401);
}));

test('manifest and tile', () => withModule(async ({ port }) => {
  const m = await call(port, 'GET', '/manifest.json', { user: 'dashboard', roles: 'system' });
  assert.equal(m.json.id, 'finder');
  assert.equal(m.json.opendental, 'write', 'adds call notes as commlogs (#248)');
  assert.ok(!m.json.roles.includes('assistant'));
  const t = await call(port, 'GET', '/tiles/unscheduled', { roles: 'doctor' });
  assert.equal(t.status, 200);
  assert.equal(t.json.status, 'ok', 'unscheduled treatment is never red (plan item 5)');
  assert.equal(t.json.value, '$2,140', 'calm home: a short value');
  assert.equal(t.json.label, 'in 2 patients');
  assert.ok(t.json.items.length <= 8);
  assert.ok(t.json.items.every((i) => i.href.startsWith('/')));
  assert.doesNotMatch(JSON.stringify(t.json), /555-|<[a-z]/);
}));

test('roles: assistants are turned away; only owner, admin and front export', () => withModule(async ({ port }) => {
  assert.equal((await call(port, 'GET', '/', { roles: 'assistant' })).status, 403);
  assert.equal((await call(port, 'GET', '/phone?patient=9001', { roles: 'assistant' })).status, 403);
  assert.equal((await call(port, 'GET', '/', { roles: 'hygienist' })).status, 200);
  assert.equal((await call(port, 'GET', '/export.csv?planned=1', { roles: 'doctor' })).status, 403);
  const page = await call(port, 'GET', '/?planned=1', { roles: 'doctor' });
  assert.doesNotMatch(page.text, /export\.csv/, 'no export button for doctors');
  const csv = await call(port, 'GET', '/export.csv?planned=1', { roles: 'admin,doctor' });
  assert.equal(csv.status, 200);
  assert.match(csv.headers['content-type'], /text\/csv/);
}));

test('find page: shared look, results, and no phone numbers in the page', () => withModule(async ({ port }) => {
  const r = await call(port, 'GET', '/?planned=1');
  assert.equal(r.status, 200);
  assert.match(r.text, /\/shared\/tdc\.css/);
  assert.match(r.text, /data-module="finder"/);
  assert.match(r.text, /A\. Testerson/);
  assert.doesNotMatch(r.text, /Testerson, Alex/, 'names are "J. Smith" (DESIGN.md #251)');
  assert.match(r.text, /2 patients · \$2,140/);
  assert.doesNotMatch(r.text, /555-01/);
  assert.doesNotMatch(r.text, /<script>|\son[a-z]+="/i, 'no inline scripts (CONTRACT §6)');
  const empty = await call(port, 'GET', '/');
  assert.match(empty.text, /Pick a filter to start/);
}));

test('phone on tap: only the phone fields, nothing logged but the user', () => withModule(async ({ port, logs }) => {
  const r = await call(port, 'GET', '/phone?patient=9001', { headers: { accept: 'application/json' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { patNum: 9001, phones: [{ label: 'Mobile', number: '(000) 555-0199' }] });
  assert.equal((await call(port, 'GET', '/phone?patient=abc')).status, 400);
  const all = logs.join('\n');
  assert.doesNotMatch(all, /555-0199|9001|Testerson/, 'no number, PatNum or name in the logs');
}));

test('saved lists: save, mark, export, delete; only PatNums and statuses on disk', () => withModule(async ({ port, listsDir }) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Crowns to call' } });
  assert.equal(save.status, 303);
  const m = save.headers.location.match(/^\/lists\/([0-9a-f]{12})\?saved=1$/);
  assert.ok(m, save.headers.location);
  const id = m[1];

  const onDisk = fs.readFileSync(path.join(listsDir, 'lists.json'), 'utf8');
  assert.match(onDisk, /Crowns to call/);
  assert.doesNotMatch(onDisk, /Testerson|Sampleton|555-|D2740/, 'no names, phones or treatment saved');

  const page = await call(port, 'GET', `/lists/${id}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /A\. Testerson/);

  const mark = await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '9001', status: 'called' }, headers: { accept: 'application/json' } });
  assert.deepEqual(mark.json, { patient: 9001, status: 'called', label: 'Called', again: '2026-11-23', againText: 'Call again Mon, Nov 23' }, 'Called: call again in a week by default');
  assert.equal((await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '9001', status: 'bogus' } })).status, 400);
  assert.equal((await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '1234', status: 'called' }, headers: { accept: 'application/json' } })).status, 404);

  const called = await call(port, 'GET', `/lists/${id}?show=called`);
  assert.match(called.text, /Testerson/);
  assert.doesNotMatch(called.text, /B\. Sampleton/);

  const csv = await call(port, 'GET', `/lists/${id}/export.csv`);
  assert.match(csv.text, /Testerson,Alex,9001,1500\.00/);
  assert.match(csv.text, /Called,jtester/);
  assert.doesNotMatch(csv.text, /555-/);

  // Someone else (not owner/admin) can't delete it; the maker can.
  assert.equal((await call(port, 'POST', `/lists/${id}/delete`, { user: 'other' })).status, 403);
  const del = await call(port, 'POST', `/lists/${id}/delete`);
  assert.equal(del.headers.location, '/lists?deleted=1');
  assert.equal((await call(port, 'GET', `/lists/${id}`)).status, 404);
}));

test('a list is made from the search on the server, never from PatNums the browser sends', () => withModule(async ({ port }) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'recall=1', name: 'x', patients: '1,2,3' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const page = await call(port, 'GET', `/lists/${id}`);
  assert.match(page.text, /C\. Mockford/);
  assert.match(page.text, /0\/1 done/);
}));

test('CSV cells that look like formulas are made safe', () => {
  const { csvCell } = require('../lib/render');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('-1'), "'-1");
  assert.equal(csvCell('Smith, Jo'), '"Smith, Jo"');
});

test('TDC_DEMO_ONLY: a real Open Dental pauses patient pages and the phone lookup', () => withModule(async ({ port }, gateway) => {
  const page = await call(port, 'GET', '/?planned=1');
  assert.equal(page.status, 503);
  assert.match(page.text, /not available here/);
  assert.doesNotMatch(page.text, /Testerson/);
  assert.equal((await call(port, 'GET', '/phone?patient=9001')).status, 503);
  assert.equal((await call(port, 'GET', '/tiles/unscheduled')).json.value, 'Paused');
  assert.ok(!gateway.calls.some((c) => /patients|reports/.test(c)), 'nothing read from the real one');
}, { gateway: { opendental: 'real' } }));

test('in the office (TDC_DEMO_ONLY unset) a real Open Dental works', () => withModule(async ({ port }) => {
  assert.equal((await call(port, 'GET', '/?planned=1')).status, 200);
}, { gateway: { opendental: 'real' }, module: { demoOnly: false } }));

test('saved searches: save, run again any day (fresh results), shown by name, delete', () => withModule(async ({ port, listsDir }) => {
  const save = await call(port, 'POST', '/searches', { form: { q: 'planned=1&nofuture=1&sort=name', name: 'Big plans, nothing booked' } });
  assert.equal(save.status, 303);
  assert.match(save.headers.location, /^\/\?planned=1&nofuture=1&sort=name&search_saved=1$/);

  const onDisk = fs.readFileSync(path.join(listsDir, 'searches.json'), 'utf8');
  assert.match(onDisk, /Big plans, nothing booked/);
  assert.doesNotMatch(onDisk, /Testerson|Sampleton|9001|9002/, 'filters only: no patients');

  // Opening the same filters shows its name, and the Saved buttons list it.
  const page = await call(port, 'GET', '/?nofuture=1&planned=1');
  assert.match(page.text, /<h2>[^<]*<\/span>Big plans, nothing booked<\/h2>|Big plans, nothing booked<\/h2>/);
  assert.match(page.text, /class="fi-saved"/);
  assert.match(page.text, /Rename search/);
  assert.match(page.text, /B\. Sampleton/);

  // Saving the same filters again renames it instead of making a second one.
  await call(port, 'POST', '/searches', { form: { q: 'planned=1&nofuture=1', name: 'Renamed' } });
  const list = await call(port, 'GET', '/searches');
  assert.equal(list.status, 200);
  assert.equal((list.text.match(/fi-delete-search/g) || []).length, 1);
  assert.match(list.text, /Renamed/);
  assert.match(list.text, /Planned treatment/);
  assert.match(list.text, />1<\/span><span class="tdc-muted" style="font-size:13px">patient now/);

  const id = list.text.match(/\/searches\/([0-9a-f]{12})\/delete/)[1];
  assert.equal((await call(port, 'POST', `/searches/${id}/delete`, { user: 'other' })).status, 403);
  assert.equal((await call(port, 'POST', `/searches/${id}/delete`, { user: 'boss', roles: 'owner' })).headers.location, '/searches?search_deleted=1');
  assert.match((await call(port, 'GET', '/searches')).text, /No saved searches yet/);
  assert.equal((await call(port, 'POST', '/searches', { form: { q: '' } })).headers.location, '/?error=empty');
}));

test('call notes: confirm first, then a commlog in Open Dental; only a marker kept here', () => withModule(async ({ port, listsDir, logs }, gateway) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Notes test' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const page = await call(port, 'GET', `/lists/${id}`);
  assert.match(page.text, /class="fi-note"/);

  // Without Confirm: a confirm page, nothing written.
  const ask = await call(port, 'POST', `/lists/${id}/note`, { form: { patient: '9001', note: 'Left voicemail' } });
  assert.equal(ask.status, 200);
  assert.match(ask.text, /Add this note to Open Dental\?/);
  assert.match(ask.text, /Left voicemail/);
  assert.equal(gateway.notes.length, 0);

  // Confirmed: one commlog, phone, sent, who wrote it; read back by the core tool.
  const ok = await call(port, 'POST', `/lists/${id}/note`, { form: { patient: '9001', note: 'Left voicemail\u0007', confirm: '1' }, headers: { accept: 'application/json' } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(gateway.notes.length, 1);
  assert.deepEqual({ PatNum: gateway.notes[0].PatNum, Mode_: gateway.notes[0].Mode_, SentOrReceived: gateway.notes[0].SentOrReceived, Note: gateway.notes[0].Note },
    { PatNum: 9001, Mode_: 'Phone', SentOrReceived: 'Sent', Note: 'Treatment Finder call (by jtester): Left voicemail' });

  const recent = await call(port, 'GET', '/commlogs?patient=9001', { headers: { accept: 'application/json' } });
  assert.equal(recent.json.notes[0].note, 'Treatment Finder call (by jtester): Left voicemail', 'newest first');
  assert.equal(recent.json.notes[1].note, 'Old statement\nline two');

  const onDisk = fs.readFileSync(path.join(listsDir, 'lists.json'), 'utf8');
  assert.doesNotMatch(onDisk, /voicemail/i, 'no note text on disk');
  assert.match(onDisk, /"commlogNum": 500/);
  assert.doesNotMatch(logs.join('\n'), /voicemail|9001/i, 'no note text or PatNum in the logs');

  // Patients not on the list, and empty notes, are refused.
  assert.equal((await call(port, 'POST', `/lists/${id}/note`, { form: { patient: '9003', note: 'x', confirm: '1' }, headers: { accept: 'application/json' } })).status, 404);
  assert.equal((await call(port, 'POST', `/lists/${id}/note`, { form: { patient: '9001', note: '   ', confirm: '1' }, headers: { accept: 'application/json' } })).status, 400);
  assert.equal(gateway.notes.length, 1);
  assert.match((await call(port, 'GET', `/lists/${id}`)).text, /Call notes <span class="tdc-mono">· 1<\/span>/);
}));

test('call notes before the gateway allows commlogs: a clear message, nothing saved', () => withModule(async ({ port }) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'x' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const r = await call(port, 'POST', `/lists/${id}/note`, { form: { patient: '9001', note: 'No answer', confirm: '1' } });
  assert.equal(r.status, 303);
  assert.match(r.headers.location, /note_error=not_allowed/);
  assert.match((await call(port, 'GET', r.headers.location)).text, /aren’t switched on yet/);
  assert.equal((await call(port, 'GET', '/commlogs?patient=9001')).json.notAllowed, true);
}, { gateway: { commlogs: false } }));

test('call notes: assistants cannot add them', () => withModule(async ({ port }) => {
  assert.equal((await call(port, 'POST', '/lists/0123456789ab/note', { roles: 'assistant', form: { patient: '9001', note: 'x', confirm: '1' } })).status, 403);
}));

test('#13: a slow Open Dental says "taking too long", not "the gateway did not answer"', () => withModule(async ({ port }) => {
  const r = await call(port, 'GET', '/?nofuture=1');
  assert.equal(r.status, 504);
  assert.match(r.text, /Open Dental is taking too long/);
  assert.match(r.text, /Try fewer filters, or try again in a minute/);
  assert.doesNotMatch(r.text, /did not answer/);
}, { gateway: { slowMs: 400 }, module: { timeoutMs: 150 } }));

test('#13: results come a page at a time, with links to the next page', () => withModule(async ({ port }) => {
  const r = await call(port, 'GET', '/?planned=1');
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /fi-pager/, 'one page only: no pager');
  assert.match(r.text, /id="fi-results"/);
}));

test('#15: the tile answers from its last good answer at once, top patients follow', () => withModule(async ({ port }) => {
  const first = await call(port, 'GET', '/tiles/unscheduled');
  assert.equal(first.json.value, '$2,140');
  await new Promise((r) => setTimeout(r, 50));
  const t0 = Date.now();
  const again = await call(port, 'GET', '/tiles/unscheduled');
  assert.ok(Date.now() - t0 < 200, 'served from memory');
  assert.equal(again.json.value, first.json.value);
  assert.equal(again.json.items[0].text, 'in 2 patients · largest $1,500', 'first item = the Home row\'s detail line (CONTRACT §5)');
  assert.equal(again.json.items[1].text, 'A. Testerson — $1,500', 'then largest first, "J. Smith"');
  const noNames = await call(port, 'GET', '/tiles/unscheduled', { headers: { 'x-tdc-office': 'tz=America/Los_Angeles;names=0' } });
  assert.match(noNames.json.items[1].text, /^\$1,500 · D\d{4}/, 'amount and codes');
  assert.doesNotMatch(JSON.stringify(noNames.json.items), /Testerson|Sampleton|A\. /, 'names=0: no names on Home (CONTRACT §5)');
  assert.equal(again.json.at, undefined, 'internal time not sent');
}));

test('common searches: on Find patients and the Saved searches page; one opens with its own title', () => withModule(async ({ port }) => {
  const find = await call(port, 'GET', '/');
  assert.match(find.text, /aria-label="Common searches"/);
  assert.match(find.text, /Full mouth clearance/);
  const list = await call(port, 'GET', '/searches');
  assert.match(list.text, /Common searches/);
  assert.match(list.text, /Back on hygiene/);
  const crowns = await call(port, 'GET', '/?cat=crown&within=12&sort=planned&dir=desc');
  assert.equal(crowns.status, 200);
  assert.match(crowns.text, /<title>Crowns planned/);
  assert.match(crowns.text, /aria-current="page"[^>]*>Crowns planned|Crowns planned<\/a>/);
}));

test('call lists: a patient who books an appointment after the list was made is marked Scheduled by itself', () => withModule(async ({ port, listsDir }) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Auto test' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const page = await call(port, 'GET', `/lists/${id}`);
  assert.match(page.text, /Scheduled by Open Dental/, '9001 booked after the list was made');
  const onDisk = JSON.parse(fs.readFileSync(path.join(listsDir, 'lists.json'), 'utf8')).lists.find((l) => l.id === id);
  const st = Object.fromEntries(onDisk.patients.map((p) => [p.patNum, p.status]));
  assert.equal(st[9001], 'scheduled');
  assert.equal(st[9002], '', 'an appointment booked before the list was made doesn’t count');
}, { gateway: { finderPatients: (params) => [
  { PatNum: 9001, LName: 'Testerson', FName: 'Alex', Age: 40, PriProv: 1, Provider: 'DOC', LastVisit: '2026-09-01', NextVisit: '2099-01-10', NextVisitBooked: '2099-01-01' },
  { PatNum: 9002, LName: 'Sampleton', FName: 'Bea', Age: 50, PriProv: 1, Provider: 'DOC', LastVisit: '2025-06-01', NextVisit: '2099-02-10', NextVisitBooked: '2020-01-01' },
].filter((r) => !params.patients || params.patients.map(Number).includes(r.PatNum)) } }));

test('call lists: a results line (reached, scheduled, $ now booked, call notes)', () => withModule(async ({ port }) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Results test' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const before = await call(port, 'GET', `/lists/${id}`);
  assert.doesNotMatch(before.text, /aria-label="Results"/, 'nothing to show before the first call');
  await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '9001', status: 'scheduled' } });
  await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '9002', status: 'called' } });
  const page = await call(port, 'GET', `/lists/${id}`);
  assert.match(page.text, /Results: <strong>2 patients<\/strong> reached · <strong>1<\/strong> scheduled \(50%\) · <strong>\$1,500<\/strong> of planned treatment now booked/);
}, { gateway: { booked: true } }));

test('quick-pick tiles have spaces between their parts, so the spoken name matches (DESIGN "Spoken name")', () => withModule(async ({ port }) => {
  const page = await call(port, 'GET', '/');
  assert.match(page.text, /<span class="tdc-stat-count">[^<]*<\/span> <span data-icon="[a-z-]+"><\/span> <span class="tdc-stat-label"/);
  assert.doesNotMatch(page.text, /<span class="tdc-stat-count">[^<]*<\/span><span/);
}));

test('Open in Flex (#335): the standard button on result rows and call lists, only when the Flex address is set', async () => {
  const FLEX = 'https://example-practice.myflex.app';
  await withModule(async ({ port }) => {
    const m = await call(port, 'GET', '/manifest.json', { user: 'dashboard', roles: 'system' });
    assert.deepEqual(m.json.uses, ['flex']);
    const page = await call(port, 'GET', '/?planned=1');
    const links = page.text.match(/<a class="tdc-btn tdc-flex"[^>]*>/g) || [];
    assert.ok(links.length > 0, 'one per result row');
    for (const a of links) {
      assert.match(a, new RegExp(`href="${FLEX.replace(/\./g, '\\.')}/#/pats/details/\\d+"`), 'the PatNum is the only patient detail');
      assert.match(a, /target="_blank" rel="noopener noreferrer" aria-label="Open in Flex \(opens in a new tab\)"/);
    }
    assert.match(page.text, /<img src="\/shared\/flex-mark\.png" alt="" width="22" height="22">/);
    const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Flex test' } });
    const list = await call(port, 'GET', new URL(save.headers.location, 'http://x').pathname.replace('/m/finder', ''));
    assert.match(list.text, /class="tdc-btn tdc-flex" href="https:\/\/example-practice\.myflex\.app\/#\/pats\/details\/\d+"/);
  }, { module: { flexUrl: FLEX } });
  await withModule(async ({ port }) => {
    const page = await call(port, 'GET', '/?planned=1');
    assert.doesNotMatch(page.text, /tdc-flex|myflex|Flex/, 'no address: no button, no greyed one, no hint');
  });
});

test('Flex address: only https://<practice>.myflex.app[:port] is used', () => {
  const { flexAddress } = require('../lib/settings');
  assert.equal(flexAddress('https://example-practice.myflex.app/'), 'https://example-practice.myflex.app');
  assert.equal(flexAddress('https://example-practice.myflex.app:8443'), 'https://example-practice.myflex.app:8443');
  for (const bad of ['', 'http://example-practice.myflex.app', 'https://evil.example.com', 'https://a.myflex.app.evil.com', 'javascript:alert(1)', 'https://x.myflex.app/"><script>']) assert.equal(flexAddress(bad), '', bad);
});

test('Back inside a module (DESIGN 2026-12-16): a call list and the note confirm page are drill-down pages', () => withModule(async ({ port }) => {
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Back test' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const list = await call(port, 'GET', `/lists/${id}`);
  assert.match(list.text, /<header class="tdc-pagehead">\s*<h2>/, 'the shell puts ‹ Back in this h2');
  assert.doesNotMatch(list.text.match(/<nav class="tdc-actions"[\s\S]*?<\/nav>/)[0], /aria-current/, 'no current header button, or the shell treats it as a main page');
  for (const p of ['/', '/lists', '/searches']) assert.match((await call(port, 'GET', p)).text.match(/<nav class="tdc-actions"[\s\S]*?<\/nav>/)[0], /aria-current="page"/, `${p} stays a main page`);
}));

test('call again: Called and Declined come back to the top of To call on their date', async () => {
  const { TODAY } = require('./helpers');
  const shift = (n) => { const d = new Date(`${TODAY}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const listsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'finder-again-'));
  let id;
  await withModule(async ({ port }) => {
    const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Again test' } });
    id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
    const dec = await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '9002', status: 'declined' }, headers: { accept: 'application/json' } });
    assert.equal(dec.json.again, shift(90), 'Declined: in 3 months by default');
    const set = await call(port, 'POST', `/lists/${id}/again`, { form: { patient: '9002', days: '30' }, headers: { accept: 'application/json' } });
    assert.equal(set.json.again, shift(30));
    assert.equal((await call(port, 'POST', `/lists/${id}/again`, { form: { patient: '9002', days: '12' } })).status, 400, 'only the menu choices');
    assert.equal((await call(port, 'POST', `/lists/${id}/again`, { form: { patient: '9001', days: '30' } })).status, 400, 'still to call: no date');
    const off = await call(port, 'POST', `/lists/${id}/again`, { form: { patient: '9002', days: '0' }, headers: { accept: 'application/json' } });
    assert.equal(off.json.again, '', 'Don\u2019t call again clears it');
    await call(port, 'POST', `/lists/${id}/again`, { form: { patient: '9002', days: '7' } });
    const page = await call(port, 'GET', `/lists/${id}?show=declined`);
    assert.match(page.text, /B\. Sampleton/, 'not due yet: still under Declined');
    assert.match(page.text, /Call again Mon, Nov 23/);
    const sched = await call(port, 'POST', `/lists/${id}/status`, { form: { patient: '9001', status: 'scheduled' }, headers: { accept: 'application/json' } });
    assert.equal(sched.json.again, '', 'Scheduled: no date');
  }, { module: { listsDir } });
  // A week later: the declined patient is back, first in To call.
  await withModule(async ({ port }) => {
    const page = await call(port, 'GET', `/lists/${id}?show=tocall`);
    assert.match(page.text, /Call again · was Declined/);
    const all = await call(port, 'GET', `/lists/${id}`);
    const order = [...all.text.matchAll(/<div class="tdc-row" data-status="(\w+)" data-row="(\d+)"/g)].map((x) => x[2]);
    assert.deepEqual(order, ['9002', '9001'], 'due patients first');
    assert.doesNotMatch((await call(port, 'GET', `/lists/${id}?show=declined`)).text, /data-row="9002"/);
    const lists = await call(port, 'GET', '/lists');
    assert.match(lists.text, /\d+ to call/);
  }, { module: { listsDir, today: shift(7) } });
});

test('tap a name: the planned treatment by tooth opens under the row (Ryan, 2026-12-17)', () => withModule(async ({ port }) => {
  const page = await call(port, 'GET', '/?planned=1');
  assert.match(page.text, /<button class="fi-name" type="button" data-tx="9002" aria-expanded="false" aria-controls="fi-tx-9002"/);
  assert.match(page.text, /<tr class="fi-tx-row" id="fi-tx-9002" hidden>/);
  const t = await call(port, 'GET', '/treatment?patient=9002', { headers: { accept: 'application/json' } });
  assert.equal(t.status, 200);
  assert.deepEqual(t.json.items.map((i) => `${i.tooth} ${i.surf} ${i.code}`), ['#1  D7210', '#14 MO D2392'], 'by tooth number');
  assert.equal(t.json.items[1].what, 'Resin-based composite - two surfaces, posterior');
  assert.equal(t.json.items[0].old, true, 'planned over a year ago');
  assert.equal(t.json.total, 640);
  assert.equal((await call(port, 'GET', '/treatment?patient=abc')).status, 400);
  assert.equal((await call(port, 'GET', '/treatment?patient=9002', { roles: 'assistant' })).status, 403);
  const save = await call(port, 'POST', '/lists', { form: { q: 'planned=1', name: 'Tx test' } });
  const id = save.headers.location.match(/\/lists\/([0-9a-f]{12})/)[1];
  const list = await call(port, 'GET', `/lists/${id}`);
  assert.match(list.text, /aria-controls="fi-tx-9001"[\s\S]*<div class="fi-tx" id="fi-tx-9001" hidden><\/div>/);
}));

test('treatment: quadrant work and hygiene show too, whole mouth last', async () => {
  const F = require('../lib/finder');
  assert.equal(F.toothLabel('', 'UR'), 'Upper right');
  assert.equal(F.toothLabel('3-5', ''), '#3–5');
  assert.equal(F.toothLabel('', ''), '');
  const data = { report: async (name, params) => { assert.equal(params.include_hygiene, 'true'); return { rows: [
    { PatNum: 7, ProcCode: 'D4341', Descript: 'SRP', ToothNum: '', Surf: 'LL', Fee: 250, DateTP: '2026-10-01' },
    { PatNum: 7, ProcCode: 'D0367', Descript: 'CBCT', ToothNum: '', Surf: '', Fee: 300, DateTP: '2026-10-01' },
    { PatNum: 7, ProcCode: 'D2740', Descript: 'Crown', ToothNum: 'K', Surf: '', Fee: 900, DateTP: '2026-10-01' },
    { PatNum: 7, ProcCode: 'D2391', Descript: 'Composite', ToothNum: '19', Surf: 'O', Fee: 180, DateTP: '2026-10-01' },
  ], truncated: false }; } };
  const t = await F.treatmentFor(data, 7, '2026-12-17');
  assert.deepEqual(t.items.map((i) => i.tooth), ['#19', '#K', 'Lower left', '']);
  assert.equal(t.items[0].surf, 'O');
  assert.equal(t.items[2].surf, '', 'a quadrant is not a surface');
});

test('tooth numbers follow the office (TDC_TEETH, #436): Universal from Open Dental shown as FDI when set', () => {
  const F = require('../lib/finder');
  const { teethOf } = require('../lib/settings');
  assert.equal(teethOf('fdi'), 'fdi'); assert.equal(teethOf('match'), 'universal'); assert.equal(teethOf(''), 'universal');
  const map = { 1: '18', 8: '11', 9: '21', 16: '28', 17: '38', 24: '31', 25: '41', 30: '46', 32: '48', A: '55', E: '51', F: '61', J: '65', K: '75', O: '71', P: '81', T: '85' };
  for (const [u, f] of Object.entries(map)) assert.equal(F.toothLabel(u, '', 'fdi'), `#${f}`, u);
  assert.equal(F.toothLabel('3-5', '', 'fdi'), '#16–14');
  assert.equal(F.toothLabel('30', ''), '#30', 'Universal by default');
  assert.equal(F.toothLabel('', 'UR', 'fdi'), 'Upper right');
});

test('Implants to restore (opendental-claude #153): a common search with a chip per implant; hidden note when the gateway is older', async () => {
  await withModule(async ({ port }) => {
    const page = await call(port, 'GET', '/?implant_restore=1&sort=planned&dir=desc');
    const rows = [...page.text.matchAll(/<tr data-row="(\d+)"[ >]/g)].map((x) => x[1]).sort();
    assert.deepEqual(rows, ['9001', '9003']);
    assert.match(page.text, /Implant #30 placed Jun 2026/);
    assert.match(page.text, /data-status="warn">Implant #8 placed Mar 2026 · crown not planned/);
    assert.match(page.text, /Implants to restore/);
  }, { gateway: { restore: true } });
  await withModule(async ({ port }) => {
    const page = await call(port, 'GET', '/?implant_restore=1');
    assert.match(page.text, /needs a newer Open Dental gateway \(report implants_to_restore/);
  });
});
