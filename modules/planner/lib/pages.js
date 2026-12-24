'use strict';
const { MIC_CHOICES, MODELS } = require('./whisper');
const { GROUPS: WORD_GROUPS } = require('./words');
// HTML for every page. Shared look only (CONTRACT §6, DESIGN.md): /shared/tdc.css,
// /shared/shell.js, data-module="planner" (magenta accent), .tdc-* classes.
// No inline scripts; every value is escaped.

// The office time zone: from the Dashboard's X-TDC-Office header (CONTRACT §3),
// else TZ, else Pacific.
let TZ = process.env.TZ || 'America/Los_Angeles';
function setTimeZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); TZ = tz; return true; } catch { return false; }
}
const getTimeZone = () => TZ;

// The office's tooth numbering: Open Dental's own (TDC_TEETH from the Dashboard, #436).
// Teeth are kept in Universal, as Open Dental stores them; T() shows them the office's way.
const teeth = require('./teeth');
const order = require('./order');
const examNote = require('../public/examnote');
const predict = require('../public/predict');
// The version in the stylesheet and script addresses, so a browser never keeps last version's copy.
const ASSET_V = require('../package.json').version;
let NB = 'universal';
const setNumbering = (system) => { NB = system === 'fdi' ? 'fdi' : 'universal'; };
const T = (u) => teeth.show(u, NB);
const TR = (r) => teeth.showRange(r, NB);
const hintPlan = () => (NB === 'fdi' ? 'For example: “Crown on three six, MOD composite on one six, phase two. Bitewings next visit.”' : 'For example: “Crown on thirty, MOD composite on three, phase two. Bitewings next visit.”');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const rowDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TZ }) : '');
const rowTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }) : '');
const ymdDate = (ymd) => (ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
const money = (n) => (n === null || n === undefined || Number.isNaN(Number(n)) ? '' : `$${Number(n).toFixed(2)}`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function patientName(p) {
  if (!p) return '';
  const first = p.Preferred && p.Preferred !== p.FName ? `${p.FName} “${p.Preferred}”` : p.FName;
  return `${first} ${p.LName}`; // DESIGN §5: first name first, never "Last, First"
}

function actions(who, current, { canSettings }) {
  const b = esc(who.base);
  const btn = (kind, icon, label, href) => `<a class="tdc-hbtn" data-kind="${kind}" data-icon="${icon}" href="${b}${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="tdc-actions" aria-label="Page actions">
${btn('new', 'plus', 'New dictation', '/')}
${btn('log', 'history', 'History', '/history')}

</nav>`;
}

function layout(who, { title, current = '', canSettings = false, patNum = null }, inner) {
  // DESIGN §5: never a patient's name in the title (browser history); one patient's page shows their number.
  if (patNum) title = `Pt #${patNum}`;
  const b = esc(who.base);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(title)}${String(title).includes('Treatment Planner') ? '' : ' · Treatment Planner'}</title>
<link rel="stylesheet" href="/shared/tdc.css">
<link rel="stylesheet" href="${b}/static/planner.css?v=${ASSET_V}">
<script src="/shared/shell.js" defer></script>
<script src="${b}/static/examnote.js?v=${ASSET_V}" defer></script>
<script src="${b}/static/predict.js?v=${ASSET_V}" defer></script>
<script src="${b}/static/planner.js?v=${ASSET_V}" defer></script>
</head>
<body data-module="planner">
<main class="tdc-main">
${actions(who, current, { canSettings })}
${inner}
</main>
</body></html>`;
}

function pagehead({ icon, title, count = '', help = '', status = '', celebrate = '' }) {
  // celebrate: the Dashboard shell plays that sound once when the person's own action led here (Ryan, 2026-12-14).
  return `<header class="tdc-pagehead"${status ? ` data-status="${status}"` : ''}${celebrate ? ` data-tdc-celebrate="${celebrate}"` : ''}>
  <h2><span data-icon="${icon}"></span>${esc(title)}</h2>
  ${count ? `<span class="tdc-count">${esc(count)}</span>` : ''}
  ${help ? `<p class="tdc-help">${esc(help)}</p>` : ''}
</header>`;
}

function callout(status, title, body = '') {
  const icon = status === 'ok' ? 'check' : status === 'info' ? 'pending' : 'alert';
  return `<div class="tdc-callout" data-status="${status}" role="${status === 'alert' ? 'alert' : 'status'}"><span data-icon="${icon}"></span><div><strong>${esc(title)}</strong>${body}</div></div>`;
}

function pausedPage(who, opts, reason) {
  return layout(who, { title: 'Paused', ...opts }, `${pagehead({ icon: 'alert', title: 'Treatment Planner is paused', status: 'alert' })}
${callout('alert', 'Not showing patient information right now', `${esc(reason)} It checks again every few minutes.`)}`);
}

// ---------------------------------------------------------------- home: dictate
/** Open in Flex (DESIGN §5, #335/#374): Flex's small mark, new tab; only when the Dashboard sent FLEX_URL. PatNum only. */
function flexBtn(flex, patNum) {
  if (!flex || !Number(patNum)) return '';
  return `<a class="tdc-btn tdc-flex" href="${esc(flex)}/#/pats/details/${Number(patNum)}" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex (opens in a new tab)" title="Open in Flex"><img src="/shared/flex-mark.png" alt="" width="22" height="22"></a>`;
}

function patientRow(p, { href, action, flex = '' }) {
  return `<div class="tdc-row" data-status="accent" data-tdc-patient="${esc(p.PatNum)}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(patientName(p))} <span class="tdc-id">#${esc(p.PatNum)}</span></p>
    <div class="tdc-row-chips">${p.Birthdate && p.Birthdate !== '0001-01-01' ? `<span class="tdc-chip tdc-mono">Born ${esc(p.Birthdate)}</span>` : ''}${p.PatStatus && p.PatStatus !== 'Patient' ? `<span class="tdc-chip" data-status="warn">${esc(p.PatStatus)}</span>` : ''}</div>
  </div>
  <div class="tdc-row-act">${flexBtn(flex, p.PatNum)}<a class="tdc-btn${action === 'Choose' ? ' tdc-btn-primary' : ''}" href="${esc(href)}">${esc(action)}</a></div>
</div>`;
}

function waitingRows(who, drafts, nameOf, canConfirm, flex = '') {
  if (!drafts.length) return '<div class="tdc-empty"><p>Nothing waiting</p>Drafts show up here until someone confirms or discards them.</div>';
  return drafts.map((d) => {
    const mine = d.dictatedBy.user === who.user;
    const lines = d.kind === 'plan' ? plural(d.plan.items.length, 'line') : '';
    const problems = d.kind === 'plan' ? d.plan.items.filter((l) => !l.written && l.problems.length).length : 0;
    return `<div class="tdc-row" data-status="${problems ? 'warn' : 'new'}" data-tdc-patient="${esc(d.patNum)}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(nameOf(d.patNum))} <span class="tdc-id">#${esc(d.patNum)}</span></p>
    <div class="tdc-row-chips"><span class="tdc-chip">${d.kind === 'plan' ? 'Treatment plan' : 'Note'}</span>${d.kind === 'plan' ? `<span class="tdc-chip">${esc(lines)}</span>` : ''}${problems ? `<span class="tdc-chip" data-status="warn">${plural(problems, 'line')} to fix</span>` : ''}${mine ? '<span class="tdc-chip" data-status="info">Mine</span>' : ''}</div>
    <div class="tdc-row-sub">Dictated by <strong>${esc(d.dictatedBy.name)}</strong></div>
  </div>
  <div class="tdc-row-side"><div>${esc(rowDate(d.createdAt))}</div><div>${esc(rowTime(d.createdAt))}</div></div>
  <div class="tdc-row-act">${flexBtn(flex, d.patNum)}<a class="tdc-btn${canConfirm ? ' tdc-btn-primary' : ''}" href="${esc(who.base)}/draft/${esc(d.id)}">${canConfirm ? 'Review' : 'Open'}</a></div>
</div>`;
  }).join('\n');
}

/** A day's patients: one tap picks the patient (no typing names). Today by default;
 * ‹ Previous day / Next day › and a date box (30 days back, 14 ahead; Ryan, 2026-12-16). */
function todayList(who, today, nameOf, flex = '') {
  if (!today) return '';
  const b = esc(who.base);
  const isToday = !today.day || today.day === today.today;
  const dayQ = (d) => (d && d !== today.today ? `${b}/?day=${esc(d)}#today` : `${b}/#today`);
  const off = (t) => `<span class="tdc-btn" aria-disabled="true">${t}</span>`;
  // The shared date bar (DESIGN §5, 2026-12-22); the shell opens a picked date at once.
  const nav = today.day ? `<nav class="tdc-datebar" aria-label="Choose the day">
  ${today.prev ? `<a class="tdc-btn" href="${dayQ(today.prev)}" rel="prev" aria-label="Previous day">‹ Prev</a>` : off('‹ Prev')}
  <form class="tdc-datebar-pick" method="get" action="${b}/"><input type="date" name="day" aria-label="Pick a day" value="${esc(today.day)}" min="${esc(today.min)}" max="${esc(today.max)}"><button class="tdc-btn tdc-datebar-go" type="submit">Go</button></form>
  ${today.next ? `<a class="tdc-btn" href="${dayQ(today.next)}" rel="next" aria-label="Next day">Next ›</a>` : off('Next ›')}
  ${isToday ? '' : `<a class="tdc-btn tdc-btn-primary" href="${b}/#today">Today</a>`}
</nav>` : '';
  if (today.error) return `${nav}${callout('warn', 'Schedule', esc(today.error))}`;
  const rows = today.rows.map((a) => `<div class="tdc-row" data-tdc-patient="${esc(a.patNum)}">
  <div class="tdc-row-main"><p class="tdc-row-title">${esc(nameOf(a.patNum) || `#${a.patNum}`)}</p>
    <div class="tdc-row-chips"><span class="tdc-chip">${esc(a.time)}</span>${a.procedures ? `<span class="tdc-chip">${esc(String(a.procedures).slice(0, 80))}</span>` : ''}</div></div>
  <div class="tdc-row-act">${flexBtn(flex, a.patNum)}<a class="tdc-btn" href="${b}/?pat=${esc(a.patNum)}">Choose</a></div>
</div>`).join('\n');
  const title = isToday ? "Today's patients" : `Patients on ${ymdDate(today.day)}`;
  return `${nav}
<section class="tdc-list" aria-label="${esc(title)}" id="today">
<h3 class="tdc-gh" data-nofold><span>${esc(title)}</span><span class="tdc-gcount">${today.rows.length}</span></h3>
${rows || `<div class="tdc-empty"><p>No appointments ${isToday ? 'today' : 'that day'}.</p>Try another day, or find any patient above.</div>`}
</section>`;
}

function homePage(who, opts, { micReady = false, patient, search, results, dictation, error, notice, drafts, nameOf, canConfirm, today = null }) {
  const b = esc(who.base);
  let step1;
  if (patient) {
    step1 = `<section class="tdc-list" aria-label="Patient">
<h3 class="tdc-gh" data-nofold><span>Patient</span></h3>
${patientRow(patient, { href: `${who.base}/`, action: 'Change', flex: opts.flex })}
<div class="tdc-btn-row tdc-patlinks"><a class="tdc-btn" data-tdc-needs="notes" data-icon="note" href="${String(who.base || '').replace(/\/[^/]+$/, '')}/notes/?pat=${esc(patient.PatNum)}">Start note</a><a class="tdc-btn" data-tdc-needs="daysheet" data-icon="calendar" href="${String(who.base || '').replace(/\/[^/]+$/, '')}/daysheet/patient?patient=${esc(patient.PatNum)}">Open in Daysheet</a></div>
</section>`;
  } else {
    const list = results === null ? '' : results.length
      ? `<section class="tdc-list" aria-label="Matching patients"><h3 class="tdc-gh" data-nofold><span>Matching patients</span><span class="tdc-gcount">${results.length}</span></h3>${results.map((p) => patientRow(p, { href: `${who.base}/?pat=${p.PatNum}`, action: 'Choose', flex: opts.flex })).join('\n')}</section>`
      : `<div class="tdc-empty"><p>No patients match “${esc(search)}”</p>Try the last name only, “Last, First”, or the patient number. <a href="${b}/">Clear search</a></div>`;
    step1 = `<form class="tdc-find" method="get" action="${b}/" role="search" autocomplete="off">
  <input type="search" name="q" value="${esc(search || '')}" placeholder="Find the patient: last name, “Last, First” or patient #" aria-label="Find the patient" autofocus>
  <button class="tdc-btn tdc-btn-primary" type="submit">Find</button>
</form>
${list}`;
  }

  const form = patient ? `<form class="tdc-dictate" method="post" action="${b}/draft" autocomplete="off" id="dictate-form">
  <input type="hidden" name="pat" value="${esc(patient.PatNum)}">
  <input type="hidden" name="kind" value="plan">
  <p class="tdc-muted">Dictate findings and the treatment plan. Notes are written in <a class="tdc-link" href="/m/notes/?pat=${esc(patient.PatNum)}">Smart Notes</a>.</p>
  <label class="tdc-dictate-label" for="dictation">Dictation</label>
  <input type="hidden" name="source" id="text-source" value="typed">
  <input type="hidden" name="openedAt" value="${Date.now()}">
  <input type="hidden" name="micEdited" id="mic-edited" value="0">
  <input type="hidden" name="micSeconds" id="mic-seconds" value="0">
  <textarea id="dictation" name="dictation" class="tdc-dictation" rows="9" maxlength="8000" autofocus spellcheck="false" autocorrect="off" autocomplete="off"
    placeholder="Tap here and dictate with Wispr Flow, or type" aria-describedby="dictation-hint">${esc(dictation || '')}</textarea>
  ${micReady ? `<div class="tdc-btn-row tdc-mic-row">
    <button class="tdc-btn" type="button" id="mic-btn" data-url="${b}/transcribe" aria-pressed="false"><span data-icon="mic"></span> <span id="mic-label">Office mic</span></button>
    <meter id="mic-level" min="0" max="1" value="0" hidden aria-label="Mic level"></meter>
    <span class="tdc-muted" id="mic-status" role="status" aria-live="polite">Tap, speak, tap again. The words show in the box as you talk; nothing is kept.</span>
  </div>
` : ''}
  <p class="tdc-muted tdc-dictate-hint" id="dictation-hint">${esc(hintPlan())}</p>
  <div class="tdc-btn-row">
    <button class="tdc-btn tdc-btn-primary tdc-btn-big" type="submit" id="draft-btn"><span data-icon="edit"></span> Draft</button>
    <button class="tdc-btn" type="button" id="clear-btn">Discard</button>
    <span class="tdc-muted" id="draft-status" role="status" aria-live="polite"></span>
  </div>
</form>` : '';

  return layout(who, { title: 'New dictation', current: '/', ...opts, patNum: patient ? patient.PatNum : null }, `${pagehead({ icon: 'clipboard', title: 'New dictation', count: patient ? `#${patient.PatNum}` : '', help: 'Pick the patient, dictate the findings and treatment plan with Wispr Flow or the office mic (or type), then tap Draft. Notes are written in Smart Notes. Claude makes a draft for you to check. Nothing goes into Open Dental until a doctor, hygienist or owner taps Confirm.' })}
${error ? callout('alert', 'Couldn\'t make a draft', `${esc(error)}`) : ''}
${notice ? callout('ok', notice) : ''}
${step1}
${patient ? '' : todayList(who, today, nameOf, opts.flex)}
${form}
<section class="tdc-list" aria-label="Waiting for Confirm" id="waiting">
<h3 class="tdc-gh" data-status="new"><span>Waiting for Confirm</span><span class="tdc-gcount">${drafts.length}</span></h3>
${waitingRows(who, drafts, nameOf, canConfirm, opts.flex)}
</section>`);
}

// ---------------------------------------------------------------- draft review
function prioritySelect(name, value, priorities) {
  return `<select name="${name}" aria-label="Priority"><option value="0">No priority</option>${priorities.map((d) => `<option value="${d.defNum}"${d.defNum === value ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`;
}

/** "Finding" or "with D2740" (a bundle line), as a chip. */
function kindChip(line) {
  if (line.kind === 'finding') return '<span class="tdc-chip" data-status="warn">Finding · charted as a condition</span>';
  if (line.optional) return '';
  if (line.bundleOf) return `<span class="tdc-chip" data-status="info">With ${esc(line.bundleOf)} (code bundle)</span>`; // one text run: the chip is a flex box, which drops spaces between parts
  return '';
}

function dxSelect(name, value, diagnoses) {
  return `<select name="${name}" aria-label="Diagnosis"><option value="0">Pick a diagnosis</option>${diagnoses.map((d) => `<option value="${d.defNum}"${d.defNum === value ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`;
}

/** "buildup" for D2950's "Core buildup, including any pins", else the code's own name. */
function extraName(line) {
  const d = String(line.descript || '').trim();
  if (/build\s*-?\s*up/i.test(d)) return 'buildup';
  return d ? d.charAt(0).toLowerCase() + d.slice(1, 60) : line.procCode;
}

/** One plan line as the exam note sees it (public/examnote.js); the same values sit on the line as data-* for the page script. */
function noteModel(line, priorities, diagnoses) {
  const pri = priorities.find((d) => d.defNum === line.priorityDefNum);
  const dx = diagnoses.find((d) => d.defNum === line.dxDefNum);
  return {
    kind: line.kind === 'finding' ? 'finding' : 'plan', code: line.procCode || '', descript: line.descript || '',
    tooth: line.tooth ? T(line.tooth) : '', surfaces: line.surfaces || '', range: line.toothRange ? TR(line.toothRange) : '',
    priority: pri ? pri.name : '', dx: dx ? dx.name : '', reason: line.reason || '', visit: line.visit || 0,
    optionB: line.option === 'B', off: !!(line.optional && line.off), seat: !!(line.bundleOf && /^N/i.test(line.procCode || '')),
  };
}
/** The line's exam-note values for the page script; it reads the edited fields over them. */
function noteAttrs(m) {
  return `data-note="${esc(JSON.stringify(m))}"`;
}

/**
 * One value on a plan line, shown as plain text (Ryan, 2026-12-15): tap it to change it.
 * The field sits beside it, hidden, so the form always sends it. A value with a problem
 * opens by itself, outlined, so the doctor sees what needs checking.
 */
function ed(label, shown, control, { check = false, more = false, empty = false, cls = '', guess = false } = {}) {
  return `<span class="tdc-ed${check ? ' is-check' : ''}${empty ? ' is-empty' : ''}${guess ? ' is-guess' : ''}${cls ? ` ${cls}` : ''}"${more ? ' data-more hidden' : ''}><button type="button" class="tdc-ed-val" aria-label="Change ${esc(label)}${guess ? ' (filled in for you)' : ''}"${guess ? ' title="Filled in by Treatment Planner. Tap to change."' : ''}${check ? ' hidden' : ''}>${shown}</button><span class="tdc-ed-ctl"${check ? '' : ' hidden'}><span class="tdc-ed-name">${esc(label)}</span>${control}</span></span>`;
}

/** Which values a line's problems point at (lib/drafting.js lineProblems). */
function problemFields(problems) {
  const f = new Set();
  for (const p of problems || []) {
    if (/procedure code|code list/i.test(p)) f.add('code');
    if (/range|list of teeth/i.test(p)) f.add('range');
    else if (/tooth/i.test(p)) f.add('tooth');
    if (/surface/i.test(p)) f.add('surfaces');
    if (/priority/i.test(p)) f.add('priority');
    if (/diagnosis/i.test(p)) f.add('dx');
    if (/note/i.test(p)) f.add('note');
  }
  return f;
}

const shortName = (t) => { const x = String(t || '').replace(/\s+/g, ' ').trim().split(/,\s/)[0]; return x.length > 40 ? `${x.slice(0, 39)}…` : x; };

/**
 * One line of the draft, compact: code, name and surfaces, then priority and diagnosis as
 * plain words. The tooth is the block's own number, so it isn't asked for again (Ryan, 2026-12-15).
 * `inGroup` is true when the block already names the tooth or teeth.
 */
/** Tappable choices (bubbles) that set one hidden field: surfaces (several), arch or quadrant (one). */
function bubbles(name, value, options, { multi = false, sep = '' } = {}) {
  const parts = sep ? String(value || '').split(sep) : null;
  const on = (o) => (parts ? parts.includes(o.v) : multi ? String(value || '').includes(o.v) : value === o.v);
  return `<span class="tdc-bubbles" data-bubbles="${multi ? 'multi' : 'one'}"${sep ? ` data-sep="${esc(sep)}"` : ''} data-field="${esc(name)}">${options.map((o) => `<button type="button" class="tdc-bubble" data-v="${esc(o.v)}" aria-pressed="${on(o) ? 'true' : 'false'}"${o.t ? ` title="${esc(o.t)}"` : ''}>${esc(o.l || o.v)}</button>`).join('')}</span><input type="hidden" name="${esc(name)}" value="${esc(value || '')}">`;
}
const AREA_OPTIONS = {
  arch: [{ v: 'U', l: 'Max', t: 'Maxillary (upper)' }, { v: 'L', l: 'Mand', t: 'Mandibular (lower)' }],
  quad: [{ v: 'UR' }, { v: 'UL' }, { v: 'LL' }, { v: 'LR' }],
  sextant: ['1', '2', '3', '4', '5', '6'].map((v) => ({ v, t: `Sextant ${v}` })),
};
const areaShown = (v) => ({ U: 'Max', L: 'Mand' }[v] || (/^[1-6]$/.test(v) ? `Sextant ${v}` : v));

function planLine(line, i, priorities, diagnoses = [], inGroup = true, findingNames = [], fee = null) {
  const nm = noteModel(line, priorities, diagnoses);
  const finding = line.kind === 'finding';
  if (line.written) {
    return `<div class="tdc-ln is-done" ${noteAttrs(nm)}><input type="hidden" name="l${i}.id" value="${esc(line.id)}"><span class="tdc-ln-what"><b class="tdc-mono">${esc(line.procCode)}</b> ${esc(shortName(line.descript))}${line.surfaces ? ` ${esc(line.surfaces)}` : ''}</span> <span class="tdc-chip" data-status="ok">Written</span></div>`;
  }
  const left = !!(line.optional && line.off);
  const bad = !left && line.problems.length > 0;
  const pf = bad ? problemFields(line.problems) : new Set();
  const area = String(line.treatArea || '').toLowerCase();
  const seat = !!(line.bundleOf && /^N/i.test(line.procCode || ''));
  const muted = (t) => `<span class="tdc-ed-add">${esc(t)}</span>`;
  const parts = [];
  // What: the code and its short name; surfaces right after.
  parts.push(ed('code', line.procCode ? `<b class="tdc-mono">${esc(line.procCode)}</b>` : muted('+ code'),
    `<input name="l${i}.procCode" value="${esc(line.procCode)}" class="tdc-mono" maxlength="15" autocapitalize="characters" size="8">`,
    { check: pf.has('code'), empty: !line.procCode, guess: !!(line.guessed && line.guessed.code) }));
  if (!line.optional) parts.push(`<span class="tdc-ln-name">${line.descript ? esc(shortName(line.descript)) : line.procCode ? '<span class="tdc-muted">unknown code</span>' : ''}</span>`);
  const showTooth = pf.has('tooth') || (!inGroup && (line.tooth || area === 'tooth' || area === 'surf'));
  parts.push(ed('tooth', line.tooth || line.toothBad ? `#${esc(line.toothBad || T(line.tooth))}` : muted('+ tooth'),
    `<input name="l${i}.tooth" value="${esc(line.toothBad || T(line.tooth))}" class="tdc-mono" maxlength="4" autocapitalize="characters" size="4">`,
    { check: pf.has('tooth'), more: !showTooth }));
  // Surfaces only for codes that take them (Ryan, 2026-12-16): tap the bubbles; the code follows.
  const g = line.guessed || {};
  if (area === 'surf' || (!area && (line.surfaces || pf.has('surfaces')))) {
    const opts = predict.surfacesFor(line.tooth).map((v) => ({ v, t: { M: 'Mesial', O: 'Occlusal', I: 'Incisal', D: 'Distal', B: 'Buccal', F: 'Facial', L: 'Lingual', V: 'Class V' }[v] }));
    parts.push(ed('surfaces', line.surfaces ? esc(line.surfaces) : '<span class="tdc-ed-need">Pick surfaces</span>',
      bubbles(`l${i}.surfaces`, line.surfaces, opts, { multi: true }),
      { check: pf.has('surfaces') || (!line.surfaces && area === 'surf'), guess: !!g.surfaces, cls: 'tdc-ed-bubbles' }));
  } else parts.push(`<input type="hidden" name="l${i}.surfaces" value="">`);
  // Arch, quadrant or sextant: two to six bubbles.
  if (AREA_OPTIONS[area]) {
    parts.push(ed(area === 'arch' ? 'arch' : area === 'quad' ? 'quadrant' : 'sextant', line.area ? esc(areaShown(line.area)) : `<span class="tdc-ed-need">${area === 'arch' ? 'Max or Mand?' : 'Which?'}</span>`,
      bubbles(`l${i}.area`, line.area, AREA_OPTIONS[area]),
      { check: !line.area, guess: !!g.area, cls: 'tdc-ed-bubbles' }));
  } else parts.push(`<input type="hidden" name="l${i}.area" value="">`);
  const isRange = !!(line.toothRange || line.rangeBad || area === 'toothrange');
  const partialArch = /partial|flipper|interim/i.test(line.descript || '') ? (/maxill/i.test(line.descript) ? 'U' : /mandib/i.test(line.descript) ? 'L' : predict.archOf((line.toothRange || '').split(',')[0])) : '';
  if (isRange && partialArch) {
    // A partial: tap the teeth it replaces (Ryan, 2026-12-18); filled in from the missing teeth.
    const nums = partialArch === 'U' ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] : [31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18];
    const have = String(line.toothRange || '').split(',');
    const opts = nums.map((n) => ({ v: T(String(n)), t: `Tooth ${T(String(n))}` }));
    const value = nums.filter((n) => have.includes(String(n))).map((n) => T(String(n))).join(',');
    parts.push(ed('teeth', value ? `#${esc(value)}` : '<span class="tdc-ed-need">Which teeth?</span>',
      bubbles(`l${i}.toothRange`, value, opts, { multi: true, sep: ',' }),
      { check: pf.has('range') || !value, guess: !!(line.guessed && line.guessed.range), cls: 'tdc-ed-bubbles tdc-ed-teeth' }));
  } else if (isRange) {
    parts.push(ed('teeth', line.toothRange || line.rangeBad ? `#${esc(line.rangeBad || TR(line.toothRange))}` : muted('+ teeth'),
      `<input name="l${i}.toothRange" value="${esc(line.rangeBad || TR(line.toothRange))}" class="tdc-mono" maxlength="120" size="14" placeholder="${NB === 'fdi' ? '15,14,13' : '3,4,5'}">`,
      { check: pf.has('range'), more: inGroup && !pf.has('range') && !!line.toothRange }));
  } else parts.push(`<input type="hidden" name="l${i}.toothRange" value="">`);
  // Why and how urgent: priority and diagnosis as words.
  const meta = [];
  if (finding) {
    parts.push(`<input type="hidden" name="l${i}.priorityDefNum" value="0"><input type="hidden" name="l${i}.dxDefNum" value="${esc(line.dxDefNum || 0)}"><input type="hidden" name="l${i}.visit" value="0"><input type="hidden" name="l${i}.reason" value="">`);
  } else {
    const pri = priorities.find((d) => d.defNum === line.priorityDefNum);
    meta.push(ed('priority', pri ? `Priority ${esc(pri.name)}` : muted('+ priority'), prioritySelect(`l${i}.priorityDefNum`, line.priorityDefNum, priorities), { check: pf.has('priority'), empty: !pri }));
    if (diagnoses.length && !/^N/i.test(line.procCode || '')) {
      // Missing and needed: says so in amber, so it's easy to spot (Ryan, 2026-12-16).
      const dx = diagnoses.find((d) => d.defNum === line.dxDefNum);
      const need = !dx && line.needsDx !== false;
      // One-tap likely diagnoses from the finding on the tooth and the kind of code (Ryan, 2026-12-16).
      const sug = predict.suggestDx(line.procCode, findingNames, diagnoses, 3).list.filter((d) => d.defNum !== line.dxDefNum);
      const chips = sug.length ? `<span class="tdc-dx-chips">${sug.map((d) => `<button type="button" class="tdc-bubble" data-dx="${esc(d.defNum)}">${esc(d.name)}</button>`).join('')}</span><span class="tdc-ed-name">or</span>` : '';
      meta.push(ed('diagnosis', dx ? esc(dx.name) : need ? '<span class="tdc-ed-need">Needs diagnosis</span>' : muted('+ diagnosis'), `${chips}${dxSelect(`l${i}.dxDefNum`, line.dxDefNum, diagnoses)}`, { check: pf.has('dx'), empty: !dx, guess: !!g.dx, cls: 'tdc-ed-dx' }));
    } else meta.push(`<input type="hidden" name="l${i}.dxDefNum" value="${esc(line.dxDefNum || 0)}">`);
    meta.push(ed('visit', line.visit ? `visit ${esc(line.visit)}` : muted('+ visit'), `<input name="l${i}.visit" type="number" min="0" max="20" inputmode="numeric" value="${esc(line.visit || '')}" class="tdc-ed-num">`, { more: !line.visit }));
    meta.push(ed('why', line.reason ? esc(line.reason) : muted('+ why'), `<input name="l${i}.reason" value="${esc(line.reason || '')}" maxlength="200" size="24" placeholder="e.g. fractured MO cusp">`, { more: !line.reason, cls: 'tdc-ed-text' }));
    meta.push(ed('plan or Option B', line.option === 'B' ? '<i>Option B</i>' : muted('+ Option B'), `<select name="l${i}.option"><option value=""${line.option === 'B' ? '' : ' selected'}>Plan</option><option value="B"${line.option === 'B' ? ' selected' : ''}>Option B (saved plan)</option></select>`, { more: line.option !== 'B' }));
  }
  if (fee !== null && !finding) meta.push(`<span class="tdc-ln-fee" title="Fee from the office fee schedule">${dollars(fee)}</span>`);
  meta.push(ed('note', line.note ? esc(line.note.length > 50 ? `${line.note.slice(0, 49)}…` : line.note) : muted('+ note'), `<input name="l${i}.note" value="${esc(line.note)}" maxlength="2000" size="28">`, { check: pf.has('note'), more: !line.note && !pf.has('note'), cls: 'tdc-ed-text' }));
  const extra = line.optional ? `<label class="tdc-ln-extra"><input type="checkbox" name="l${i}.on" value="1"${line.off ? '' : ' checked'}> Add ${esc(extraName(line))}</label>` : '';
  return `<div class="tdc-ln${bad ? ' is-check' : ''}${left ? ' is-off' : ''}${seat ? ' is-quiet' : ''}" ${noteAttrs(nm)}>
  <input type="hidden" name="l${i}.id" value="${esc(line.id)}">
  <div class="tdc-ln-main">
    <span class="tdc-ln-what">${extra}${parts.join('')}${left ? ' <span class="tdc-muted">(left out)</span>' : ''}${line.bundleOf && !line.optional ? ` <span class="tdc-muted">${seat ? 'seat, ' : ''}with ${esc(line.bundleOf)}</span>` : ''}</span>
    ${meta.length ? `<span class="tdc-ln-meta">${meta.join('')}</span>` : ''}
    <button type="button" class="tdc-ln-more" aria-label="More fields for this line" title="More: tooth, visit, why, Option B, note">⋯</button>
    ${bad ? '<span class="tdc-chip tdc-ln-flag" data-status="warn">Check</span>' : ''}
    <button class="tdc-ln-x" type="submit" name="action" value="remove:${esc(line.id)}" aria-label="Remove ${esc(line.procCode || 'this line')}" title="Remove" formnovalidate>×</button>
  </div>
  ${bad ? `<p class="tdc-ln-problems">${line.problems.map((p) => esc(p)).join(' · ')}</p>` : ''}
</div>`;
}

/**
 * The exam note beside the plan (Ryan, 2026-12-13): findings, diagnosis and planned treatment,
 * tooth by tooth, rebuilt by the page script as lines change. Copy it, or open Smart Notes.
 */
function examPanel(d, priorities, diagnoses, existing = null) {
  // Existing work per tooth, as the page shows teeth (Ryan, 2026-12-16).
  const ex = examNote.existingByTooth(existing || [], (t) => T(t));
  const text = examNote.build(d.plan.items.map((l) => noteModel(l, priorities, diagnoses)), { summary: d.plan.summary, existing: ex });
  return `<aside class="tdc-card tdc-examnote" aria-labelledby="exam-note-title">
  <h3 id="exam-note-title">Exam note</h3>
  <p class="tdc-muted">Tooth by tooth: what's there already, the findings, the diagnosis and the treatment, from the lines as you edit them. Check nothing is missing, then copy it into the visit's note.</p>
  <pre class="tdc-examnote-text" id="exam-note" tabindex="0" aria-live="off" data-existing="${esc(JSON.stringify(ex))}">${esc(text || 'Nothing yet. Lines and findings show here as they are added.')}</pre>
  <div class="tdc-btn-row">
    <button class="tdc-btn" type="button" id="exam-copy">Copy</button>
    <a class="tdc-btn" href="/m/notes/?pat=${esc(d.patNum)}" target="_blank" rel="noopener">Open Smart Notes</a>
  </div>
  <p class="tdc-muted">Confirm adds this note to the plan in Open Dental and, if ticked, pushes it to Smart Notes to start today's visit note.</p>
  <span class="tdc-muted" id="exam-copy-status" role="status" aria-live="polite"></span>
</aside>`;
}

/**
 * The draft, tooth by tooth (Ryan, 2026-12-14): the tooth number, then what's already there
 * (blue), the findings (black) and the treatment being planned (red), one compact block each.
 * Each tooth's fields open with "Edit" (open by itself when a line needs fixing).
 */
/** "$1,572" (whole dollars when even). */
function dollars(n) {
  const v = Number(n) || 0;
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
/** A line's fee, or null: plan lines only, not left-out extras (Ryan, 2026-12-23). */
function feeOf(l, fees) {
  if (!fees || !fees.byCode || l.kind === 'finding' || (l.optional && l.off)) return null;
  const f = fees.byCode[String(l.procCode || '').toUpperCase()];
  return typeof f === 'number' ? f : null;
}
/** Plan and Option B totals, and whether every line had a fee. */
function feeTotals(items, fees) {
  const t = { plan: 0, optionB: 0, missing: 0 };
  for (const l of items) {
    if (l.kind === 'finding' || (l.optional && l.off)) continue;
    const f = feeOf(l, fees);
    if (f === null) { t.missing += 1; continue; }
    if (l.option === 'B') t.optionB += f; else t.plan += f;
  }
  return t;
}
const FEE_FROM = { patient: "the patient's fee schedule", 'insurance plan': "the insurance plan's fee schedule", provider: "the provider's fee schedule" };

function byTooth(items, priorities, diagnoses, existing, fees = null) {
  const groups = new Map();
  const keyOf = (l) => (l.toothRange ? `r:${l.toothRange}` : l.tooth ? `t:${l.tooth}` : 'mouth');
  items.forEach((l, i) => {
    const k = keyOf(l);
    if (!groups.has(k)) groups.set(k, { key: k, tooth: l.tooth, range: l.toothRange, lines: [] });
    groups.get(k).lines.push([l, i]);
  });
  const order = (g) => {
    if (g.key === 'mouth') return [2, 0, ''];
    const first = String(g.range || g.tooth).split(/[,-]/)[0];
    return /^\d+$/.test(first) ? [0, Number(first), ''] : [1, 0, first];
  };
  const sorted = [...groups.values()].sort((a, b) => {
    const x = order(a), y = order(b);
    return x[0] - y[0] || x[1] - y[1] || String(x[2]).localeCompare(String(y[2]));
  });
  const short = shortName;
  const name = (p) => {
    const surf = p.Surf ? ` ${p.Surf}` : '';
    const what = short(p.descript || p.Descript || p.procCode || p.ProcCode);
    // The date it was done (Ryan, 2026-12-16), e.g. "(Mar 3, 2024)"; none when Open Dental has no real date.
    const d = String(p.ProcDate || '').slice(0, 10);
    const yr = /^\d{4}-\d{2}-\d{2}$/.test(d) && d > '1900' ? ` (${new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })})` : '';
    return `${what}${surf}${yr}`;
  };
  return sorted.map((g) => {
    const label = g.key === 'mouth' ? 'Mouth' : g.range ? `#${TR(g.range)}` : `#${T(g.tooth)}`;
    const teethHere = g.range ? String(g.range).split(',').flatMap((x) => { const m = x.match(/^(\d+)-(\d+)$/); if (!m) return [x]; const out = []; for (let n = Number(m[1]); n <= Number(m[2]); n++) out.push(String(n)); return out; }) : g.tooth ? [String(g.tooth)] : [];
    const ex = existing === null ? null : (existing || []).filter((p) => teethHere.includes(String(p.ToothNum)));
    const inGroup = g.key !== 'mouth';
    const findings = g.lines.filter(([l]) => l.kind === 'finding');
    const plan = g.lines.filter(([l]) => l.kind !== 'finding');
    const bad = g.lines.some(([l]) => !l.written && l.problems && l.problems.length && !(l.optional && l.off));
    const done = g.lines.every(([l]) => l.written);
    const fNames = findings.map(([l]) => l.descript || l.procCode);
    const rows = (list) => list.map(([l, i]) => planLine(l, i, priorities, diagnoses, inGroup, fNames, feeOf(l, fees))).join('\n');
    // Values filled in for you on this tooth: one tap says they're right (Ryan, 2026-12-16).
    const guesses = g.lines.filter(([l]) => !l.written && l.guessed && Object.keys(l.guessed).length).length;
    return `<div class="tdc-tooth"${bad ? ' data-check' : ''}${done ? ' data-done' : ''}>
  <div class="tdc-tooth-num">${esc(label)}${guesses ? `<button class="tdc-btn tdc-looks-right" type="submit" name="action" value="accept:${esc(g.key)}" formnovalidate title="The underlined values on this tooth were filled in for you. Tap if they're right.">Looks right</button>` : ''}</div>
  <div class="tdc-tooth-body">
    ${ex && ex.length ? `<div class="tdc-tx tdc-tx-existing"><span class="tdc-tx-h">Existing</span><div class="tdc-tx-list">${ex.map((p) => esc(name(p))).join(' · ')}</div></div>` : ''}
    ${findings.length ? `<div class="tdc-tx tdc-tx-finding"><span class="tdc-tx-h">Findings</span><div class="tdc-tx-list">${rows(findings)}</div></div>` : ''}
    ${plan.length ? `<div class="tdc-tx tdc-tx-plan"><span class="tdc-tx-h">Treatment</span><div class="tdc-tx-list">${rows(plan)}</div></div>` : ''}
  </div>
</div>`;
  }).join('\n');
}

/**
 * Order of treatment (Ryan, 2026-12-15): visits in order, each tooth's lines as one thing to
 * drag. Dragging saves at once; a visit sets each line's office priority (visit 1 → first
 * priority). Suggest order regroups by chief complaint, depth, area and neighbouring teeth.
 */
function orderSection(items, priorities, fees = null) {
  order.fillVisits(items, priorities);
  const gs = order.groups(items);
  if (!gs.length) return '';
  const label = (g) => {
    const where = g.key === 'mouth' ? 'Mouth' : g.key.startsWith('r:') ? `#${TR(g.key.slice(2))}` : `#${T(g.key.slice(2))}`;
    const what = g.lines.filter((l) => !(l.bundleOf && /^N/i.test(l.procCode || '')) && !(l.optional && l.off))
      .map((l) => `<b class="tdc-mono">${esc(l.procCode || '?')}</b> ${esc(shortName(l.descript))}${l.surfaces ? ` ${esc(l.surfaces)}` : ''}`).join(' + ');
    return `<span class="tdc-ord-tooth">${esc(where)}</span> <span class="tdc-ord-what">${what || '<span class="tdc-muted">left out</span>'}</span>`;
  };
  const visits = [...new Set(gs.map((g) => g.visit || 0))];
  const rows = [];
  let n = 0;
  for (const v of visits) {
    n += 1;
    const pri = order.priorityFor(n, priorities);
    const inVisit = gs.filter((x) => (x.visit || 0) === v).flatMap((g) => g.lines);
    const vt = feeTotals(inVisit, fees);
    const vFee = fees && vt.plan ? `<span class="tdc-ord-fee">${dollars(vt.plan)}${vt.missing ? '+' : ''}</span>` : '';
    rows.push(`<li class="tdc-ord-visit" data-tdc-sort="visit-${n}"><button type="button" class="tdc-grip" aria-label="Drag to reorder Visit ${n}"></button><span>Visit ${n}</span>${pri ? `<span class="tdc-muted">Priority ${esc(pri.name)}</span>` : ''}${vFee}</li>`);
    for (const g of gs.filter((x) => (x.visit || 0) === v)) {
      rows.push(`<li class="tdc-ord-item" data-tdc-sort="${esc(g.ids.join('+'))}"><button type="button" class="tdc-grip" aria-label="Drag to reorder ${esc(g.key === 'mouth' ? 'mouth' : 'tooth')} ${esc(g.key.replace(/^[tr]:/, ''))}"></button>${label(g)}</li>`);
    }
  }
  return `<div class="tdc-order" id="order">
<section class="tdc-list" aria-label="Order of treatment">
<h3 class="tdc-gh" data-nofold><span>Order of treatment</span><span class="tdc-gcount">${n} visit${n === 1 ? '' : 's'}</span>${fees && feeTotals(items, fees).plan ? `<span class="tdc-gsub">${dollars(feeTotals(items, fees).plan)} in all</span>` : ''}</h3>
<ol class="tdc-order-list" id="order-list" data-tdc-sortable>
${rows.join('\n')}
</ol>
</section>
<input type="hidden" name="order" id="order-field" value="">
<p class="tdc-muted tdc-order-help">Drag a tooth or a visit by its grip (⠿); it saves at once. Each visit sets its teeth's priority in Open Dental (visit 1 = priority ${esc((order.priorityFor(1, priorities) || { name: '1' }).name)}, visit 2 = the next, …).</p>
<div class="tdc-btn-row">
  <button class="tdc-btn" type="submit" name="action" value="suggest-order" formnovalidate title="Chief complaint and urgent work first, then gum treatment, then one area per visit (anterior teeth together, else by quadrant, deepest lesions first, neighbouring teeth together), then prosthetic and implant work, then elective."><span data-icon="spark"></span> Suggest order</button>
  <button class="tdc-btn" type="button" id="order-add-visit"><span data-icon="plus"></span> Add a visit</button>
  <button type="submit" name="action" value="order" id="order-submit" hidden formnovalidate>Save order</button>
</div>
</div>`;
}

/** Plan total (and Option B), with where the fees come from; nothing when fees can't be read. */
function feeSummary(items, fees) {
  if (!fees) return '';
  const t = feeTotals(items, fees);
  if (!t.plan && !t.optionB) return '';
  return `<p class="tdc-fee-total"><b>Plan ${dollars(t.plan)}</b>${t.optionB ? ` · Option B ${dollars(t.optionB)}` : ''}${t.missing ? ` <span class="tdc-muted">(${t.missing} line${t.missing === 1 ? '' : 's'} without a fee)</span>` : ''} <span class="tdc-muted">Fees from ${esc(FEE_FROM[fees.from] || 'the fee schedule')}, before insurance.</span></p>`;
}

function draftPage(who, opts, { draft, patient, priorities, diagnoses = [], plans, todayProcs, recentProcs, existing = [], fees = null, canConfirm, error, writeNote }) {
  const b = esc(who.base);
  const d = draft;
  const isPlan = d.kind === 'plan';
  const toWrite = isPlan ? d.plan.items.filter((l) => !l.written && !(l.optional && l.off)) : [];
  const problems = toWrite.filter((l) => l.problems.length).length;
  const partly = isPlan && d.plan.items.some((l) => l.written);
  let body;
  if (isPlan) {
    const t = d.plan.target || { type: 'none' };
    const planOptions = plans.filter((p) => p.TPStatus !== 'Saved');
    body = `<p class="tdc-teeth-key"><span class="tdc-tx-existing">Existing</span> · <span class="tdc-tx-finding">Findings</span> · <span class="tdc-tx-plan">Treatment</span></p>
<section class="tdc-list tdc-teeth" aria-label="Plan lines">
<h3 class="tdc-gh" data-nofold><span>By tooth</span><span class="tdc-gcount">${d.plan.items.length}</span></h3>
${d.plan.items.length ? byTooth(d.plan.items, priorities, diagnoses, existing, fees) : '<div class="tdc-empty"><p>No lines yet</p>Tap “Add a line” to type one in.</div>'}
</section>
<div class="tdc-btn-row"><button class="tdc-btn" type="submit" name="action" value="add" formnovalidate><span data-icon="plus"></span> Add a line</button><button class="tdc-btn" type="submit" name="action" value="add-finding" formnovalidate><span data-icon="plus"></span> Add a finding</button></div>
${orderSection(d.plan.items, priorities, fees)}
${feeSummary(d.plan.items, fees)}
<div class="tdc-card tdc-form">
  <label>Put these on
    <select name="target" id="target-select">
      <option value="none"${t.type === 'none' ? ' selected' : ''}>The patient's Active plan (no named plan)</option>
      <option value="new"${t.type === 'new' ? ' selected' : ''}>A new named plan…</option>
      ${planOptions.map((p) => `<option value="plan:${esc(p.TreatPlanNum)}"${t.type === 'existing' && Number(t.treatPlanNum) === Number(p.TreatPlanNum) ? ' selected' : ''}>${esc(p.Heading || 'Untitled plan')} (${esc(p.TPStatus)})</option>`).join('')}
    </select>
  </label>
  <label id="heading-field"${t.type === 'new' ? '' : ' data-hidden-unless="new"'}>New plan name<input name="heading" value="${esc(t.type === 'new' ? t.heading : '')}" maxlength="200" placeholder="Phase 1 – Urgent"></label>
  <label>Option B plan name<input name="optionBHeading" value="${esc((draft.plan.optionB && draft.plan.optionB.heading) || '')}" maxlength="200" placeholder="Option B – Bridge"></label>
  <p class="tdc-muted">Lines set to <b>Option B</b> are kept as a Saved treatment plan with their fees (Open Dental's way to show an alternative), not on the chart or the Active plan.</p>
  ${d.plan.writtenPlanNum ? `<p class="tdc-muted">The new plan was already made (TreatPlanNum ${esc(d.plan.writtenPlanNum)}).</p>` : ''}
  <label>Plan summary: findings, order and why, options discussed
    <textarea name="summary" rows="4" maxlength="1500" placeholder="Written into the new plan's note in Open Dental, with the suggested visits">${esc(d.plan.summary || '')}</textarea></label>
  <p class="tdc-muted">Shown as “Discussed” in the exam note, which Confirm adds to the end of the plan's note in Open Dental (what the note already says is kept). Smart Notes can start the visit's note from it.</p>
</div>`;
  } else {
    // A note draft from before notes moved to Smart Notes (2026-12-13): it can only be discarded.
    body = `${callout('info', 'Notes are in Smart Notes now', `Treatment Planner makes treatment plans only. Discard this draft and dictate the note in <a class="tdc-link" href="/m/notes/?pat=${esc(d.patNum)}">Smart Notes</a>. Nothing from it was written.`)}<div class="tdc-card"><p class="tdc-muted">The draft's text:</p><pre class="tdc-pre">${esc(d.note.text || '')}</pre></div>`;
  }

  const count = isPlan ? plural(d.plan.items.length, 'line') : `${(d.note.text || '').length} characters`;
  const confirmBlock = canConfirm
    ? `${isPlan ? `<label class="tdc-check tdc-push-notes"><input type="checkbox" name="pushNotes" value="1" checked> Then start today's visit note in Smart Notes from the exam note</label>` : ''}<button class="tdc-btn tdc-btn-primary tdc-btn-big" type="submit" name="action" value="confirm" id="confirm-btn"${problems ? ' disabled' : ''}><span data-icon="check"></span> Confirm and write to Open Dental</button>`
    : '';
  return layout(who, { title: 'Review draft', ...opts, patNum: d.patNum }, `${pagehead({ icon: 'edit', title: isPlan ? 'Treatment plan draft' : 'Note draft', count, help: 'Check every line against what was said. Tap any code, surface, priority or diagnosis to change it (⋯ shows more), then Confirm to write it to Open Dental. Nothing is signed: sign in Open Dental as usual. Discard throws the draft away.' })}
${error ? callout('alert', 'Not written', `${esc(error)}`) : ''}
${partly ? callout('warn', 'Partly written', 'The green lines are already in Open Dental. Confirm again to write the rest; the green lines won\'t be written twice.') : ''}
${writeNote ? callout('info', 'Testing', `${esc(writeNote)}`) : ''}
${!canConfirm ? callout('info', 'Waiting for Confirm', 'A doctor, hygienist or owner reviews and confirms this draft. You can still edit it.') : ''}
<section class="tdc-list" aria-label="Patient">
<h3 class="tdc-gh" data-nofold><span>Patient</span></h3>
<div class="tdc-row" data-status="accent">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(patient ? patientName(patient) : `Patient #${d.patNum}`)} <span class="tdc-id">#${esc(d.patNum)}</span></p>
    <div class="tdc-row-sub">Dictated by <strong>${esc(d.dictatedBy.name)}</strong> · ${esc(rowDate(d.createdAt))} ${esc(rowTime(d.createdAt))}${d.editedBy ? ` · last edited by <strong>${esc(d.editedBy.name)}</strong>` : ''}</div>
  </div>
</div>
</section>
${d.warnings && d.warnings.length ? callout('warn', 'Please check', `<ul>${d.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`) : ''}
${isPlan ? '<div class="tdc-plan-split">' : ''}<form method="post" action="${b}/draft/${esc(d.id)}" id="draft-form" autocomplete="off">
<input type="hidden" name="version" value="${esc(d.version)}">
${body}
<div class="tdc-btn-row tdc-draft-actions">
  ${confirmBlock}
  <button class="tdc-btn" type="submit" name="action" value="save">Save changes</button>
  <button class="tdc-btn tdc-btn-danger" type="submit" name="action" value="discard" id="discard-btn" formnovalidate>Discard draft</button>
  <span class="tdc-muted" id="confirm-status" role="status" aria-live="polite">${problems ? `Check ${plural(problems, 'line')} marked Check to Confirm.` : ''}</span>
</div>
</form>
${isPlan ? `${examPanel(d, priorities, diagnoses, existing)}</div>` : ''}
<div class="tdc-scrim" id="discard-dialog" hidden>
  <div class="tdc-dialog" role="dialog" aria-modal="true" aria-labelledby="discard-title">
    <h2 id="discard-title">Discard this draft?</h2>
    <p>The draft is deleted. Nothing was written to Open Dental${partly ? ' except the green lines, which stay' : ''}.</p>
    <div class="tdc-btn-row"><button class="tdc-btn tdc-btn-danger" type="button" id="discard-yes">Discard</button><button class="tdc-btn" type="button" id="discard-no">Keep it</button></div>
  </div>
</div>`);
}

// ---------------------------------------------------------------- done (read-back)
function undoForm(b, draftId, until) {
  return `<form method="post" action="${b}/undo" class="tdc-inline-form"><input type="hidden" name="draftId" value="${esc(draftId)}"><button class="tdc-btn" type="submit">Undo${until ? ` (until ${esc(rowTime(new Date(until).toISOString()))})` : ''}</button></form>`;
}

/** After Undo: what was taken out, and anything left to remove by hand. */
function undonePage(who, opts, { undo, patient, patNum }) {
  const u = undo;
  const line = (l, extra = '') => `<div class="tdc-row" data-status="${extra ? 'warn' : 'ok'}"><div class="tdc-row-main"><p class="tdc-row-title"><span class="tdc-mono">${esc(l.procCode)}</span>${l.tooth ? ` #${esc(T(l.tooth))}` : ''}${l.surfaces ? ` ${esc(l.surfaces)}` : ''}</p>${extra ? `<div class="tdc-row-sub">${esc(extra)}</div>` : ''}</div></div>`;
  const plans = u.plans.map((p) => `<div class="tdc-row" data-status="${p.ok ? 'ok' : 'warn'}"><div class="tdc-row-main"><p class="tdc-row-title">${p.what === 'Option B' ? 'Option B saved plan' : 'Named plan'} #${esc(String(p.num))}</p><div class="tdc-row-sub">${p.ok ? 'Deleted' : `Not deleted: ${esc(p.why)}. Delete it in Open Dental if it should go.`}</div></div></div>`).join('');
  return layout(who, { title: 'Undone', current: '/history', ...opts, patNum }, `${pagehead({ icon: 'clipboard', title: u.allOk ? 'Plan taken back out' : 'Partly undone', celebrate: 'whoosh', count: patient ? `#${patNum}` : '', status: u.allOk ? 'ok' : 'warn', help: 'Undo removes only what that Confirm wrote. Anything listed as left is still in Open Dental.' })}
<section class="tdc-list" aria-label="Removed"><h3 class="tdc-gh" data-status="ok" data-nofold><span>Removed</span><span class="tdc-gcount">${u.removed.length}</span></h3>${u.removed.map((l) => line(l)).join('') || '<div class="tdc-empty"><p>Nothing</p></div>'}</section>
${u.left.length || u.findings.length ? `<section class="tdc-list" aria-label="Left"><h3 class="tdc-gh" data-status="warn" data-nofold><span>Left in Open Dental: remove by hand if needed</span><span class="tdc-gcount">${u.left.length + u.findings.length}</span></h3>${u.left.map((l) => line(l, l.why)).join('')}${u.findings.map((l) => line(l, 'finding (condition): Open Dental only lets these be deleted in the chart')).join('')}</section>` : ''}
${plans ? `<section class="tdc-list" aria-label="Plans">${plans}</section>` : ''}
${u.note ? `<section class="tdc-list" aria-label="Exam note"><div class="tdc-row" data-status="${u.note.ok ? 'ok' : 'warn'}"><div class="tdc-row-main"><p class="tdc-row-title">Exam note in the plan note</p><div class="tdc-row-sub">${u.note.ok ? 'Taken off the end of the plan note; what was there before stays.' : `Not removed: ${esc(u.note.why)}.`}</div></div></div></section>` : ''}
<p><a class="tdc-btn" href="${esc(who.base)}/history">History</a></p>`);
}

function donePage(who, opts, { result, patient, patNum, undo = null, pushNotes = false }) {
  const b = esc(who.base);
  const r = result;
  let rows;
  if (r.kind === 'plan') {
    rows = `<section class="tdc-list" aria-label="Written">
<h3 class="tdc-gh" data-status="${r.allOk ? 'ok' : 'alert'}" data-nofold><span>${r.planNum ? `Plan ${esc(r.planHeading || `#${r.planNum}`)}` : 'Active plan'}</span><span class="tdc-gcount">${r.lines.length}</span></h3>
${r.lines.map((l) => `<div class="tdc-row" data-status="${l.ok ? 'ok' : 'alert'}">
  <div class="tdc-row-main">
    <p class="tdc-row-title"><span class="tdc-mono">${esc(l.procCode)}</span> ${esc(l.descript)}</p>
    <div class="tdc-row-chips">${kindChip(l)}${l.tooth ? `<span class="tdc-chip">#${esc(T(l.tooth))}</span>` : ''}${l.surfaces ? `<span class="tdc-chip">${esc(l.surfaces)}</span>` : ''}${l.toothRange ? `<span class="tdc-chip">#${esc(TR(l.toothRange))}</span>` : ''}${l.priority ? `<span class="tdc-chip" data-status="info">Priority ${esc(l.priority)}</span>` : ''}<span class="tdc-chip">ProcNum ${esc(l.procNum)}</span>${l.ok ? '<span class="tdc-chip" data-status="ok">Read back</span>' : '<span class="tdc-chip" data-status="alert">Check in Open Dental</span>'}</div>
  </div>
  ${l.kind === 'finding' ? '' : `<div class="tdc-row-side"><div>${esc(money(l.fee))}</div><div class="tdc-muted">fee</div></div>`}
</div>`).join('\n')}
</section>`;
  } else {
    rows = `<section class="tdc-list" aria-label="Written">
<h3 class="tdc-gh" data-status="${r.allOk ? 'ok' : 'alert'}" data-nofold><span>${r.noteType === 'addendum' ? 'Addendum' : 'Group note'}</span></h3>
<div class="tdc-row" data-status="${r.ok ? 'ok' : 'alert'}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${r.noteType === 'addendum' ? `Added to the note on ProcNum ${esc(r.procNum)}` : `Group note covering ${plural(r.covered.length, 'procedure')}`}</p>
    <div class="tdc-row-chips"><span class="tdc-chip">ProcNum ${esc(r.procNum)}</span>${r.ok ? '<span class="tdc-chip" data-status="ok">Read back</span>' : '<span class="tdc-chip" data-status="alert">Check in Open Dental</span>'}<span class="tdc-chip" data-status="warn">Unsigned</span></div>
  </div>
</div>
</section>`;
  }
  const head = r.allOk ? 'Written to Open Dental' : 'Written. Please check it in Open Dental';
  return layout(who, { title: 'Written', ...opts, patNum }, `${pagehead({ icon: r.allOk ? 'check' : 'alert', title: head, status: r.allOk ? 'ok' : 'warn', celebrate: r.allOk ? 'chime' : 'bonk', count: patient ? patientName(patient) : `#${patNum}`, help: 'What Open Dental has now, read back right after writing. Nothing was signed: sign the plan in Open Dental as usual.' })}
${r.readBackError ? callout('warn', 'Read-back failed', `${esc(r.readBackError)}`) : ''}
${callout('info', 'Not signed', 'Sign it in Open Dental as usual.')}
${pushNotes && r.exam && r.exam.ok ? `<div class="tdc-card tdc-push"><p><b>Exam note ready for Smart Notes.</b> Start today's visit note from it: findings, diagnosis and treatment are already in.</p><a class="tdc-btn tdc-btn-primary" id="push-notes" href="/m/notes/?pat=${esc(patNum)}&amp;start=exam"><span data-icon="note"></span> Start the visit note in Smart Notes</a></div>` : ''}
${rows}
${r.exam ? `<section class="tdc-list" aria-label="Exam note"><div class="tdc-row" data-status="${r.exam.ok ? 'ok' : 'warn'}"><div class="tdc-row-main"><p class="tdc-row-title">Exam note</p><div class="tdc-row-sub">${r.exam.ok ? `Added to the end of the ${r.exam.active ? 'Active plan' : `plan “${esc(r.exam.heading || `#${r.exam.planNum}`)}”`}'s note in Open Dental. What it already said was kept. Smart Notes can start the visit's note from it.` : esc(r.exam.why)}</div></div></div></section>` : ''}
${r.optionB ? `<section class="tdc-list" aria-label="Option B">
<h3 class="tdc-gh" data-status="${r.optionB.ok ? 'ok' : 'alert'}" data-nofold><span>${esc(r.optionB.heading)} · Saved plan #${esc(String(r.optionB.savedPlanNum))}</span><span class="tdc-gcount">${r.optionB.items.length}</span></h3>
${r.optionB.items.map((i) => `<div class="tdc-row" data-status="${r.optionB.ok ? 'ok' : 'alert'}"><div class="tdc-row-main"><p class="tdc-row-title"><span class="tdc-mono">${esc(i.procCode)}</span> ${esc(i.descript)}</p><div class="tdc-row-chips">${i.tooth ? `<span class="tdc-chip">#${esc(T(i.tooth))}</span>` : ''}${i.surfaces ? `<span class="tdc-chip">${esc(i.surfaces)}</span>` : ''}<span class="tdc-chip">Saved plan, not on the chart</span></div></div><div class="tdc-row-side"><div>${esc(money(i.fee))}</div><div class="tdc-muted">fee</div></div></div>`).join('\n')}
</section>` : ''}
${undo ? `<p class="tdc-muted">Wrong patient or plan? Undo takes out only what this Confirm wrote, for ${esc(String(Math.round((undo.until - Date.now()) / 60000)))} more minutes.</p>${undoForm(b, undo.draftId, undo.until)}` : ''}
<div class="tdc-btn-row">
  <a class="tdc-btn tdc-btn-primary" href="${b}/?pat=${esc(patNum)}">New dictation for this patient</a>
  <a class="tdc-btn" href="${b}/">New dictation</a>
</div>`);
}

// ---------------------------------------------------------------- history
function historyPage(who, opts, { entries, nameOf, all, undoIds = new Set() }) {
  const b = esc(who.base);
  const groups = new Map();
  for (const e of entries) {
    const k = rowDate(e.time);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const list = entries.length
    ? [...groups].map(([day, es]) => `<h3 class="tdc-gh"><span>${esc(day)}</span><span class="tdc-gcount">${es.length}</span></h3>
${es.map((e) => `<div class="tdc-row" data-status="${e.result === 'written' ? 'ok' : e.result === 'discarded' || e.result === 'undone' ? 'new' : 'alert'}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(nameOf(e.patNum))} <span class="tdc-id">#${esc(e.patNum)}</span></p>
    <div class="tdc-row-chips"><span class="tdc-chip">${e.kind === 'plan' ? 'Treatment plan' : 'Note'}</span>${e.textSource === 'mic' ? '<span class="tdc-chip">Office mic</span>' : ''}${typeof e.draftSeconds === "number" ? `<span class="tdc-chip">Drafted in ${esc(String(e.draftSeconds))} s</span>` : ''}${(e.lines || []).slice(0, 8).map((l) => `<span class="tdc-chip tdc-mono">${esc(l.procCode)}${l.tooth ? ` #${esc(T(l.tooth))}` : ''}${l.surfaces ? ` ${esc(l.surfaces)}` : ''}</span>`).join('')}${e.optionB ? '<span class="tdc-chip" data-status="info">Option B saved plan</span>' : ''}${e.result === 'written' ? '<span class="tdc-chip" data-status="ok">Written</span>' : e.result === 'discarded' ? '<span class="tdc-chip" data-status="new">Discarded</span>' : e.result === 'undone' ? `<span class="tdc-chip" data-status="new">Undone${e.undoLeft ? ` (${esc(String(e.undoLeft))} left to remove by hand)` : ''}</span>` : '<span class="tdc-chip" data-status="alert">Partly written</span>'}</div>
    <div class="tdc-row-sub">Dictated by <strong>${esc(e.dictatedBy?.name || '')}</strong>${e.confirmedBy ? ` · confirmed by <strong>${esc(e.confirmedBy.name)}</strong>` : ''}${e.discardedBy ? ` · discarded by <strong>${esc(e.discardedBy.name)}</strong>` : ''}${e.undoneBy ? ` · undone by <strong>${esc(e.undoneBy.name)}</strong>` : ''}</div>
  </div>
  <div class="tdc-row-side"><div>${esc(rowTime(e.time))}</div>${e.result === 'written' && undoIds.has(e.draftId) ? undoForm(b, e.draftId) : ''}</div>
</div>`).join('\n')}`).join('\n')
    : '<div class="tdc-empty"><p>No history yet</p>Confirmed and discarded drafts show up here.</div>';
  const seg = who.roles.includes('owner')
    ? `<div class="tdc-groupby"><span class="tdc-seg-label">Show</span><form class="tdc-seg" role="group" aria-label="Show" method="get" action="${b}/history"><button class="tdc-btn" type="submit" aria-pressed="${!all}">Mine</button><button class="tdc-btn" type="submit" name="all" value="1" aria-pressed="${!!all}">Everyone</button></form></div>`
    : '';
  return layout(who, { title: 'History', current: '/history', ...opts }, `${pagehead({ icon: 'history', title: 'History', count: plural(entries.length, 'entry', 'entries'), help: 'What was written to Open Dental from Treatment Planner: who dictated, who confirmed, and the codes and teeth. Note text is not kept here; it is in the chart.' })}
${seg}
<section class="tdc-list" aria-label="History">${list}</section>`);
}

// ---------------------------------------------------------------- settings
/** One line about the office mic for Settings. */
function micText(m) {
  if (!m || m.status === 'off') return 'A mic button on the dictation page that turns speech into text on the office server: no audio leaves the building and nothing is kept. Choosing Fast or Accurate downloads the speech model once.';
  if (m.status === 'downloading') return `Downloading the speech model… ${m.progress}%`;
  if (m.status === 'starting') return 'Starting the speech server…';
  if (m.status === 'ready') return `Ready (${m.model}, ${m.threads} processor threads). The mic button shows on the dictation page.`;
  return `Not working: ${m.error}`;
}

function speedCard(s) {
  const t = s.medianSeconds == null ? '—' : s.medianSeconds < 90 ? `${Math.round(s.medianSeconds)} s` : `${Math.round(s.medianSeconds / 6) / 10} min`;
  const c = s.medianChangedPct == null ? '—' : `${Math.round(s.medianChangedPct)}%`;
  return `<div class="tdc-card">
  <h3>How fast plans get done</h3>
  <p class="tdc-muted">Last 30 days, everyone. Time runs from opening the patient to Confirm (anything confirmed more than an hour later is left out). "Changed" compares Claude's draft with what was written: plan lines (code, tooth, surfaces, diagnosis) or note words. Only these numbers are kept.</p>
  <div class="tdc-table-wrap" tabindex="0" role="region" aria-label="How fast plans get done"><table class="tdc-table"><tbody>
    <tr><th>Plans and notes written</th><td>${s.written}</td></tr>
    <tr><th>Patient to Confirm (middle value)</th><td>${t}${s.timed && s.timed < s.written ? ` <span class="tdc-muted">(${s.timed} timed)</span>` : ''}</td></tr>
    <tr><th>Draft changed (middle value)</th><td>${c}</td></tr>
    <tr><th>Written exactly as drafted</th><td>${s.asDrafted}</td></tr>
  </tbody></table></div>
</div>`;
}

// Settings (DESIGN.md "Module settings pages", Ryan 2026-12-14): the suite's standard header and setting rows;
// on/off is a switch. All the settings are one form (the server saves them together), so every card's Save saves all.
const setRow = (name, help, ctl, cls = '') => `<div class="tdc-setrow${cls ? ` ${cls}` : ''}"><div class="tdc-setrow-text"><span class="tdc-setrow-name">${name}</span>${help ? `<span class="tdc-setrow-help">${help}</span>` : ''}</div><div class="tdc-setrow-ctl">${ctl}</div></div>`;
const toggle = (name, on, label) => `<label class="tdc-toggle"><input type="checkbox" role="switch" name="${name}" value="1" aria-label="${label}"${on ? ' checked' : ''}><span></span></label>`;
const saveRow = '<div class="tdc-setsave"><button class="tdc-btn tdc-btn-primary" type="submit">Save</button></div>';
const KEY_NAMES = { MODULE_SECRET: 'Module secret', GATEWAY_KEY: 'Gateway key', GATEWAY_URL: 'Gateway address', ANTHROPIC_API_KEY: 'Anthropic key' };

function settingsPage(who, opts, { speed = null, buttons = null, sourceStats = null, settings, saved }) {
  const b = esc(who.base);
  const buttonsHelp = buttons ? (buttons.count ? `${buttons.count} buttons read from Open Dental. Seat and delivery codes added by themselves: ${buttons.bundles.length ? buttons.bundles.map((x) => `<span class="tdc-mono">${esc(x.code)} → ${esc(x.add.join(', '))}</span>`).join(', ') : 'none'}.` : 'Open Dental\'s procedure buttons can\'t be read right now; the code bundles below still work.') : 'Packages, and seat codes added with their procedure.';
  // Only Treatment Planner's own settings (Ryan, 2026-12-15): tooth numbers, the Claude model and dictation
  // are in Dashboard → Settings (CONTRACT §8).
  return layout(who, { title: 'Settings › Treatment Planner', current: '/settings', ...opts }, `<header class="tdc-pagehead"><h2><a class="tdc-back" href="/settings">‹ Settings</a><span data-icon="settings"></span><span class="tdc-settings-title">Settings</span><span class="tdc-settings-here">Treatment Planner</span></h2><p class="tdc-help">The codes a plan adds. Tooth numbers follow Open Dental, the Claude model in Settings → Connections, and the office mic and office words in Settings → Dictation, shared with Smart Notes.</p></header>
${saved ? callout('ok', 'Saved') : ''}
<form class="tdc-form" method="post" action="${b}/settings">
<h3 class="tdc-gh"><span>Plans and codes</span></h3>
<section class="tdc-card"><div class="tdc-setrows">
${setRow('Use the office\'s procedure buttons', buttonsHelp, toggle('useButtons', settings.useButtons !== false, 'Use the office\'s procedure buttons from Open Dental'))}
${setRow('Require a diagnosis on every planned line', 'From the office\'s Open Dental diagnosis list.', toggle('requireDx', settings.requireDx !== false, 'Require a diagnosis on every planned line'))}
${setRow('Code bundles', 'One per line. When the main code is planned, these are added on the same tooth with the same priority, marked “with D2740” (for example) so they can be removed before Confirm. Checked against Open Dental when you save.', `<textarea name="bundles" aria-label="Code bundles" rows="6" maxlength="3000" class="tdc-mono" placeholder="One per line, e.g.&#10;D2740 -> N4119&#10;D6010 -> D6056, D6058">${esc(settings.bundles || '')}</textarea>`, 'tdc-setrow-wide')}
${setRow('Finding codes', 'The condition codes to chart for findings such as decay. Findings are charted on the tooth, never planned.', `<textarea name="findings" aria-label="Finding codes" rows="5" maxlength="2000" placeholder="One per line, e.g.&#10;decay = 15105&#10;fracture = ...">${esc(settings.findings || '')}</textarea>`, 'tdc-setrow-wide')}
</div>${saveRow}</section>
</form>
${sourceStats ? `<h3 class="tdc-gh"><span>Office mic or typing</span></h3>
<section class="tdc-card">
  <p class="tdc-help">Last 30 days, everyone. "Changed before Draft" means the mic's text was edited in the box first. No audio or text is kept.</p>
  <div class="tdc-table-wrap" tabindex="0" role="region" aria-label="Office mic or typing"><table class="tdc-table"><thead><tr><th>Dictated with</th><th>Drafts</th><th>Written</th><th>Changed before Draft</th><th>Speech to text (avg)</th></tr></thead><tbody>
    <tr><th>Office mic</th><td>${sourceStats.mic.count}</td><td>${sourceStats.mic.written}</td><td>${sourceStats.mic.edited}</td><td>${sourceStats.mic.count ? `${Math.round((sourceStats.mic.micSeconds / sourceStats.mic.count) * 10) / 10} s` : '—'}</td></tr>
    <tr><th>Typing or Wispr Flow</th><td>${sourceStats.typed.count}</td><td>${sourceStats.typed.written}</td><td>—</td><td>—</td></tr>
  </tbody></table></div>
</section>` : ''}
${speed ? speedCard(speed) : ''}`);
}

function messagePage(who, opts, { title, status = 'alert', text }) {
  return layout(who, { title, ...opts }, `${pagehead({ icon: status === 'ok' ? 'check' : 'alert', title, status })}
${callout(status, title, `${esc(text)}`)}
<div class="tdc-btn-row"><a class="tdc-btn" href="${esc(who.base)}/">New dictation</a></div>`);
}

module.exports = {
  undonePage, layout, homePage, draftPage, donePage, historyPage, settingsPage, pausedPage, messagePage, patientName, esc, rowDate, setTimeZone, getTimeZone, setNumbering };
