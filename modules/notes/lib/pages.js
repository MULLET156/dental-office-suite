'use strict';
const { MIC_CHOICES, MODELS } = require('./whisper');
const { GROUPS: WORD_GROUPS } = require('./words');
const { NOTE_STARTS, NOTE_START_NAMES, SOURCE_NAMES, noteBlanks } = require('./templates');
const { RULES: CHECK_RULES, MAX_CUSTOM: MAX_CHECKS, groupOf } = require('./checks');
// HTML for every page. Shared look only (CONTRACT §6, DESIGN.md): /shared/tdc.css,
// /shared/shell.js, data-module="notes" (magenta accent), .tdc-* classes.
// No inline scripts; every value is escaped.

// The office time zone: from the Dashboard's X-TDC-Office header (CONTRACT §3),
// else TZ, else Pacific.
let TZ = process.env.TZ || 'America/Los_Angeles';
function setTimeZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); TZ = tz; return true; } catch { return false; }
}
const getTimeZone = () => TZ;

// The office's tooth numbering (Settings → Tooth numbers; matches Open Dental by default).
// Teeth are kept in Universal, as Open Dental stores them; T() shows them the office's way.
const teeth = require('./teeth');
let NB = 'universal';
const setNumbering = (system) => { NB = system === 'fdi' ? 'fdi' : 'universal'; };
const T = (u) => teeth.show(u, NB);
const { orderProcs } = require('./procorder');
const sha256 = (t) => require('node:crypto').createHash('sha256').update(String(t || '')).digest('hex');
const hintNote = () => (NB === 'fdi' ? 'For example: “Two carpules lido with epi, MOD composite on one six, A2, patient tolerated well.”' : 'For example: “Two carpules lido with epi, MOD composite on three, A2, patient tolerated well.”');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const rowDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TZ }) : '');
const rowTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }) : '');
const ymdDate = (ymd) => (ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// DESIGN §5 names: "Jane Smith" only where one patient is open; "J. Smith" in lists (preferred
// name's initial when there is one). Never "Smith, J.".
function patientName(p) {
  if (!p) return '';
  const first = p.Preferred && p.Preferred !== p.FName ? `${p.FName} “${p.Preferred}”` : p.FName;
  return `${first || ''} ${p.LName || ''}`.trim();
}
function listName(p) {
  if (!p) return '';
  const i = String(p.Preferred || p.FName || '').charAt(0);
  return `${i ? `${i}. ` : ''}${p.LName || ''}`.trim();
}

function actions(who, current, { canSettings }) {
  const b = esc(who.base);
  const btn = (kind, icon, label, href) => `<a class="tdc-hbtn" data-kind="${kind}" data-icon="${icon}" href="${b}${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="tdc-actions" aria-label="Page actions">
${btn('new', 'plus', 'New note', '/')}
${btn('list', 'list', 'Unsigned notes', '/unsigned')}
${btn('log', 'history', 'History', '/history')}

</nav>`;
}

// narrow: forms and reading pages stay 1140px (DESIGN, Ryan 2026-12-14); work pages use the wider page.
function layout(who, { title, current = '', canSettings = false, narrow = false }, inner) {
  const b = esc(who.base);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(title)}${String(title).includes('Smart Notes') ? '' : ' · Smart Notes'}</title>
<link rel="stylesheet" href="/shared/tdc.css">
<link rel="stylesheet" href="${b}/static/notes.css">
<script src="/shared/shell.js" defer></script>
<script src="${b}/static/notes.js" defer></script>
</head>
<body data-module="notes">
<main class="tdc-main${narrow ? ' tdc-narrow' : ''}">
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
  return layout(who, { title: 'Paused', ...opts }, `${pagehead({ icon: 'alert', title: 'Smart Notes is paused', status: 'alert' })}
${callout('alert', 'Not showing patient information right now', `${esc(reason)} It checks again every few minutes.`)}`);
}

/** Open in Flex (DESIGN §5, CONTRACT §8 FLEX_URL, #335/#375): only when the address is set; PatNum is the only patient detail. */
/** What still stops Confirm, at the Confirm button (Ryan, 2026-12-17). Shown after a Confirm that
 *  couldn't write; public/notes.js keeps it up to date while the note is edited. */
function confirmWhy(blanks, checks, tried) {
  const list = Array.isArray(checks) ? checks : [];
  const rows = [
    ...list.filter((c) => c.group === 'hold').map((c) => ({ kind: 'hold', chip: 'Fix', status: 'alert', text: c.text })),
    ...list.filter((c) => c.group === 'board').map((c) => ({ kind: 'board', chip: 'Board', status: 'alert', text: c.text })),
    ...list.filter((c) => c.group === 'insurance').map((c) => ({ kind: 'insurance', chip: 'Insurance reminder', status: 'info', text: c.text })),
    ...list.filter((c) => c.group === 'tip').map((c) => ({ kind: 'tip', chip: 'Reminder', status: 'info', text: c.text })),
  ];
  const stops = blanks.length + rows.filter((r) => r.kind === 'hold' || r.kind === 'board').length;
  const blankRow = blanks.length ? `<li class="tdc-cw-item" data-kind="blank"><span class="tdc-chip" data-status="alert">Fill in</span> <span class="tdc-cw-blanks">${blanks.map((l) => `<button class="tdc-btn tdc-btn-sm" type="button" data-goto-blank="${esc(l)}" title="Show it in the note">${esc(l)}</button>`).join(' ')}</span></li>` : '';
  const li = (x) => `<li class="tdc-cw-item" data-kind="${x.kind}"><span class="tdc-chip" data-status="${x.status}">${x.chip}</span> <span class="tdc-cw-text">${esc(x.text)}</span></li>`;
  return `<section class="tdc-card tdc-confirmwhy" id="confirm-why" aria-labelledby="cw-h"${tried && stops ? ' data-state="stop"' : ' hidden'}>
  <h3 id="cw-h"><span data-icon="alert"></span> Before you can Confirm <span class="tdc-muted" id="cw-count">${stops} to do</span></h3>
  <ul class="tdc-cw-list" id="cw-list" role="list">${blankRow}${rows.map(li).join('')}</ul>
</section>`;
}

/** Group notes already in Open Dental for this visit (Ryan, 2026-12-16). */
function existingCard(b, patNum, existing, { day = '' } = {}) {
  if (existing === null) return callout('warn', 'Couldn\'t check Open Dental for a group note', 'Look in the Chart before you Confirm, so the visit doesn\'t get two notes.');
  if (!existing || !existing.length) return '';
  const rows = existing.map((e) => `<li class="tdc-existing-row"><span class="tdc-chip" data-status="${e.signed ? 'ok' : 'warn'}">${e.signed ? 'Signed' : 'Unsigned'}</span> <span class="tdc-existing-text">${esc(e.preview)}${e.preview.length >= 140 ? '…' : ''}</span> <a class="tdc-btn tdc-btn-sm" href="${b}/edit/${esc(e.procNum)}?pat=${esc(patNum)}"><span data-icon="edit"></span> Open it</a></li>`).join('');
  return `<section class="tdc-card tdc-existing" id="existing" aria-labelledby="existing-h" data-status="warn">
  <h3 id="existing-h"><span data-icon="alert"></span> Already a group note in Open Dental${day ? ` for ${esc(ymdDate(day))}` : ' today'}</h3>
  <p class="tdc-muted">Someone may have written it in Open Dental. Open it to add to it, so the visit doesn't get two notes.</p>
  <ul class="tdc-existing-list">${rows}</ul>
</section>`;
}

function flexBtn(opts, patNum) {
  const base = String((opts && opts.flexUrl) || '');
  const n = Number(patNum);
  if (!base || !Number.isInteger(n) || n <= 0) return '';
  return `<a class="tdc-btn tdc-flex" href="${esc(`${base}/#/pats/details/${n}`)}" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex (opens in a new tab)" title="Open in Flex"><img src="/shared/flex-mark.png" alt="" width="22" height="22"></a>`;
}

// ---------------------------------------------------------------- home: dictate
function patientRow(p, { href, action, full = false }) {
  return `<div class="tdc-row" data-status="accent" data-tdc-patient="${esc(p.PatNum)}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(full ? patientName(p) : listName(p))} <span class="tdc-id">#${esc(p.PatNum)}</span></p>
    <div class="tdc-row-chips">${p.Birthdate && p.Birthdate !== '0001-01-01' ? `<span class="tdc-chip tdc-mono">Born ${esc(p.Birthdate)}</span>` : ''}${p.PatStatus && p.PatStatus !== 'Patient' ? `<span class="tdc-chip" data-status="warn">${esc(p.PatStatus)}</span>` : ''}</div>
  </div>
  <div class="tdc-row-act"><a class="tdc-btn${action === 'Choose' ? ' tdc-btn-primary' : ''}" href="${esc(href)}">${esc(action)}</a></div>
</div>`;
}

function waitingRows(who, drafts, nameOf, canConfirm) {
  if (!drafts.length) return '<div class="tdc-empty"><p>Nothing waiting</p>Drafts show up here until someone confirms or discards them.</div>';
  return drafts.map((d) => {
    const mine = d.dictatedBy.user === who.user;
    return `<div class="tdc-row" data-status="new" data-tdc-patient="${esc(d.patNum)}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(nameOf(d.patNum))} <span class="tdc-id">#${esc(d.patNum)}</span></p>
    <div class="tdc-row-chips"><span class="tdc-chip">Note</span>${d.earlierDay && d.visitDate ? `<span class="tdc-chip" data-status="info">For ${esc(ymdDate(d.visitDate))}</span>` : ''}${mine ? '<span class="tdc-chip" data-status="info">Mine</span>' : ''}</div>
    <div class="tdc-row-sub">Dictated by <strong>${esc(d.dictatedBy.name)}</strong></div>
  </div>
  <div class="tdc-row-side"><div>${esc(rowDate(d.createdAt))}</div><div>${esc(rowTime(d.createdAt))}</div></div>
  <div class="tdc-row-act"><a class="tdc-btn${canConfirm ? ' tdc-btn-primary' : ''}" href="${esc(who.base)}/draft/${esc(d.id)}">${canConfirm ? 'Review' : 'Open'}</a></div>
</div>`;
  }).join('\n');
}

/** A day's patients (Smart Notes): one tap starts the note from that day's work. Today by
 * default; ‹ Previous day / Next day › and a date box go back up to 30 days. */
function todayList(who, today, nameOf) {
  if (!today) return '';
  const b = esc(who.base);
  const isToday = !today.day || today.day === today.today;
  const dayQ = (d) => (d && d !== today.today ? `${b}/?day=${esc(d)}#today` : `${b}/#today`);
  // The shared date bar (DESIGN §5, 2026-12-22); the shell opens a picked date at once.
  const off = (t) => `<span class="tdc-btn" aria-disabled="true">${t}</span>`;
  const nav = today.day ? `<nav class="tdc-datebar" aria-label="Choose the day">
  ${today.prev ? `<a class="tdc-btn" href="${dayQ(today.prev)}" rel="prev" aria-label="Previous day">‹ Prev</a>` : off('‹ Prev')}
  <form class="tdc-datebar-pick" method="get" action="${b}/"><input type="date" id="day-pick" name="day" aria-label="Pick a day" value="${esc(today.day)}" min="${esc(today.min)}" max="${esc(today.today)}"><button class="tdc-btn tdc-datebar-go" type="submit">Go</button></form>
  ${today.next ? `<a class="tdc-btn" href="${dayQ(today.next)}" rel="next" aria-label="Next day">Next ›</a>` : off('Next ›')}
  ${isToday ? '' : `<a class="tdc-btn tdc-btn-primary" href="${b}/#today">Today</a>`}
</nav>` : '';
  if (today.error) return `${nav}${callout('warn', 'Schedule', esc(today.error))}`;
  const rows = today.rows.map((a) => `<form class="tdc-row" method="post" action="${b}/draft" data-status="${a.draftId ? 'new' : a.written ? 'ok' : 'none'}" data-tdc-patient="${esc(a.patNum)}">
  <input type="hidden" name="pat" value="${esc(a.patNum)}">${isToday ? '' : `<input type="hidden" name="day" value="${esc(today.day)}">`}
  <div class="tdc-row-main"><p class="tdc-row-title">${esc(nameOf(a.patNum) || `#${a.patNum}`)}</p>
    <div class="tdc-row-chips"><span class="tdc-chip">${esc(a.time)}</span>${a.procedures ? `<span class="tdc-chip">${esc(String(a.procedures).slice(0, 80))}</span>` : ''}${a.status ? `<span class="tdc-chip" data-status="info">Appointment: ${esc(String(a.status).toLowerCase())}</span>` : ''}${a.written ? '<span class="tdc-chip" data-status="ok">Note written</span>' : a.draftId ? '<span class="tdc-chip" data-status="warn">Note started, not written</span>' : '<span class="tdc-chip" data-status="alert">No note yet</span>'}</div></div>
  <div class="tdc-row-act">${a.draftId ? `<a class="tdc-btn" href="${b}/draft/${esc(a.draftId)}">Open note</a>` : `<button class="tdc-btn${a.written ? '' : ' tdc-btn-primary'}" type="submit"><span data-icon="edit"></span> ${a.written ? 'Another note' : 'Start note'}</button>`}</div>
</form>`).join('\n');
  const title = isToday ? "Today's patients" : `Patients on ${ymdDate(today.day)}`;
  return `${nav}
${isToday ? '' : callout('info', `Notes for ${ymdDate(today.day)}`, 'A note started here is drafted from that day\'s work and goes on that day\'s completed procedures.')}
<section class="tdc-list" aria-label="${esc(title)}" id="today">
<h3 class="tdc-gh" data-nofold><span>${esc(title)}</span><span class="tdc-gcount">${today.rows.length}</span></h3>
${rows || `<div class="tdc-empty"><p>No appointments ${isToday ? 'today' : 'that day'}.</p>${isToday ? 'Find any patient below, or go back a day.' : 'Try another day, or find the patient below.'}</div>`}
</section>`;
}

/** One-patient pages: the patient number in the title, never the name (DESIGN §5, Ryan 2026-12-13). */
const ptTitle = (patNum) => (Number(patNum) > 0 ? `Pt #${Number(patNum)}` : 'Smart Notes');

// Learning usuals (Ryan, 2026-12-13): "make it your usual?" Yes / Keep. Never switches on its own.
function learnCard(who, learn) {
  if (!learn || !learn.length) return '';
  const b = esc(who.base);
  const rows = learn.map((x) => `<li class="tdc-learn">
<span class="tdc-learn-text"><b>${esc(x.label)}</b>: you picked <b>${esc(x.choice)}</b> in ${x.count} of your last ${x.total} notes${x.usual ? ` (usual now: ${esc(x.usual)})` : ''}.</span>
<form method="post" action="${b}/learning" class="tdc-btn-row"><input type="hidden" name="label" value="${esc(x.label)}"><input type="hidden" name="choice" value="${esc(x.choice)}">
<button class="tdc-btn tdc-btn-primary" name="action" value="yes" type="submit">Make it my usual</button><button class="tdc-btn" name="action" value="keep" type="submit">Keep ${x.usual ? esc(x.usual) : 'as is'}</button></form></li>`).join('');
  return callout('info', 'Your usual picks may have changed', `<ul class="tdc-learn-list">${rows}</ul><p class="tdc-muted">Only for your own notes. Nothing changes until you tap.</p>`);
}

function homePage(who, opts, { micReady = false, patient, search, results, noteStart = 'autonote', dictation, error, notice, drafts, nameOf, canConfirm, today = null, day = '', learn = [], examReady = '', existingNotes = [] }) {
  const b = esc(who.base);
  let step1;
  if (patient) {
    step1 = `<section class="tdc-list" aria-label="Patient">
<h3 class="tdc-gh" data-nofold><span>Patient</span></h3>
${patientRow(patient, { href: `${who.base}/${day ? `?day=${day}` : ''}`, action: 'Change', full: true })}
<div class="tdc-btn-row tdc-patlinks"><a class="tdc-btn" data-tdc-needs="planner" data-icon="clipboard" href="${String(who.base || '').replace(/\/[^/]+$/, '')}/planner/?pat=${esc(patient.PatNum)}">Plan treatment</a><a class="tdc-btn" data-tdc-needs="daysheet" data-icon="calendar" href="${String(who.base || '').replace(/\/[^/]+$/, '')}/daysheet/patient?patient=${esc(patient.PatNum)}">Open in Daysheet</a>${flexBtn(opts, patient.PatNum)}</div>
${existingCard(b, patient.PatNum, existingNotes, { day })}
${day ? callout('info', `Note for ${ymdDate(day)}`, 'Drafted from that day\'s work; the group note goes on that day\'s completed procedures.') : ''}
</section>`;
  } else {
    const list = results === null ? '' : results.length
      ? `<section class="tdc-list" aria-label="Matching patients"><h3 class="tdc-gh" data-nofold><span>Matching patients</span><span class="tdc-gcount">${results.length}</span></h3>${results.map((p) => patientRow(p, { href: `${who.base}/?pat=${p.PatNum}${day ? `&day=${day}` : ''}`, action: 'Choose' })).join('\n')}</section>`
      : `<div class="tdc-empty"><p>No patients match “${esc(search)}”</p>Try the last name only, “Last, First”, or the patient number. <a href="${b}/">Clear search</a></div>`;
    step1 = `<form class="tdc-find" method="get" action="${b}/" role="search" autocomplete="off">
  ${day ? `<input type="hidden" name="day" value="${esc(day)}">` : ''}<input type="search" name="q" value="${esc(search || '')}" placeholder="Find the patient: last name, “Last, First” or patient #" aria-label="Find the patient" autofocus>
  <button class="tdc-btn tdc-btn-primary" type="submit">Find</button>
</form>
${list}`;
  }

  const form = patient ? `<form class="tdc-dictate" method="post" action="${b}/draft" autocomplete="off" id="dictate-form">
  <input type="hidden" name="pat" value="${esc(patient.PatNum)}">${day ? `<input type="hidden" name="day" value="${esc(day)}">` : ''}${examReady ? `<input type="hidden" name="start" value="exam">
  ${callout('ok', "Today's exam note from Treatment Planner goes first", 'Add what was done today below (anesthetic, procedures), or just tap Draft.')}
  <details class="tdc-exam"><summary>Show the exam note</summary><pre class="tdc-exam-text">${esc(examReady)}</pre></details>` : ''}
  <label class="tdc-notestart" id="note-start">Start the note from
    <select name="noteStart">${NOTE_STARTS.map((k) => `<option value="${k}"${k === noteStart ? ' selected' : ''}>${esc(NOTE_START_NAMES[k])}</option>`).join('')}</select>
  </label>
  <label class="tdc-dictate-label" for="dictation">Dictation</label>
  <input type="hidden" name="source" id="text-source" value="typed">
  <input type="hidden" name="micEdited" id="mic-edited" value="0">
  <input type="hidden" name="micSeconds" id="mic-seconds" value="0">
  <textarea id="dictation" name="dictation" class="tdc-dictation" rows="9" maxlength="8000" autofocus spellcheck="false" autocorrect="off" autocomplete="off"
    placeholder="Tap here and dictate with Wispr Flow, or type" aria-describedby="dictation-hint">${esc(dictation || '')}</textarea>
  ${micReady ? `<div class="tdc-btn-row tdc-mic-row">
    <button class="tdc-btn" type="button" id="mic-btn" data-url="${b}/transcribe" aria-pressed="false"><span data-icon="mic"></span> <span id="mic-label">Office mic</span></button>
    <meter id="mic-level" min="0" max="1" value="0" hidden aria-label="Mic level"></meter>
    <span class="tdc-muted" id="mic-status" role="status" aria-live="polite">Tap, speak, tap again. Speech is turned into text on the office server; nothing is kept.</span>
    <p class="tdc-mic-live" id="mic-live" aria-hidden="true" hidden></p>
  </div>` : ''}
  <p class="tdc-muted tdc-dictate-hint" id="dictation-hint">${esc(hintNote())}</p>
  <div class="tdc-btn-row">
    <button class="tdc-btn tdc-btn-primary tdc-btn-big" type="submit" id="draft-btn"><span data-icon="edit"></span> Draft</button>
    <button class="tdc-btn" type="button" id="clear-btn">Discard</button>
    <span class="tdc-muted" id="draft-status" role="status" aria-live="polite"></span>
  </div>
</form>` : '';

  return layout(who, { title: patient ? ptTitle(patient.PatNum) : 'Smart Notes', current: '/', ...opts }, `${pagehead({ icon: 'note', title: 'Smart Notes', count: patient ? `#${patient.PatNum}` : '', help: 'Tap a patient from today\'s list to start their note from today\'s work, or find any patient. Previous day goes back (up to 30 days) to write a note after the visit day. Add details by voice or typing, check, then Confirm. Nothing goes into Open Dental until a doctor, hygienist or owner taps Confirm.' })}
${error ? callout('alert', 'Couldn\'t make a draft', `${esc(error)}`) : ''}
${notice ? callout('ok', notice) : ''}
${patient ? '' : learnCard(who, learn)}
${patient ? '' : todayList(who, today, nameOf)}
${step1}
${form}
<section class="tdc-list" aria-label="Waiting for Confirm" id="waiting">
<h3 class="tdc-gh" data-status="new"><span>Waiting for Confirm</span><span class="tdc-gcount">${drafts.length}</span></h3>
${waitingRows(who, drafts, nameOf, canConfirm)}
</section>`);
}

// ---------------------------------------------------------------- draft review
/** Board / Insurance status (Ryan, 2026-12-14): each turns green once nothing it needs is missing. */
function statusOf(checks, blanks) {
  const board = [...checks.filter((c) => c.group === 'hold').map((c) => c.text), ...checks.filter((c) => c.group === 'board').map((c) => c.text)];
  const insurance = checks.filter((c) => c.group === 'insurance').map((c) => c.text);
  if (blanks.length) board.unshift(`Fill in: ${blanks.join(', ')}`);
  const items = checks.map((c) => ({ group: c.group, text: c.text }));
  return { board: { ok: !board.length, missing: board }, insurance: { ok: !insurance.length, missing: insurance }, blanks: blanks.slice(), items };
}
// Hover (or focus) shows what's missing (Ryan, 2026-12-14).
function statusBadge(kind, label, st) {
  const tip = st.ok ? `${label}: nothing missing.` : st.missing.join('\n');
  // Just red or green with its name (Ryan, 2026-12-14); what's missing is in the balloon.
  return `<span class="tdc-notestatus-item ${st.ok ? 'tdc-badge-ok' : 'tdc-badge-alert'}" tabindex="0" data-kind="${kind}" aria-label="${label}: ${st.ok ? 'complete' : `${st.missing.length} missing`}" aria-describedby="tip-${kind}"><span data-icon="${st.ok ? 'shield-check' : 'alert'}"></span> <span class="tdc-notestatus-text">${label}</span><span class="tdc-tip" role="tooltip" id="tip-${kind}">${esc(tip)}</span></span>`;
}
function statusBar(status, url, redo = false) {
  // Redo from chart sits right of the Insurance badge (Ryan, 2026-12-14). It's a button of the draft form.
  const btn = redo ? `<button class="tdc-btn tdc-redo-btn" type="submit" name="action" value="redo" formnovalidate title="Changed today's procedures in Open Dental? Rebuilds the note from the chart; what's typed in the note is replaced."><span data-icon="refresh"></span> Redo from chart</button>` : '';
  return `<div class="tdc-notestatus-wrap"><div class="tdc-notestatus" id="note-status" data-url="${esc(url)}" role="status" aria-live="polite">${statusBadge('board', 'Board', status.board)}${statusBadge('insurance', 'Insurance', status.insurance)}</div>${btn}</div>`;
}

const PICK_SOURCE = {
  blank: { status: 'warn', text: 'Needs you' },
  alert: { status: 'alert', text: 'Open Dental alert' },
  learned: { status: 'ok', text: 'Your usual' },
  chart: { status: 'info', text: 'From the chart' },
  history: { status: 'info', text: 'From this patient' },
  rule: { status: 'ok', text: 'By tooth' },
  usual: { status: 'new', text: 'Usual' },
};
/** Quick picks (Ryan, 2026-12-14): every filled or blank field with its choices, one tap to change. */
// Quick picks (Ryan, 2026-12-14): only what still needs you shows; a row hides once it's picked or
// typed. "Show all choices" brings every row back, the ones Smart Notes filled in too.
// The text just before and after ___(Label) on its drafted line ("Vitals: " … ""), so a pick can
// still find its spot after the blank itself was changed.
function aroundBlank(drafted, label) {
  const blank = `___(${label})`;
  const line = String(drafted || '').split('\n').find((l) => l.includes(blank));
  if (!line) return null;
  const at = line.indexOf(blank);
  return { before: line.slice(Math.max(0, at - 30), at).split(')').pop(), after: line.slice(at + blank.length, at + blank.length + 12).split('___(')[0] };
}

// What was filled into a blank: the drafted line around ___(Label), found again in the note now.
function filledValue(drafted, text, label) {
  const a = aroundBlank(drafted, label);
  if (!a) return '';
  const { before, after } = a;
  const t = String(text || '');
  const i = before ? t.indexOf(before) : -1;
  if (i < 0) return '';
  const rest = t.slice(i + before.length).split('\n')[0];
  const end = after.trim() ? rest.indexOf(after) : -1;
  const v = (end >= 0 ? rest.slice(0, end) : rest).trim();
  return v.length <= 200 && !v.includes('___(') ? v : '';
}

// A filling's surfaces: toggle letters, then change the planned procedure (and its code) in Open Dental.
function surfacesRow(f) {
  const on = new Set(String(f.value || '').split(''));
  return `<div class="tdc-pick tdc-pick-surf" data-label="Surfaces" data-where="${esc(f.where)}" data-value="${esc(f.value || '')}" data-mark="${esc(f.mark || '')}" data-tooth="${esc(f.tooth)}" data-done="1" hidden>
  <div class="tdc-pick-q"><strong>Surfaces ${esc(f.where)}</strong> <span class="tdc-chip" data-status="info">From the chart</span> <span class="tdc-muted">Planned fillings only; the code follows (e.g. D2391 → D2392).</span></div>
  <div class="tdc-seg tdc-pick-opts" role="group" aria-label="Surfaces ${esc(f.where)}">${(f.options || []).map((o) => `<button type="button" data-surf="${esc(o)}" aria-pressed="${on.has(o) ? 'true' : 'false'}">${esc(o)}</button>`).join('')}</div>
  <div class="tdc-btn-row"><button type="button" class="tdc-btn" data-surf-apply>Change in Open Dental</button></div>
</div>`;
}

function picksCard(fields, text = '', { drafted = '', removeUrl = '', surfacesUrl = '' } = {}) {
  if (!Array.isArray(fields) || !fields.length) return '';
  const order = { blank: 0, alert: 1, history: 2, rule: 3, learned: 4, usual: 5 };
  const list = [...fields].sort((a, b) => (order[a.source] ?? 6) - (order[b.source] ?? 6));
  const t = String(text || '');
  // A blank counts as done once its ___(Label) is gone from the note; an alert once the line no longer waits.
  const open = (f) => (f.source === 'blank' || f.source === 'alert') && t.includes(`___(${f.label})`);
  const row = (f) => {
    if (f.kind === 'surfaces') return surfacesUrl ? surfacesRow(f) : ''; // chart changes: doctor, hygienist, owner
    const src = PICK_SOURCE[f.source] || PICK_SOURCE.usual;
    const name = `${f.question}${f.where ? ` ${f.where}` : ''}`;
    const done = !open(f);
    // The value in the note now: a filled blank's words, or the option the note has.
    let now = f.value || '';
    if (done && !now && (f.source === 'blank' || f.source === 'alert')) now = filledValue(drafted, t, f.label);
    if (now && !t.includes(now)) now = (f.options || []).find((o) => t.includes(o)) || now;
    const typed = now && !(f.options || []).includes(now) ? now : '';
    const opts = [...new Set([...(f.value && !(f.options || []).includes(f.value) ? [f.value] : []), ...(f.options || [])])];
    const noBuildup = removeUrl && f.label === 'Dx Buildup' && f.where ? `<button type="button" data-nobuildup="${esc(f.where.replace(/^#/, ''))}" aria-pressed="false">No buildup needed</button>` : '';
    const around = aroundBlank(drafted, f.label);
    return `<div class="tdc-pick" data-label="${esc(f.label)}" data-where="${esc(f.where || '')}" data-value="${esc(now)}"${around ? ` data-prefix="${esc(around.before)}" data-suffix="${esc(around.after)}"` : ''}${done ? ' data-done="1" hidden' : ''}>
  <div class="tdc-pick-q"><strong>${esc(name)}</strong> <span class="tdc-chip" data-status="${done && f.source === 'blank' ? 'ok' : src.status}">${f.source === 'history' ? '<span data-icon="spark"></span> ' : ''}${esc(done && f.source === 'blank' ? 'Filled in' : src.text)}</span>${f.from ? ` <span class="tdc-muted">${esc(f.from)}</span>` : ''}</div>
  ${opts.length || noBuildup ? `<div class="tdc-seg tdc-pick-opts" role="group" aria-label="${esc(name)}">${opts.map((o) => `<button type="button" data-pick="${esc(o)}" aria-pressed="${o === now ? 'true' : 'false'}">${esc(o)}</button>`).join('')}${noBuildup}</div>` : ''}
  ${!f.many && (f.source === 'blank' || !opts.length) ? `<div class="tdc-pick-type"><input type="text" maxlength="200" aria-label="Type ${esc(name)}" placeholder="Type it" value="${esc(typed)}"> <button type="button" class="tdc-btn" data-pick-typed>${typed ? 'Change' : 'Fill'}</button></div>` : ''}
</div>`;
  };
  const waiting = list.filter((f) => f.kind !== 'surfaces' && open(f)).length;
  return `<section class="tdc-card tdc-picks" id="picks" aria-label="Quick picks"${removeUrl ? ` data-remove-url="${esc(removeUrl)}"` : ''}${surfacesUrl ? ` data-surfaces-url="${esc(surfacesUrl)}"` : ''}>
  <div class="tdc-picks-top"><h3 class="tdc-picks-h">Quick picks</h3><button type="button" class="tdc-btn" id="picks-all" aria-pressed="false" data-count="${list.length}">Show all choices (${list.length})</button></div>
  <p class="tdc-muted">Tap to put it in the note; done rows hide.</p>
  <p class="tdc-picks-empty" id="picks-empty"${waiting ? ' hidden' : ''}><span data-icon="check"></span> Nothing left to pick.</p>
  ${list.map(row).join('')}
</section>`;
}

// Today's procedures under the patient's name (Ryan, 2026-12-14): big, code and plain words, and a
// tick for each one the note goes on. The ticks belong to the draft form (form="draft-form").
function procsBlock(done, planned, chosen, written, earlierDay) {
  const line = (p) => `<span class="tdc-proc-what"><span class="tdc-proc-code tdc-mono">${esc(p.procCode || p.ProcCode || p.code || '')}</span> ${p.ToothNum || p.tooth ? `<strong>#${esc(T(p.ToothNum || p.tooth))}${p.Surf || p.surfaces ? ` ${esc(p.Surf || p.surfaces)}` : ''}</strong> ` : ''}${esc(p.descript || '')}</span>`;
  if (done.length) {
    const tick = (p, sub) => `<label class="tdc-proc${sub ? ' tdc-proc-sub' : ''}"><input type="checkbox" name="proc" value="${esc(p.ProcNum)}"${!chosen || chosen.has(Number(p.ProcNum)) ? ' checked' : ''}${written ? ' disabled' : ''} form="draft-form"> ${line(p)}</label>`;
    return `<fieldset class="tdc-procs"><legend>${earlierDay ? `Completed on ${esc(ymdDate(earlierDay))}` : 'Completed today'}: the note goes on the ticked ones</legend>
${orderProcs(done).map((g) => tick(g.p) + g.subs.map((x) => tick(x, true)).join('')).join('')}
</fieldset>`;
  }
  if (planned.length) {
    return `<div class="tdc-procs"><p class="tdc-procs-h">Planned for today, not marked complete yet</p>
${orderProcs(planned).map((g) => `<div class="tdc-proc">${line(g.p)}</div>` + g.subs.map((x) => `<div class="tdc-proc tdc-proc-sub">${line(x)}</div>`).join('')).join('')}
<p class="tdc-muted">Set them complete in Open Dental before Confirm; the note goes on completed procedures.</p></div>`;
  }
  return `<p class="tdc-muted">${earlierDay ? `No completed procedures on ${esc(ymdDate(earlierDay))}.` : 'No procedures today yet.'} Set the work complete in Open Dental, then Confirm.</p>`;
}

// The wording check's suggestions (Ryan, 2026-12-14): use a fix, use them all, or Confirm again to keep the note.
/** Treatment Planner's exam note for this visit (#91): shown until it's in the note. */
function examCard(exam) {
  return `<section class="tdc-card tdc-exam" id="exam" aria-labelledby="exam-h">
  <h3 id="exam-h"><span data-icon="clipboard"></span> Exam note from Treatment Planner</h3>
  <p class="tdc-muted">Findings, diagnosis and the plan confirmed today. Start the note from it, then add the rest.</p>
  <details><summary>Show it</summary><pre class="tdc-exam-text">${esc(exam)}</pre></details>
  <div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="exam" formnovalidate><span data-icon="plus"></span> Start from the exam note</button></div>
</section>`;
}

function proofCard(issues) {
  return `<section class="tdc-card tdc-proof" id="proof" aria-labelledby="proof-h">
  <h3 id="proof-h"><span data-icon="spark"></span> Wording check before Confirm</h3>
  <ul class="tdc-proof-list">${issues.map((i, k) => `<li class="tdc-proof-item" data-orig="${esc(i.original)}" data-fix="${esc(i.fix)}">
    <span class="tdc-chip" data-status="warn">${esc(i.why || 'wording')}</span>
    <span class="tdc-proof-was"><del>${esc(i.original)}</del></span> <span aria-hidden="true">→</span> <span class="tdc-proof-fix">${i.fix ? `<ins>${esc(i.fix)}</ins>` : '<em>remove it</em>'}</span>
    <button type="button" class="tdc-btn" data-proof-use="${k}">${i.fix ? 'Use fix' : 'Remove'}</button></li>`).join('')}</ul>
  <div class="tdc-btn-row"><button type="button" class="tdc-btn tdc-btn-primary" data-proof-all>Use all fixes</button><span class="tdc-muted">Or keep it as is: tap Confirm again.</span></div>
</section>`;
}

function draftPage(who, opts, { existing = [], draft, patient, todayProcs, plannedProcs = [], recentProcs, canConfirm, canChart = canConfirm, provOptions = [], provDefault = null, error, writeNote, checks = [], earlierDay = '', micReady = false }) {
  const b = esc(who.base);
  const d = draft;
  let body;
  const n = d.note;
  const chosen = Array.isArray(n.procNums) ? new Set(n.procNums.map(Number)) : null;
  const src = n.source || { type: 'dictation', names: [] };
  const blanks = n.written ? [] : noteBlanks(n.text);
  const status = statusOf(checks, blanks);
  body = `<div class="tdc-notework${n.written || !(n.fields || []).length ? '' : ' tdc-notework-2'}"><div class="tdc-card tdc-form tdc-notecard">
  <div class="tdc-row-chips"><span class="tdc-chip" data-status="${src.type === 'dictation' ? 'new' : 'ok'}">Started from: ${esc(SOURCE_NAMES[src.type] || 'Dictation only')}${src.names && src.names.length ? ` · ${esc(src.names.join(', '))}` : ''}</span></div>
  <div class="tdc-notehead"><label for="note-text">Note text</label>${n.written ? '' : statusBar(status, `${who.base}/draft/${d.id}/status`, false)}</div>
  <div class="tdc-hlwrap"><div class="tdc-hl" id="note-hl" aria-hidden="true"></div><textarea id="note-text" name="noteText" class="tdc-dictation" rows="12" maxlength="20000" spellcheck="false" aria-describedby="note-hl-hint">${esc(n.text)}</textarea></div>
  ${n.written ? '' : '<p class="tdc-muted" id="note-hl-hint"><mark class="tdc-hl-blank">Yellow</mark> still needs you; <mark class="tdc-hl-pick">blue</mark> can be changed. Tap one to open its choices.</p>'}
</div>
<div class="tdc-notework-left">${!n.written ? existingCard(b, d.patNum, existing, { day: earlierDay }) : ''}${!n.written && d.examNote && !String(n.text || '').includes(String(d.examNote).trim()) ? examCard(d.examNote) : ''}${!n.written && d.proof && d.proof.hash === sha256(n.text) ? proofCard(d.proof.issues) : ''}${n.written ? '' : `<div class="tdc-btn-row tdc-leftbar"><button class="tdc-btn tdc-save-top" type="submit" name="action" value="save" id="save-top" data-icon="check">Save changes</button>${n.start === 'blocks' ? '<button class="tdc-btn tdc-redo-btn" type="submit" name="action" value="redo" formnovalidate title="Changed today&#39;s procedures in Open Dental? Rebuilds the note from the ticked procedures; what&#39;s typed in the note is replaced."><span data-icon="refresh"></span> Redo from chart</button>' : ''}</div>`}${n.written ? '' : `<div class="tdc-card tdc-form tdc-revise" id="revise">
  <label for="additions">Add or correct</label>
  <textarea id="additions" name="additions" rows="2" maxlength="8000" spellcheck="false" autocomplete="off" placeholder="Say it or type it: two carps articaine, shade A2, PARQ given"></textarea>
  <div class="tdc-btn-row">${micReady ? `<button class="tdc-btn" type="button" id="mic-btn" data-url="${b}/transcribe" data-target="additions" data-next="Update the note" aria-pressed="false"><span data-icon="mic"></span> <span id="mic-label">Office mic</span></button>
    <meter id="mic-level" min="0" max="1" value="0" hidden aria-label="Mic level"></meter>` : ''}<button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="revise" formnovalidate><span data-icon="edit"></span> Update the note</button></div>
  ${micReady ? '<span class="tdc-muted" id="mic-status" role="status" aria-live="polite"></span><p class="tdc-mic-live" id="mic-live" aria-hidden="true" hidden></p>' : ''}
</div>`}
${n.written ? '' : picksCard(n.fields, n.text, { drafted: n.drafted, removeUrl: canChart ? `${who.base}/draft/${d.id}/remove-buildup` : '', surfacesUrl: canChart ? `${who.base}/draft/${d.id}/surfaces` : '' })}</div></div>

<fieldset class="tdc-card tdc-form tdc-notetype tdc-notetype-small">
  <legend>Where it goes</legend>
  <label class="tdc-check"><input type="radio" name="noteType" value="group"${n.type !== 'addendum' ? ' checked' : ''}> Group note on the ticked procedures</label>
  <label class="tdc-check"><input type="radio" name="noteType" value="addendum"${n.type === 'addendum' ? ' checked' : ''}> Addendum to an earlier note</label>
  ${!n.written && provOptions.length ? `<label class="tdc-notetype-prov" data-show-for="group">Provider <select name="provNum" aria-label="Provider the group note goes under"><option value="0"${!provDefault ? ' selected' : ''}>Patient's primary provider</option>${provOptions.map((p) => `<option value="${esc(p.provNum)}"${Number(provDefault) === p.provNum ? ' selected' : ''}>${esc(p.abbr)} · ${esc(p.name)}</option>`).join('')}</select></label>` : ''}
  <span data-show-for="addendum"><select name="addendumProc" aria-label="Procedure for the addendum"><option value="">Choose a procedure…</option>${recentProcs.map((p) => `<option value="${esc(p.ProcNum)}"${Number(n.procNum) === Number(p.ProcNum) ? ' selected' : ''}>${esc(ymdDate(String(p.ProcDate).slice(0, 10)))} · ${esc(p.procCode || p.ProcCode)}${p.ToothNum ? ` #${esc(T(p.ToothNum))}` : ''}${p.Surf ? ` ${esc(p.Surf)}` : ''}</option>`).join('')}</select></span>
</fieldset>`;

  const count = `${(d.note.text || '').length} characters`;
  const confirmBlock = canConfirm
    ? `<button class="tdc-btn tdc-btn-primary tdc-btn-big" type="submit" name="action" value="confirm" id="confirm-btn"><span data-icon="check"></span> Confirm and write to Open Dental</button>`
    : '';
  return layout(who, { title: ptTitle(draft.patNum), ...opts }, `${pagehead({ icon: 'note', title: 'Note draft', count, help: 'Check every line against what was said. Edit anything, then Confirm to write it to Open Dental. Nothing is signed: sign in Open Dental as usual. Discard throws the draft away.' })}
${error ? callout('alert', 'Not written', `${esc(error)}`) : ''}
${earlierDay ? callout('info', `Note for ${ymdDate(earlierDay)}`, `Drafted from that day's work. The group note goes on the procedures completed on ${ymdDate(earlierDay)}.`) : ''}
${writeNote ? callout('info', 'Testing', `${esc(writeNote)}`) : ''}
${!canConfirm ? callout('info', 'Waiting for Confirm', 'A doctor, hygienist, assistant or owner confirms this draft. You can still edit it.') : ''}
<section class="tdc-list" aria-label="Patient">
<h3 class="tdc-gh" data-nofold><span>Patient</span></h3>
<div class="tdc-row" data-status="accent">
  <div class="tdc-row-main">
    <p class="tdc-row-title tdc-pt-name">${esc(patient ? patientName(patient) : `Patient #${d.patNum}`)} <span class="tdc-id">#${esc(d.patNum)}</span>${flexBtn(opts, d.patNum) ? ` <span class="tdc-ptflex">${flexBtn(opts, d.patNum)}</span>` : ''}</p>
    ${procsBlock(todayProcs, plannedProcs, chosen, n.written, earlierDay)}
    <div class="tdc-row-sub">Dictated by <strong>${esc(d.dictatedBy.name)}</strong> · ${esc(rowDate(d.createdAt))} ${esc(rowTime(d.createdAt))}${d.editedBy ? ` · last edited by <strong>${esc(d.editedBy.name)}</strong>` : ''}</div>
    ${n.written ? '' : `<div class="tdc-row-sub tdc-stillneeded" id="note-blanks"${blanks.length ? '' : ' hidden'}><span class="tdc-chip" data-status="warn">Still to fill</span> <span id="note-blanks-list">${esc(blanks.join(' · '))}</span></div>`}
    ${(() => { const ws = (d.warnings || []).filter((w) => !/^Fill in before Confirm:/.test(w) && !(todayProcs.length && /^Drafted from today's planned work/.test(w))); return ws.length ? `<ul class="tdc-patient-checks">${ws.map((w) => `<li><span class="tdc-chip" data-status="warn">Check</span> ${esc(w)}</li>`).join('')}</ul>` : ''; })()}
  </div>
</div>
</section>
<form method="post" action="${b}/draft/${esc(d.id)}" id="draft-form" autocomplete="off">
<input type="hidden" name="version" value="${esc(d.version)}">
${body}
${!n.written && canConfirm ? confirmWhy(blanks, checks, !!d.confirmTried) : ''}
<div class="tdc-btn-row tdc-draft-actions">
  ${confirmBlock}
  <button class="tdc-btn" type="submit" name="action" value="save">Save changes</button>
  <button class="tdc-btn tdc-btn-danger" type="submit" name="action" value="discard" id="discard-btn" formnovalidate>Discard draft</button>
  <span class="tdc-muted" id="confirm-status" role="status" aria-live="polite"></span>
</div>
</form>
<div class="tdc-scrim" id="discard-dialog" hidden>
  <div class="tdc-dialog" role="dialog" aria-modal="true" aria-labelledby="discard-title">
    <h2 id="discard-title">Discard this draft?</h2>
    <p>The draft is deleted. Nothing was written to Open Dental.</p>
    <div class="tdc-btn-row"><button class="tdc-btn tdc-btn-danger" type="button" id="discard-yes">Discard</button><button class="tdc-btn" type="button" id="discard-no">Keep it</button></div>
  </div>
</div>`);
}

// ---------------------------------------------------------------- done (read-back)
function donePage(who, opts, { result, patient, patNum }) {
  const b = esc(who.base);
  const r = result;
  let rows;
  rows = `<section class="tdc-list" aria-label="Written">
<h3 class="tdc-gh" data-status="${r.allOk ? 'ok' : 'alert'}" data-nofold><span>${r.noteType === 'addendum' ? 'Addendum' : 'Group note'}</span></h3>
<div class="tdc-row" data-status="${r.ok ? 'ok' : 'alert'}">
  <div class="tdc-row-main">
  <p class="tdc-row-title">${r.noteType === 'addendum' ? `Added to the note on ProcNum ${esc(r.procNum)}` : `Group note covering ${plural(r.covered.length, 'procedure')}`}</p>
  <div class="tdc-row-chips"><span class="tdc-chip">ProcNum ${esc(r.procNum)}</span>${r.ok ? '<span class="tdc-chip" data-status="ok">Read back</span>' : '<span class="tdc-chip" data-status="alert">Check in Open Dental</span>'}<span class="tdc-chip" data-status="warn">Unsigned</span></div>
  </div>
  <div class="tdc-btn-row"><a class="tdc-btn tdc-btn-primary" href="${b}/unsigned/${esc(r.procNum)}?pat=${esc(patNum)}"><span data-icon="check"></span> Review and sign</a><a class="tdc-btn" href="${b}/edit/${esc(r.procNum)}?pat=${esc(patNum)}"><span data-icon="edit"></span> Edit note</a></div>
</div>
</section>`;
  const head = r.allOk ? 'Written to Open Dental' : 'Written. Please check it in Open Dental';
  return layout(who, { title: ptTitle(patNum), ...opts }, `${pagehead({ icon: r.allOk ? 'check' : 'alert', title: head, status: r.allOk ? 'ok' : 'warn', count: patient ? patientName(patient) : `#${patNum}`, help: 'What Open Dental has now, read back right after writing. Nothing was signed yet: Review and sign, or Edit note to change it.' })}
${r.readBackError ? callout('warn', 'Read-back failed', `${esc(r.readBackError)}`) : ''}
${rows}
<div class="tdc-btn-row">
  <a class="tdc-btn tdc-btn-primary" href="${b}/?pat=${esc(patNum)}">Another note for this patient</a>
  <a class="tdc-btn" href="${b}/">Today's patients</a>
</div>`);
}

// ---------------------------------------------------------------- unsigned notes

/** The provider's unsigned notes, oldest first, grouped by day. Reading only. */
function unsignedPage(who, opts, { rows, truncated, days, everyone, canEveryone, notLinked, linked = [], isOwner, today = '' }) {
  const age = (ymd) => { const d = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${ymd}T12:00:00Z`)) / 86400000); return !Number.isFinite(d) ? '' : d <= 0 ? 'Today' : d === 1 ? '1 day ago' : `${d} days ago`; };
  const b = esc(who.base);
  const q = (o) => { const s = new URLSearchParams(); if (o.all) s.set('all', '1'); if (o.days === 90) s.set('days', '90'); const t = s.toString(); return `${b}/unsigned${t ? `?${t}` : ''}`; };
  const groups = new Map();
  for (const r of rows) {
    const k = String(r.ProcDate).slice(0, 10);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const list = [...groups].map(([day, rs]) => `<h3 class="tdc-gh" data-status="warn"><span>${esc(ymdDate(day))}</span><span class="tdc-gcount">${rs.length}</span></h3>
<div class="tdc-list">${rs.map((r) => `<div class="tdc-row" data-status="warn" data-tdc-patient="${esc(r.PatNum)}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(listName(r))} <span class="tdc-id">#${esc(r.PatNum)}</span></p>
    <div class="tdc-row-chips">${r.ProcCode === '~GRP~' ? '<span class="tdc-chip">Group note</span>' : `<span class="tdc-chip tdc-mono">${esc(r.ProcCode)}</span>${r.Descript ? `<span class="tdc-chip">${esc(String(r.Descript).slice(0, 60))}</span>` : ''}`}${everyone && r.Provider ? `<span class="tdc-chip">${esc(r.Provider)}</span>` : ''}<span class="tdc-chip" data-status="warn">Unsigned</span></div>
  </div>
  <div class="tdc-row-side"><div class="tdc-mono">${esc(age(String(r.ProcDate).slice(0, 10)))}</div></div>
  <div class="tdc-row-act"><a class="tdc-btn" href="${b}/unsigned/${esc(r.ProcNum)}?pat=${esc(r.PatNum)}">${everyone ? 'Read' : 'Review'}</a></div>
</div>`).join('\n')}</div>`).join('\n');

  // Segmented controls as the Daysheet does them (DESIGN §5 Group by): GET buttons with aria-pressed.
  const seg = (label, name, keep, items) => `<form method="get" action="${b}/unsigned" style="display:contents">${keep}<span class="tdc-seg-label">${label}</span><div class="tdc-seg" role="group" aria-label="${label}">${items.map(([text, value, on]) => `<button type="submit" name="${name}" value="${value}" aria-pressed="${on}">${text}</button>`).join('')}</div></form>`;
  const keepDays = days === 90 ? '<input type="hidden" name="days" value="90">' : '';
  const keepAll = everyone && canEveryone ? '<input type="hidden" name="all" value="1">' : '';
  const segs = [
    canEveryone ? seg('Show', 'all', keepDays, [['Mine', '', !everyone], ['Everyone', '1', everyone]]) : '',
    notLinked ? '' : seg('Last', 'days', keepAll, [['30 days', '30', days !== 90], ['90 days', '90', days === 90]]),
  ].filter(Boolean);
  const controls = segs.length ? `<div class="tdc-groupby tdc-unsigned-controls">${segs.join('')}</div>` : '';
  const whose = everyone ? 'Everyone' : linked.length ? linked.map((p) => p.abbr || p.name).join(', ') : '';

  let body;
  if (notLinked) {
    body = `<div class="tdc-empty"><p>Your login isn't linked to an Open Dental provider yet</p>${isOwner ? `Link it in <a href="${b}/settings#providers">Settings › Smart Notes → Who is which provider</a>.` : 'Ask the owner to link it in Dashboard → Settings → Smart Notes → Who is which provider. Then your unsigned notes show here.'}</div>`;
  } else if (!rows.length) {
    body = `<div class="tdc-empty"><p>All signed</p>No unsigned notes in the last ${days} days.</div>`;
  } else {
    body = `${callout('info', 'Review, then sign', 'Tap Review to read a note in full, then sign your own notes on your own tap.')}
${truncated ? callout('warn', 'Not all shown', 'There are more than 300. The oldest are listed first.') : ''}
<section aria-label="Unsigned notes">${list}</section>`;
  }
  return layout(who, { title: 'Unsigned notes', current: '/unsigned', ...opts }, `${pagehead({ icon: 'note', title: 'Unsigned notes', count: notLinked ? '' : `${plural(rows.length, 'note')}${whose ? ` · ${whose}` : ''}`, help: 'Notes in Open Dental that aren\'t signed yet: completed procedures and group notes, oldest first. Each provider sees their own. Nothing here changes Open Dental.' })}
${controls}
${body}`);
}


/** One unsigned note in full, with Sign for its own provider (dental-office-suite#5). */
function signPage(who, opts, v) {
  const b = esc(who.base);
  const name = v.patient ? patientName(v.patient) : `Patient #${v.patNum}`;
  const what = `${v.code === '~GRP~' ? 'Group note' : v.code}${v.tooth ? ` #${T(v.tooth)}` : ''}${v.surf ? ` ${v.surf}` : ''}`;
  const blanks = noteBlanks(v.text);
  const can = !v.signBlocked && !blanks.length;
  return layout(who, { title: ptTitle(v.patNum), current: '/unsigned', narrow: true, ...opts }, `${pagehead({ icon: 'note', title: 'Review note', count: `${esc(name)} · ${esc(ymdDate(v.date))}`, help: 'Read the note exactly as it is in Open Dental. Sign adds a line saying you reviewed and signed it, with the time and your login, and signs it in Open Dental. Nothing else changes.' })}
${v.notice ? `<div data-tdc-celebrate="chime">${callout('ok', v.notice)}</div>` : ''}${v.error ? callout('alert', 'Not signed', esc(v.error)) : ''}
<section class="tdc-card" aria-label="The note">
  <div class="tdc-row-chips"><span class="tdc-chip tdc-mono">${esc(what)}</span>${v.provAbbr ? `<span class="tdc-chip">${esc(v.provAbbr)}</span>` : ''}${v.signed ? '<span class="tdc-chip" data-status="ok">Signed</span>' : '<span class="tdc-chip" data-status="warn">Unsigned</span>'}<span class="tdc-id">#${esc(v.patNum)}</span>${flexBtn(opts, v.patNum) ? `<span class="tdc-ptflex">${flexBtn(opts, v.patNum)}</span>` : ''}</div>
  ${v.text ? `<pre class="tdc-note-text">${esc(v.text)}</pre>` : '<p class="tdc-muted">No note on this procedure.</p>'}
</section>
${blanks.length ? callout('warn', 'Blanks left', ` Fill these in Open Dental before signing: ${esc(blanks.join(' · '))}.`) : ''}
${!v.error && v.signBlocked ? callout('info', 'Sign in Open Dental', esc(v.signBlocked)) : ''}
<div class="tdc-btn-row">
${can ? `<form method="post" action="${b}/unsigned/${esc(v.procNum)}" style="display:contents"><input type="hidden" name="pat" value="${esc(v.patNum)}"><input type="hidden" name="h" value="${esc(v.hash)}"><button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="sign"><span data-icon="check"></span> Sign as ${esc(who.name || who.user)}</button></form>` : ''}
${v.text ? `<a class="tdc-btn" href="${b}/edit/${esc(v.procNum)}?pat=${esc(v.patNum)}"><span data-icon="edit"></span> Edit note</a>` : ''}
${v.notice ? `<a class="tdc-btn" href="${b}/unsigned">Back to Unsigned notes</a>` : ''}
</div>
${can ? '<p class="tdc-muted">By signing you confirm you read this note and it is correct. If the note changes in Open Dental before you tap, nothing is signed and you\'ll see the new text.</p>' : ''}`);
}

// Edit a written note (Ryan, 2026-12-14). Saving makes a new version in Open Dental (the old one
// stays in its history); a signed note's new version needs signing again.
function editPage(who, opts, v) {
  const b = esc(who.base);
  const name = v.patient ? patientName(v.patient) : `Patient #${v.patNum}`;
  const what = `${v.code === '~GRP~' ? 'Group note' : v.code}${v.tooth ? ` #${T(v.tooth)}` : ''}${v.surf ? ` ${v.surf}` : ''}`;
  const text = v.draftText != null ? v.draftText : v.text;
  return layout(who, { title: ptTitle(v.patNum), current: '/unsigned', narrow: true, ...opts }, `${pagehead({ icon: 'note', title: 'Edit note', count: `${esc(name)} · ${esc(ymdDate(v.date))}`, help: 'Change the note and tap Save. Open Dental keeps the earlier version in its note history.' })}
${v.error ? callout('alert', 'Not saved', esc(v.error)) : ''}
${v.editBlocked ? callout('info', 'Not yours to edit', esc(v.editBlocked)) : ''}
${v.signed && !v.editBlocked ? callout('warn', 'This note is signed', 'Saving keeps the signed version in Open Dental\'s history and makes your new text unsigned: you\'ll sign it again.') : ''}
<form class="tdc-card tdc-form" method="post" action="${b}/edit/${esc(v.procNum)}">
  <div class="tdc-row-chips"><span class="tdc-chip tdc-mono">${esc(what)}</span>${v.provAbbr ? `<span class="tdc-chip">${esc(v.provAbbr)}</span>` : ''}${v.signed ? '<span class="tdc-chip" data-status="ok">Signed</span>' : '<span class="tdc-chip" data-status="warn">Unsigned</span>'}<span class="tdc-id">#${esc(v.patNum)}</span>${flexBtn(opts, v.patNum) ? `<span class="tdc-ptflex">${flexBtn(opts, v.patNum)}</span>` : ''}</div>
  <input type="hidden" name="pat" value="${esc(v.patNum)}"><input type="hidden" name="h" value="${esc(v.hash)}">
  <label for="edit-text">Note text</label>
  <textarea id="edit-text" name="note" class="tdc-dictation" rows="14" maxlength="20000" spellcheck="true"${v.editBlocked ? ' readonly' : ''}>${esc(text)}</textarea>
  <div class="tdc-btn-row">${v.editBlocked ? '' : '<button class="tdc-btn tdc-btn-primary" type="submit" data-icon="check">Save in Open Dental</button>'}<a class="tdc-btn" href="${b}/unsigned/${esc(v.procNum)}?pat=${esc(v.patNum)}">Cancel</a></div>
</form>`);
}

/** After Sign: what Open Dental now holds. */
function signedPage(who, opts, v) {
  const b = esc(who.base);
  const name = v.patient ? patientName(v.patient) : `Patient #${v.patNum}`;
  return layout(who, { title: ptTitle(v.patNum), current: '/unsigned', narrow: true, ...opts }, `${pagehead({ icon: 'note', title: 'Signed', celebrate: 'chime', count: `${esc(name)} · ${esc(ymdDate(v.date))}` })}
${callout('ok', 'Signed in Open Dental', 'Read back from Open Dental: the note is signed, with the line below at the end.')}
<section class="tdc-card" aria-label="Signed note">
  <pre class="tdc-note-text">${esc((v.signed && v.signed.note) || '')}</pre>
</section>
<div class="tdc-btn-row"><a class="tdc-btn tdc-btn-primary" href="${b}/unsigned">Back to Unsigned notes</a></div>`);
}

// ---------------------------------------------------------------- history
function historyPage(who, opts, { entries, nameOf, all }) {
  const b = esc(who.base);
  const groups = new Map();
  for (const e of entries) {
    const k = rowDate(e.time);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const list = entries.length
    ? [...groups].map(([day, es]) => `<h3 class="tdc-gh"><span>${esc(day)}</span><span class="tdc-gcount">${es.length}</span></h3>
${es.map((e) => `<div class="tdc-row" data-status="${e.result === 'written' ? 'ok' : e.result === 'discarded' ? 'new' : 'alert'}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(nameOf(e.patNum))} <span class="tdc-id">#${esc(e.patNum)}</span></p>
    <div class="tdc-row-chips"><span class="tdc-chip">${e.kind === 'plan' ? 'Treatment plan' : 'Note'}</span>${e.noteSource ? `<span class="tdc-chip">${esc(SOURCE_NAMES[e.noteSource.type] || '')}${e.noteSource.names && e.noteSource.names.length ? `: ${esc(e.noteSource.names.join(', '))}` : ''}</span>` : ''}${e.noteEdited === false ? '<span class="tdc-chip">Used as drafted</span>' : ''}${e.textSource === 'mic' ? '<span class="tdc-chip">Office mic</span>' : ''}${typeof e.draftSeconds === "number" ? `<span class="tdc-chip">Drafted in ${esc(String(e.draftSeconds))} s</span>` : ''}${e.result === 'written' ? '<span class="tdc-chip" data-status="ok">Written</span>' : e.result === 'discarded' ? '<span class="tdc-chip" data-status="new">Discarded</span>' : '<span class="tdc-chip" data-status="alert">Partly written</span>'}</div>
    <div class="tdc-row-sub">Dictated by <strong>${esc(e.dictatedBy?.name || '')}</strong>${e.confirmedBy ? ` · confirmed by <strong>${esc(e.confirmedBy.name)}</strong>` : ''}${e.discardedBy ? ` · discarded by <strong>${esc(e.discardedBy.name)}</strong>` : ''}</div>
  </div>
  <div class="tdc-row-side"><div>${esc(rowTime(e.time))}</div></div>
</div>`).join('\n')}`).join('\n')
    : '<div class="tdc-empty"><p>No history yet</p>Confirmed and discarded drafts show up here.</div>';
  const seg = who.roles.includes('owner')
    ? `<div class="tdc-groupby"><span class="tdc-seg-label">Show</span><form class="tdc-seg" role="group" aria-label="Show" method="get" action="${b}/history"><button type="submit" aria-pressed="${!all}">Mine</button><button type="submit" name="all" value="1" aria-pressed="${!!all}">Everyone</button></form></div>`
    : '';
  return layout(who, { title: 'History', current: '/history', ...opts }, `${pagehead({ icon: 'history', title: 'History', count: plural(entries.length, 'entry', 'entries'), help: 'What was written to Open Dental from Smart Notes: who dictated, who confirmed, and the codes and teeth. Note text is not kept here; it is in the chart.' })}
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

/** Settings: the checks shown before Confirm. Built-in ones on/off; the office's own as rows. */
// Settings (DESIGN.md "Module settings pages", Ryan 2026-12-14): the suite's standard header and setting rows;
// on/off is a switch. The main settings are one form (the server saves them together), so every card's Save saves all.
const setRow = (name, help, ctl, cls = '') => `<div class="tdc-setrow${cls ? ` ${cls}` : ''}"><div class="tdc-setrow-text"><span class="tdc-setrow-name">${name}</span>${help ? `<span class="tdc-setrow-help">${help}</span>` : ''}</div><div class="tdc-setrow-ctl">${ctl}</div></div>`;
const toggle = (name, on, label) => `<label class="tdc-toggle"><input type="checkbox" role="switch" name="${name}" value="1"${on ? ' checked' : ''} aria-label="${label}"><span></span></label>`;
const saveRow = '<div class="tdc-setsave"><button class="tdc-btn tdc-btn-primary" type="submit">Save</button></div>';
const KEY_NAMES = { MODULE_SECRET: 'Module secret', GATEWAY_KEY: 'Gateway key', GATEWAY_URL: 'Gateway address', ANTHROPIC_API_KEY: 'Anthropic key' };

function checksCard(b, checks) {
  const off = new Set(checks.off);
  // One empty row for a new check (Ryan, 2026-12-17: not three); Save, and a new empty row comes back.
  const rows = [...checks.custom, ...(checks.custom.length < MAX_CHECKS ? [null] : [])];
  const row = (r, i) => `<tr>
  <td><input name="c${i}.codes" value="${esc(r ? r.codes.join(', ') : '')}" maxlength="200" class="tdc-mono" autocapitalize="characters" spellcheck="false" aria-label="${r ? `Check ${i + 1}` : 'New check'}: procedure codes" placeholder="${!r ? 'D2740, D27*' : ''}"></td>
  <td><input name="c${i}.words" value="${esc(r ? r.words.join(', ') : '')}" maxlength="400" spellcheck="false" aria-label="${r ? `Check ${i + 1}` : 'New check'}: words that count" placeholder="${!r ? 'fracture, cracked cusp, RCT' : ''}"></td>
  <td><input name="c${i}.text" value="${esc(r ? r.text : '')}" maxlength="160" aria-label="${r ? `Check ${i + 1}` : 'New check'}: reminder" placeholder="${!r ? 'Crown: why a crown' : ''}"></td>
  <td><select name="c${i}.group" aria-label="${r ? `Check ${i + 1}` : 'New check'}: kind"><option value="insurance"${!r || r.group !== 'board' ? ' selected' : ''}>Insurance</option><option value="board"${r && r.group === 'board' ? ' selected' : ''}>Board</option></select></td>
</tr>`;
  const cfg = { off: checks.off, kind: checks.kind || {}, custom: checks.custom };
  const kindSel = (r) => `<select name="kind.${esc(r.id)}" aria-label="Kind of check: ${esc(r.text)}"><option value="board"${groupOf(r, cfg) === 'board' ? ' selected' : ''}>Board: holds Confirm</option><option value="insurance"${groupOf(r, cfg) === 'insurance' ? ' selected' : ''}>Insurance: reminder</option></select>`;
  const ruleRow = (r) => setRow(esc(r.text), `For: ${esc(r.when)}`, `<span class="tdc-checkctl">${kindSel(r)}${toggle(`on.${esc(r.id)}`, !off.has(r.id), esc(r.text))}</span>`);
  const group = (g, title, help) => {
    const list = CHECK_RULES.filter((r) => groupOf(r, cfg) === g);
    return `<h4 class="tdc-checkgroup"><span class="tdc-chip" data-status="${g === 'board' ? 'alert' : 'info'}">${title}</span> <span class="tdc-muted">${help} · ${list.length}</span></h4>
  <div class="tdc-setrows">
${list.map(ruleRow).join('\n')}
  </div>`;
  };
  return `<h3 class="tdc-gh"><span>Checks before Confirm</span></h3>
<form class="tdc-card tdc-form" method="post" action="${b}/settings" id="checks">
  <p class="tdc-help">Before Confirm, Smart Notes looks for what insurers and the Oregon Board of Dentistry (OAR 818-012-0070, 818-026) expect. <strong>Board</strong> checks are required: Confirm waits until the note has them. <strong>Insurance</strong> checks only remind. Move a check to the other kind with its menu, or switch it off; Save to see it in its new group.</p>
  ${group('board', 'Board', 'required: holds Confirm')}
  ${group('insurance', 'Insurance', 'reminds')}
  <h4 class="tdc-checkgroup"><span class="tdc-chip">The office's own</span> <span class="tdc-muted">${checks.custom.length} of ${MAX_CHECKS}</span></h4>
  <p class="tdc-help"><strong>Codes</strong>: the procedures it's for, separated by commas (D27* means every code starting D27). <strong>Words that count</strong>: if the note has any one of them, nothing is shown. <strong>Reminder</strong>: what to show when none is there. Fill the empty row to add one; empty a row to remove it.</p>
  <div class="tdc-table-wrap" tabindex="0" role="region" aria-label="The office's own checks"><table class="tdc-table tdc-checks-table"><thead><tr><th scope="col">Codes</th><th scope="col">Words that count</th><th scope="col">Reminder</th><th scope="col">Kind</th></tr></thead><tbody>
${rows.map(row).join('\n')}
  </tbody></table></div>
  <div class="tdc-setsave"><button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="checks">Save checks</button></div>
</form>`;
}

/** Settings: link each Open Dental provider to the Dashboard login(s) of that person. */
function providersCard(b, providers, links, assistantProv = null, fromDashboard = false) {
  const body = providers === null
    ? '<p class="tdc-help">Open Dental\'s provider list can\'t be read right now. Try again once Smart Notes isn\'t paused.</p>'
    : providers.length
      ? `<div class="tdc-setrows">${setRow('Provider for assistants\' notes', 'A note an assistant confirms goes under this provider, who reviews and signs it. On each note it can be changed.', `<select name="assistantProv" aria-label="Provider for assistants' notes"><option value="">Patient's primary provider</option>${providers.map((p) => `<option value="${esc(p.provNum)}"${Number(assistantProv) === p.provNum ? ' selected' : ''}>${esc(p.abbr)} · ${esc(p.name)}</option>`).join('')}</select>`)}</div>
  ${fromDashboard ? '' : `<div class="tdc-setrows">${providers.map((p) => setRow(`<span class="tdc-mono">${esc(p.abbr)}</span> ${esc(p.name)}`, '', `<input name="prov.${esc(p.provNum)}" value="${esc((links[String(p.provNum)] || []).join(', '))}" maxlength="200" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Login name for ${esc(p.abbr || p.name)}" placeholder="Login name(s)">`)).join('\n')}</div>`}
  <div class="tdc-setsave"><button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="providers">${fromDashboard ? 'Save' : 'Save providers'}</button></div>`
      : '<p class="tdc-help">Open Dental lists no providers.</p>';
  return `<h3 class="tdc-gh"><span>Who is which provider</span></h3>
<form class="tdc-card tdc-form" method="post" action="${b}/settings" id="providers">
  <p class="tdc-help">${fromDashboard ? 'Which Open Dental provider each login is, is set in Dashboard → Settings → People (<b>This is a provider</b>). It decides whose unsigned notes each person sees, and who may sign which notes.' : 'Each provider\'s login name from Settings → People. It decides whose unsigned notes each person sees, and who may sign which notes. Leave a provider empty if they don\'t use Smart Notes; separate several logins with commas.'}</p>
  ${body}
</form>`;
}

function speedCard(s) {
  const t = s.medianSeconds == null ? '—' : s.medianSeconds < 90 ? `${Math.round(s.medianSeconds)} s` : `${Math.round(s.medianSeconds / 6) / 10} min`;
  const c = s.medianChangedPct == null ? '—' : `${Math.round(s.medianChangedPct)}%`;
  return `<div class="tdc-card">
  <h3>How fast notes get done</h3>
  <p class="tdc-muted">Last 30 days, everyone. Time runs from tapping Start note to Confirm (notes confirmed more than an hour later are left out). "Words changed" compares Claude's draft with the note that was written. Only these numbers are kept, never the text.</p>
  <div class="tdc-table-wrap" tabindex="0" role="region" aria-label="How fast notes get done"><table class="tdc-table"><tbody>
    <tr><th>Notes written</th><td>${s.written}</td></tr>
    <tr><th>Start note to Confirm (middle value)</th><td>${t}${s.timed && s.timed < s.written ? ` <span class="tdc-muted">(${s.timed} timed)</span>` : ''}</td></tr>
    <tr><th>Words changed in the draft (middle value)</th><td>${c}</td></tr>
    <tr><th>Written exactly as drafted</th><td>${s.asDrafted}</td></tr>
  </tbody></table></div>
</div>`;
}

// The reviewed TDC Auto Notes into Open Dental (opendental-claude#138): Check, then Install.
function autoNotesCard(b, r, isOwner) {
  let body = '';
  if (r && !r.ok) body = callout('alert', 'Not done', `<p>${esc(r.text)}</p>`);
  else if (r && r.mode === 'install') {
    const upd = r.updated.prompts + r.updated.autonotes;
    body = callout('ok', 'Done in Open Dental', `<p>Added ${r.add.autonotes} Auto Notes and ${r.add.prompts} prompts${upd ? `; brought ${r.updated.autonotes} Auto Notes and ${r.updated.prompts} prompts up to date` : ''}. Read back and checked. Open Dental: Setup → Auto Notes to see them.</p>`);
  } else if (r) {
    const toAdd = r.add.prompts + r.add.autonotes + r.add.folders;
    const toUpdate = r.canUpdate ? r.differs.length : 0;
    const nothing = !toAdd && !toUpdate;
    body = callout(nothing ? 'ok' : 'info', nothing ? (r.differs.length ? 'Nothing to add' : 'Already in Open Dental, the same') : 'Check done: nothing written yet', `<ul>
<li>To add: ${r.add.autonotes} Auto Notes and ${r.add.prompts} prompts${r.add.folders ? `, ${r.add.folders} folder` : ''}.</li>
${r.differs.length ? (r.canUpdate ? `<li>To bring up to date (an older text in Open Dental): ${esc(r.differs.join(', '))}.</li>` : `<li>Different in Open Dental (left as they are until the gateway is updated): ${esc(r.differs.join(', '))}.</li>`) : ''}
<li>Already there, the same: ${r.same.autonotes} Auto Notes, ${r.same.prompts} prompts.</li>
</ul>${nothing ? '' : isOwner ? `<form method="post" action="${b}/settings"><input type="hidden" name="checked" value="${esc(r.version)}"><button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="autonotes-install">${toUpdate ? (toAdd ? 'Add and update in Open Dental' : 'Update in Open Dental') : 'Add them to Open Dental'}</button></form>` : '<p class="tdc-muted">The owner taps Add.</p>'}`);
  }
  return `<h3 class="tdc-gh"><span>Auto Notes in Open Dental</span></h3>
<section class="tdc-card"><div class="tdc-setrows"><form method="post" action="${b}/settings" class="tdc-an-check">${setRow('The office\'s "TDC …" Auto Notes', 'Puts them into Open Dental\'s "Smart Notes" folder. Check only reads and shows what would change. Add adds what\'s missing and brings "TDC …" Auto Notes and prompts with an older text up to date. It never deletes, and never touches Auto Notes that don\'t start with "TDC".', '<button class="tdc-btn" type="submit" name="action" value="autonotes-check" data-icon="search">Check</button>')}</form></div>
${body}</section>`;
}

function settingsPage(who, opts, { speed = null, sourceStats = null, noteStats = {}, settings, saved, providers = null, providerLogins = {}, assistantProv = null, fromDashboard = false, checks = { off: [], custom: [] }, autoNotes = null, isOwner = false }) {
  const b = esc(who.base);
  // Only Smart Notes' own settings (Ryan, 2026-12-15): tooth numbers, the Claude model and dictation are
  // in Dashboard → Settings (CONTRACT §8).
  return layout(who, { title: 'Settings › Smart Notes', current: '/settings', ...opts }, `<header class="tdc-pagehead"><h2><a class="tdc-back" href="/settings">‹ Settings</a><span data-icon="settings"></span><span class="tdc-settings-title">Settings</span><span class="tdc-settings-here">Smart Notes</span></h2><p class="tdc-help">Where notes start from, the checks before Confirm and who is which provider. Tooth numbers are in Settings → Office, the Claude model in Settings → Connections, and the office mic and office words in Settings → Dictation, shared with Treatment Planner.</p></header>
${saved ? callout('ok', 'Saved') : ''}
<form class="tdc-form" method="post" action="${b}/settings">
<h3 class="tdc-gh"><span>Notes</span></h3>
<section class="tdc-card"><div class="tdc-setrows">
${setRow('Notes start from', 'The usual starting point for a dictated note. Claude fills in the Auto Note\'s prompts or the procedure default notes from what was said, and leaves ___ (blanks) for anything not said. It can be changed for each note.', `<select name="noteStart" aria-label="Notes start from">${NOTE_STARTS.map((k) => `<option value="${k}"${k === (settings.noteStart || 'autonote') ? ' selected' : ''}>${esc(NOTE_START_NAMES[k])}</option>`).join('')}</select>`)}
</div>${saveRow}</section>
</form>
${checksCard(b, checks)}
${providersCard(b, providers, providerLogins, assistantProv, fromDashboard)}
${autoNotesCard(b, autoNotes, isOwner)}
<h3 class="tdc-gh"><span>Which notes work better</span></h3>
<section class="tdc-card">
  <p class="tdc-help">Last 90 days, everyone. "Used as drafted" means Confirmed without changing Claude's text. No note text is kept.</p>
  <div class="tdc-table-wrap" tabindex="0" role="region" aria-label="Which notes work better"><table class="tdc-table"><thead><tr><th>Started from</th><th>Written</th><th>Used as drafted</th><th>Discarded</th></tr></thead><tbody>
    ${['auto_note', 'default_notes', 'blocks', 'dictation'].map((k) => { const r = noteStats[k] || { written: 0, asDrafted: 0, discarded: 0 }; return `<tr><th>${esc(SOURCE_NAMES[k])}</th><td>${r.written}</td><td>${r.asDrafted}</td><td>${r.discarded}</td></tr>`; }).join('')}
  </tbody></table></div>
</section>
${sourceStats ? `<h3 class="tdc-gh"><span>Office mic or typing</span></h3>
<section class="tdc-card">
  <p class="tdc-help">Last 30 days, everyone. "Changed before Draft" means the mic's text was edited in the box first. No audio or text is kept.</p>
  <div class="tdc-table-wrap" tabindex="0" role="region" aria-label="Office mic or typing"><table class="tdc-table"><thead><tr><th>Dictated with</th><th>Drafts</th><th>Written</th><th>Changed before Draft</th><th>Speech to text (avg)</th></tr></thead><tbody>
    <tr><th>Office mic</th><td>${sourceStats.mic.count}</td><td>${sourceStats.mic.written}</td><td>${sourceStats.mic.edited}</td><td>${sourceStats.mic.count ? `${Math.round((sourceStats.mic.micSeconds / sourceStats.mic.count) * 10) / 10} s` : '—'}</td></tr>
    <tr><th>Typing or Wispr Flow</th><td>${sourceStats.typed.count}</td><td>${sourceStats.typed.written}</td><td>—</td><td>—</td></tr>
  </tbody></table></div>
</section>` : ''}
${speed ? speedCard(speed) : ''}
`);
}

function messagePage(who, opts, { title, status = 'alert', text }) {
  return layout(who, { title, ...opts }, `${pagehead({ icon: status === 'ok' ? 'check' : 'alert', title, status })}
${callout(status, title, `${esc(text)}`)}
<div class="tdc-btn-row"><a class="tdc-btn" href="${esc(who.base)}/">Today's patients</a></div>`);
}

module.exports = {
  flexBtn,
  statusOf, picksCard, layout, homePage, draftPage, donePage, historyPage, unsignedPage, signPage, signedPage, editPage, settingsPage, pausedPage, messagePage, patientName, esc, rowDate, ymdDate, setTimeZone, getTimeZone, setNumbering };
