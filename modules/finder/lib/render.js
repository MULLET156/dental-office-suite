'use strict';
// HTML for the Treatment Finder pages, built from the shared classes in /shared/tdc.css
// (DESIGN.md §8) and the design tokens. Layout-only inline styles where the shared file has
// no class (the filter grid). No inline scripts (CONTRACT §6): the page script is
// /static/finder.js. No phone numbers in any page: they're fetched when a row is tapped.

const { shortDate } = require('./dates');
const F = require('./finder');
const { STATUS_LABEL, AGAIN_CHOICES } = require('./lists');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(n) {
  if (n === null || n === undefined || n === '') return '';
  const v = Math.abs(Number(n));
  const cents = Math.round(v * 100) % 100 !== 0;
  return (Number(n) < 0 ? '−' : '') + '$' + v.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}
const plural = (n, one, many = one + 's') => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
const chip = (text, status) => `<span class="tdc-chip"${status ? ` data-status="${status}"` : ''}>${esc(text)}</span>`;
const mono = (t) => `<span class="tdc-mono">${esc(t)}</span>`;
// DESIGN.md "Names of people" (issue #251): "J. Smith" on screen; the full name only where
// one patient is open (the call-note confirm page). CSV keeps separate columns.
const initial = (n) => String(n.Preferred || n.FName || '').trim().charAt(0).toUpperCase();
const shortName = (n) => [initial(n) && `${initial(n)}.`, String(n.LName || '').trim()].filter(Boolean).join(' ') || 'Unknown patient';
const fullName = (n) => [n.Preferred || n.FName, n.LName].map((x) => String(x || '').trim()).filter(Boolean).join(' ') || 'Unknown patient';

/**
 * Benefits left, the one design for every module (DESIGN.md §5, TDC-Office-Plan #250): amount
 * left in the status colour, "of $max", a bar of what's left. Green at or above the low line,
 * amber below; never red. Compact (no carrier) in table cells and call lists.
 */
function benefits(r, low, { compact = true } = {}) {
  if (!r.insured) return '<span class="tdc-muted">No ins</span>';
  if (r.benefits === null || r.benefitsMax === null || r.benefitsMax === undefined) return chip('No ins max on file', 'alert');
  const pct = Math.max(0, Math.min(100, (r.benefits / r.benefitsMax) * 100));
  return `<div class="tdc-benefits${compact ? ' tdc-benefits-compact' : ''}" data-status="${r.benefits >= low ? 'ok' : 'warn'}">
<div class="tdc-benefits-text"><span class="tdc-benefits-left">${esc(money(r.benefits))}</span> of ${esc(money(r.benefitsMax))}${compact ? '' : ' left'}${!compact && r.carrier ? ` <span class="tdc-benefits-carrier">· ${esc(r.carrier)}</span>` : ''}</div>
<div class="tdc-benefits-bar" style="--tdc-pct:${pct.toFixed(1)}%"></div>
</div>`;
}

// Quick phrases for a call note (tap to add to the box).
const QUICK_PHRASES = ['Left voicemail', 'No answer', 'Wants a call back', 'Will call to schedule', 'Scheduled', 'Not interested for now', 'Wrong number'];

const STATUS_STRIPE = { '': 'new', called: 'info', scheduled: 'ok', declined: 'warn' };
/** "Call again Jan 23" / "Call again today" for a Called or Declined patient, '' when not set. */
const againText = (day, today) => (day ? `Call again ${day <= today ? 'today' : shortDate(day, today)}` : '');
const AGAIN_LABEL = { 7: 'In 1 week', 30: 'In 1 month', 90: 'In 3 months', 180: 'In 6 months' };

// ---------- Page frame ----------

function actions(base, current, { exportHref = '' } = {}) {
  const btn = (kind, icon, label, href, key) => `<a class="tdc-hbtn" data-kind="${kind}" data-icon="${icon}" href="${base}${href}"${current === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="tdc-actions" aria-label="Page actions">
${btn('list', 'search', 'Find patients', '/', 'find')}
${btn('list', 'filter', 'Saved searches', '/searches', 'searches')}
${btn('list', 'list', 'Call lists', '/lists', 'lists')}
${exportHref ? `<a class="tdc-hbtn" data-kind="tool" data-icon="down" href="${base}${exportHref}" download>Export CSV</a>` : ''}
</nav>`;
}

function page({ base, title, current, body, exportHref, narrow = false }) {
  const b = esc(base);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="same-origin">
<title>${esc(title)} · Treatment Finder</title>
<link rel="stylesheet" href="/shared/tdc.css">
<link rel="stylesheet" href="${b}/static/finder.css">
<script src="/shared/shell.js" defer></script>
<script src="${b}/static/finder.js" defer></script>
</head>
<body data-module="finder" data-base="${b}">
<main class="tdc-main${narrow ? ' tdc-narrow' : ''}">
${actions(b, current, { exportHref })}
${body}
</main>
</body></html>`;
}

const callout = (status, icon, heading, text) => `<div class="tdc-callout" data-status="${status}" role="${status === 'alert' ? 'alert' : 'status'}"><span data-icon="${icon}"></span><div><strong>${esc(heading)}</strong> ${esc(text)}</div></div>`;

function problemPage({ base, title, current, heading, text, status = 'alert', icon = 'alert', more = 'The page will work again as soon as the Open Dental gateway answers. Try again in a minute.' }) {
  return page({ base, title, current, body: `${callout(status, icon, heading, text)}\n<div class="tdc-empty"><p>Nothing to show right now</p>${esc(more)}</div>` });
}

function banner(icon, title, count, help) {
  return `<header class="tdc-pagehead">
  <h2><span data-icon="${icon}"></span>${esc(title)}</h2>
  <span class="tdc-count">${esc(count)}</span>
  ${help ? `<p class="tdc-help">${esc(help)}</p>` : ''}
</header>`;
}

/**
 * Status tile (DESIGN.md §5, issue #180): the tablist pattern. Each tile is a link that opens
 * that view, with role="tab" and aria-selected, inside a role="tablist" row.
 */
function statLink({ href, status, icon, label, short, count, current, key = '' }) {
  const n = typeof count === 'number' ? count.toLocaleString('en-US') : count;
  return `<a class="tdc-stat" role="tab" href="${href}" data-status="${status}" aria-selected="${current ? 'true' : 'false'}"${key ? ` data-count="${esc(key)}"` : ''}><span class="tdc-stat-count">${esc(n)}</span> <span data-icon="${icon}"></span> <span class="tdc-stat-label"${short ? ` data-short="${esc(short)}"` : ''}>${esc(label)}</span></a>`;
}

// ---------- Find patients ----------

const PRESET_SHORT = { planned: 'Planned', nofuture: 'No appt', recall: 'Recall', benefits: 'Benefits' };

function filterForm(b, f, { providers, carriers, finderPatients }) {
  const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;
  const check = (name, label, checked) => `<label class="fi-check"><input type="checkbox" name="${name}" value="1"${checked ? ' checked' : ''}> <span>${esc(label)}</span></label>`;
  const num = (name, label, v, attrs = '') => `<label>${esc(label)}<input type="number" name="${name}" inputmode="decimal" min="0" step="any" value="${v === null || v === undefined ? '' : esc(v)}"${attrs}></label>`;
  const date = (name, label, v) => `<label>${esc(label)}<input type="date" name="${name}" value="${esc(v || '')}"></label>`;
  const waiting = finderPatients === false;
  const waitNote = waiting ? '<span class="tdc-hint">Waiting for a new Open Dental report (finder_patients).</span>' : '';
  const on = [f.planned, f.noFuture, f.seenAfter || f.seenBefore, f.carrier || f.minBenefits !== null, f.recall, f.hygLapsed, f.implantRestore, f.xray, f.prov, f.ageMin !== null || f.ageMax !== null].filter(Boolean).length;
  return `<details class="fi-filters" id="fi-filters"${F.anyFilter(f) ? ' data-has="1"' : ''} open>
<summary class="tdc-btn"><span data-icon="filter"></span> Filters${on ? ` <span class="tdc-mono">· ${on} on</span>` : ''}</summary>
<form class="tdc-card tdc-form fi-form" method="get" action="${b}/" role="search" aria-label="Filters">
<div class="fi-grid">
<fieldset>
  <legend>Planned treatment</legend>
  ${check('planned', 'Has planned treatment that isn’t scheduled', f.planned)}
  <label>Category<select name="cat">${opt('', 'Any category', !f.cat)}${F.CATEGORIES.map((c) => opt(c.id, c.label, f.cat === c.id)).join('')}</select></label>
  <label>Procedure codes<input type="text" name="codes" value="${esc(f.codes.join(', '))}" placeholder="e.g. D2740, D2950" autocomplete="off" spellcheck="false"><span class="tdc-hint">Hygiene codes are never counted.</span></label>
  ${num('min', 'Planned at least ($)', f.minPlanned)}
  <div class="fi-pair">${num('count_min', 'How many, from', f.countMin, ' max="99" step="1"')}${num('count_max', 'to', f.countMax, ' max="99" step="1"')}</div>
  <label>Also planned<select name="with">${opt('', 'Nothing else needed', !f.withCat)}${F.CATEGORIES.map((c) => opt(c.id, c.label, f.withCat === c.id)).join('')}</select></label>
  <label>Planned within<select name="within">${opt('', 'Any time', f.within === null)}${[3, 6, 12, 24].map((m) => opt(String(m), `The last ${m} months`, f.within === m)).join('')}</select><span class="tdc-hint">Older plans are often out of date.</span></label>
</fieldset>
<fieldset>
  <legend>Appointments</legend>
  ${check('nofuture', 'No future appointment', f.noFuture)}
  ${check('never', 'Include patients never seen', f.neverSeen)}
  <div class="fi-pair">${date('seen_after', 'Last visit after', f.seenAfter)}${date('seen_before', 'Last visit before', f.seenBefore)}</div>
  ${check('recall', 'Recall overdue (not scheduled)', f.recall)}
  ${check('hyg_lapsed', 'Back on hygiene: steady before, not scheduled now', f.hygLapsed)}
  ${check('implant_restore', 'Implants to restore: placed 3+ months ago, crown not done', f.implantRestore)}
</fieldset>
<fieldset>
  <legend>Insurance and x-rays</legend>
  <label>Insurance carrier<select name="carrier">${opt('', 'Any carrier', !f.carrier)}${carriers.map((c) => opt(c.carrierNum, c.name, f.carrier === c.carrierNum)).join('')}</select></label>
  ${num('benefits_min', 'Benefits left at least ($)', f.minBenefits)}
  <label>X-rays due<select name="xray">${opt('', 'Don’t check', !f.xray)}${Object.entries(F.XRAY).map(([k, x]) => opt(k, x.label, f.xray === k)).join('')}</select><span class="tdc-hint">Due by the office’s interval and covered by the plan today.</span></label>
</fieldset>
<fieldset>
  <legend>Patient</legend>
  <label>Provider<select name="prov">${opt('', 'Any provider', !f.prov)}${providers.map((p) => opt(p.provNum, `${p.abbr}${p.name ? ' · ' + p.name : ''}`, f.prov === p.provNum)).join('')}</select><span class="tdc-hint">With planned treatment: who planned it. Otherwise: primary provider.</span></label>
  <div class="fi-pair">${num('age_min', 'Age from', f.ageMin, ` max="120" step="1"${waiting ? ' disabled' : ''}`)}${num('age_max', 'Age to', f.ageMax, ` max="120" step="1"${waiting ? ' disabled' : ''}`)}</div>
  ${waitNote}
</fieldset>
</div>
${f.sort ? `<input type="hidden" name="sort" value="${esc(f.sort)}">` : ''}${f.dir ? `<input type="hidden" name="dir" value="${esc(f.dir)}">` : ''}
<div class="tdc-btn-row">
  <button class="tdc-btn tdc-btn-primary" type="submit"><span data-icon="search"></span> Find patients</button>
  <a class="tdc-btn" href="${b}/">Clear</a>
</div>
</form>
</details>`;
}

function nextText(v, today) {
  if (v === 'none') return 'None';
  if (v === 'booked') return 'Scheduled';
  if (!v) return '—';
  return shortDate(v, today);
}

function sortHead(b, f, key, label, { num = false } = {}) {
  const cur = F.sortKey(f);
  const active = cur.sort === key;
  const dir = active ? (cur.dir === 'asc' ? 'desc' : 'asc') : F.SORTS[key].dir;
  const href = `${b}/?${F.toQuery({ ...f, sort: key, dir })}`;
  const arrow = active ? (cur.dir === 'asc' ? ' ▲' : ' ▼') : '';
  return `<th scope="col"${active ? ` aria-sort="${cur.dir === 'asc' ? 'ascending' : 'descending'}"` : ''}${num ? ' style="text-align:right"' : ''}><a href="${esc(href)}" style="color:inherit;text-decoration:none">${esc(label)}${arrow}</a></th>`;
}

/** Chips under a patient's name: what was planned, x-rays due, recall. */
const monthYear = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
function rowChips(r, today, teeth = 'universal') {
  const imp = r.implants || [];
  return [
    ...imp.slice(0, 3).map((m) => chip(`Implant ${F.toothLabel(m.tooth, '', teeth) || ''} placed ${monthYear(m.placed)}${m.planned ? '' : ' · crown not planned'}`.replace(/\s+/g, ' '), m.planned ? 'info' : 'warn')),
    imp.length > 3 ? chip(`+${imp.length - 3} implants`) : '',
    ...r.plannedCodes.slice(0, 4).map((c) => chip(c, 'info')),
    r.plannedCodes.length > 4 ? chip(`+${r.plannedCodes.length - 4}`) : '',
    ...r.xrayDue.map((c) => chip(`${c} due`, 'warn')),
    r.recallDue ? chip(`${r.recallType || 'Recall'} due ${shortDate(r.recallDue, today)}`, 'warn') : '',
    r.age !== null ? chip(`age ${r.age}`) : '',
  ].filter(Boolean).join('');
}

/** The name opens the patient's planned treatment under the row; tapping it again closes it. */
const nameButton = (r, tag = 'strong') => `<button class="fi-name" type="button" data-tx="${esc(r.patNum)}" aria-expanded="false" aria-controls="fi-tx-${esc(r.patNum)}" title="Show planned treatment"><${tag}>${esc(shortName(r.name))}</${tag}></button>`;
const txPanel = (patNum) => `<div class="fi-tx" id="fi-tx-${esc(patNum)}" hidden></div>`;
const phoneButton = (r) => `<button class="tdc-btn fi-phone" type="button" data-phone="${esc(r.patNum)}" aria-label="Show phone for ${esc(shortName(r.name))}">Phone</button>`;

/** Open in Flex (DESIGN §5, #335): the standard markup exactly, only when the Flex address is set; the PatNum is the only patient detail. */
const flexButton = (flex, patNum) => (flex && /^\d+$/.test(String(patNum)) ? `<a class="tdc-btn tdc-flex" href="${esc(flex)}/#/pats/details/${esc(patNum)}" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex (opens in a new tab)" title="Open in Flex"><img src="/shared/flex-mark.png" alt="" width="22" height="22"></a>` : '');

function resultsTable(b, f, rows, today, low, flex = '', teeth = 'universal') {
  return `<div class="tdc-table-wrap tdc-card" style="padding:0">
<table class="tdc-table fi-table">
<thead><tr>
${sortHead(b, f, 'name', 'Patient')}
${sortHead(b, f, 'planned', 'Planned', { num: true })}
${sortHead(b, f, 'benefits', 'Benefits left', { num: true })}
${sortHead(b, f, 'last', 'Last visit')}
${sortHead(b, f, 'next', 'Next appt')}
<th scope="col"><span class="tdc-visually-hidden">Phone</span></th>
</tr></thead>
<tbody>
${rows.map((r) => `<tr data-row="${esc(r.patNum)}" data-tdc-patient="${esc(r.patNum)}">
<td>${nameButton(r)} <span class="tdc-mono tdc-muted" style="font-size:13px">#${esc(r.patNum)}</span><div class="tdc-row-chips">${rowChips(r, today, teeth)}</div></td>
<td class="tdc-mono" style="text-align:right;font-weight:700">${r.planned ? esc(money(r.planned)) : '<span class="tdc-muted">—</span>'}</td>
<td class="tdc-benefits-cell" style="text-align:right">${benefits(r, low)}</td>
<td class="tdc-mono">${r.lastVisit ? esc(shortDate(r.lastVisit, today)) : '<span class="tdc-muted">—</span>'}</td>
<td>${r.nextVisit && r.nextVisit !== 'none' && r.nextVisit !== 'booked' ? mono(shortDate(r.nextVisit, today)) : r.nextVisit === 'none' ? chip('None', 'warn') : esc(nextText(r.nextVisit, today))}</td>
<td class="fi-phone-cell" data-tdc-pm-here>${phoneButton(r)}${flexButton(flex, r.patNum)}</td>
</tr>
<tr class="fi-tx-row" id="fi-tx-${esc(r.patNum)}" hidden><td colspan="6"><div class="fi-tx"></div></td></tr>`).join('\n')}
</tbody>
</table>
</div>`;
}

function findPage({ base, f, result, counts, providers, carriers, today, canExport, flash, saved = null, searches = [], low = 500, flex = '', teeth = 'universal' }) {
  const b = esc(base);
  const preset = F.presetOf(f);
  const presetInfo = F.PRESETS.find((p) => p.id === preset);
  const tiles = `<div class="tdc-stats" role="tablist" aria-label="Quick picks" data-counts="${b}/counts">
${F.PRESETS.map((p) => statLink({ href: `${b}/?${p.query}`, status: 'info', icon: p.icon, label: p.label, short: PRESET_SHORT[p.id], count: counts[p.id] === null || counts[p.id] === undefined ? '…' : counts[p.id], current: preset === p.id, key: p.id })).join('\n')}
</div>`;
  const help = 'Pick filters, then Find. Every filter that’s on must match. Tap a patient’s Phone button to see their number. Save search keeps the filters to run again any day; Save as call list keeps today’s patients to mark who you called. Benefits left: estimate from Open Dental’s claims and the plan’s annual maximum, not a live check with the insurer.';
  const savedRow = searches.length ? `<nav class="fi-saved" aria-label="Saved searches"><span class="tdc-muted">Saved:</span>${searches.slice(0, 12).map((x) => `<a class="tdc-btn" href="${b}/?${esc(x.query)}"${saved && saved.id === x.id ? ' aria-current="page"' : ''}>${esc(x.name)}</a>`).join('')}${searches.length > 12 ? `<a class="tdc-btn" href="${b}/searches">All ${searches.length}</a>` : ''}</nav>` : '';
  const qSorted = F.toQuery(f);
  const COMMON = F.commonFor(today);
  const commonNow = !saved ? COMMON.find((c) => F.toQuery(F.parseFilters(new URLSearchParams(c.query))) === qSorted) : null;
  // Phones show the first 4 (and the one open now) plus "All", so the results stay near the top.
  const commonRow = `<nav class="fi-saved fi-common" aria-label="Common searches"><span class="tdc-muted">Common:</span>${COMMON.map((c, i) => `<a class="tdc-btn${i >= 4 && !(commonNow && commonNow.id === c.id) ? ' fi-wide-only' : ''}" href="${b}/?${esc(c.query)}" title="${esc(c.hint)}"${commonNow && commonNow.id === c.id ? ' aria-current="page"' : ''}>${esc(c.label)}</a>`).join('')}<a class="tdc-btn fi-phone-only" href="${b}/searches">All ${COMMON.length}</a></nav>`;
  const title = saved ? saved.name : commonNow ? commonNow.label : presetInfo ? presetInfo.label : 'Find patients';
  const q = F.toQuery(f);
  const exportHref = canExport && result && result.total ? `/export.csv?${q}` : '';
  let resultsHtml = '';
  let count = '';
  if (!result) {
    resultsHtml = '<div class="tdc-empty"><p>Pick a filter to start</p>Or tap one of the quick picks above.</div>';
  } else if (result.needFilter) {
    resultsHtml = '<div class="tdc-empty"><p>Pick at least one more filter</p>Planned treatment, no future appointment, insurance or recall overdue.</div>';
  } else if (!result.total) {
    count = '0 patients';
    resultsHtml = `<div class="tdc-empty"><p>No patients match</p>Try fewer filters. <a href="${b}/">Clear</a></div>`;
  } else {
    count = `${plural(result.total, 'patient')}${result.plannedTotal ? ' · ' + money(result.plannedTotal) : ''}`;
    const shown = result.rows;
    const defaultName = presetInfo ? presetInfo.label : F.describe(f, { providers, carriers }).join(' · ').slice(0, 80) || 'Patients';
    const first = result.page * result.pageSize + 1;
    const last = first + shown.length - 1;
    const pageLink = (n, label, rel) => `<a class="tdc-btn" rel="${rel}" href="${b}/?${esc(F.toQuery(f, { extra: { page: String(n + 1) } }))}">${label}</a>`;
    const pager = result.pages > 1 ? `<nav class="fi-pager" aria-label="Pages"><span class="tdc-muted">${first.toLocaleString('en-US')}–${last.toLocaleString('en-US')} of ${result.total.toLocaleString('en-US')}</span>${result.page > 0 ? pageLink(result.page - 1, '‹ Previous', 'prev') : ''}${result.page < result.pages - 1 ? pageLink(result.page + 1, 'Next ›', 'next') : ''}</nav>` : '';
    resultsHtml = `${result.total > F.CAP_SHOWN ? callout('info', 'alert', `${result.total.toLocaleString('en-US')} patients match.`, `A call list and the CSV take the first ${F.CAP_SHOWN} in this order. Add a filter to narrow it.`) : ''}
<form class="fi-save" method="post" action="${b}/lists">
  <input type="hidden" name="q" value="${esc(q)}">
  <label class="tdc-visually-hidden" for="fi-listname">Name</label>
  <input type="text" id="fi-listname" name="name" maxlength="80" value="${esc(saved ? saved.name : defaultName)}">
  <button class="tdc-btn" type="submit" formaction="${b}/searches" title="Keep these filters to run again any day"><span data-icon="filter"></span> ${saved ? 'Rename search' : 'Save search'}</button>
  <button class="tdc-btn tdc-btn-primary" type="submit" title="Keep today’s patients to mark who you called"><span data-icon="plus"></span> Save as call list</button>
  ${exportHref ? `<a class="tdc-btn" href="${b}${esc(exportHref)}" download><span data-icon="down"></span> Export CSV</a>` : ''}
</form>
${resultsTable(b, f, shown, today, low, flex, teeth)}
${pager}`;
  }
  return page({
    base, title, current: 'find', exportHref,
    body: `${tiles}
${commonRow}
${savedRow}
${banner(saved ? 'filter' : presetInfo ? presetInfo.icon : 'search', title, count, help)}
${flash ? callout(flash.status, flash.status === 'ok' ? 'check' : 'alert', flash.heading, flash.text || '') : ''}
${result && result.partial ? callout('warn', 'alert', 'The list may be cut short.', 'Open Dental returned the most rows it allows for one of the filters. Add a filter to narrow it.') : ''}
${result ? result.notes.map((n) => callout('info', 'alert', 'Note:', n)).join('\n') : ''}
${filterForm(b, f, { providers, carriers, finderPatients: result ? result.finderPatients : null })}
<section aria-label="Results" id="fi-results">
${resultsHtml}
</section>`,
  });
}

// ---------- Saved lists ----------

function meter(done, total) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><div style="position:relative;height:6px;width:160px;max-width:100%;border-radius:99px;background:var(--tdc-sunk)" aria-hidden="true"><div style="position:absolute;inset:0 auto 0 0;width:${pct}%;border-radius:99px;background:var(--tdc-ok)"></div></div><span class="tdc-mono tdc-muted" style="font-size:12px">${done}/${total} done</span></div>`;
}

function listsPage({ base, lists, today, flash }) {
  const b = esc(base);
  const rows = lists.map((l) => {
    const done = l.counts.called + l.counts.scheduled + l.counts.declined;
    return `<a class="tdc-row" data-status="${done === l.size ? 'ok' : done ? 'info' : 'new'}" href="${b}/lists/${esc(l.id)}" style="color:inherit;text-decoration:none">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${esc(l.name)}</p>
    <div class="tdc-row-chips">${chip(`${l.counts[''] } to call`)}${l.counts.called ? chip(`${l.counts.called} called`, 'info') : ''}${l.counts.scheduled ? chip(`${l.counts.scheduled} scheduled`, 'ok') : ''}${l.counts.declined ? chip(`${l.counts.declined} declined`, 'warn') : ''}</div>
    ${meter(done, l.size)}
  </div>
  <div class="tdc-row-side tdc-muted" style="font-size:13px;text-align:right">${l.createdBy ? esc(l.createdBy) + '<br>' : ''}<span class="tdc-mono">${esc(shortDate(String(l.createdAt).slice(0, 10), today))}</span></div>
</a>`;
  }).join('\n');
  return page({
    base, title: 'Call lists', current: 'lists',
    body: `${banner('list', 'Call lists', plural(lists.length, 'list'), 'Patients saved from Find patients on the day, to mark who was called, scheduled or declined. Names and amounts are read fresh from Open Dental when you open a list. To see who matches today instead, use Saved searches.')}
${flash ? callout(flash.status, flash.status === 'ok' ? 'check' : 'alert', flash.heading, flash.text || '') : ''}
${lists.length ? `<section class="tdc-list" aria-label="Call lists">\n${rows}\n</section>` : `<div class="tdc-empty"><p>No call lists yet</p>Find patients, then tap Save as call list. <a href="${b}/">Find patients</a></div>`}`,
  });
}

function listPage({ base, list, rows, show, today, canExport, canDelete, partial, low = 500, flash, booked = null, flex = '' }) {
  const b = esc(base);
  const id = esc(list.id);
  const byNum = new Map(rows.map((r) => [r.patNum, r]));
  const items = list.patients.map((p) => ({ ...p, r: byNum.get(p.patNum) || { patNum: p.patNum, name: {}, planned: 0, plannedCodes: [], benefits: null, benefitsMax: null, insured: false, lastVisit: null, nextVisit: null, xrayDue: [], recallDue: null, age: null } }));
  // Due to call again (Called or Declined, date come): back in To call, at the top.
  const view = show === 'all' ? items : items.filter((p) => (show === 'tocall' ? p.status === '' || p.due : p.status === show && !p.due));
  const filtered = (show === 'all' || show === 'tocall') ? [...view.filter((p) => p.due), ...view.filter((p) => !p.due)] : view;
  const tabs = [['all', 'accent', 'list', 'All', items.length], ['tocall', 'new', 'user', 'To call', list.counts['']], ['called', 'info', 'check', 'Called', list.counts.called], ['scheduled', 'ok', 'calendar', 'Scheduled', list.counts.scheduled], ['declined', 'warn', 'x', 'Declined', list.counts.declined]];
  const statusForm = (p) => `<form class="fi-status" method="post" action="${b}/lists/${id}/status" data-patnum="${esc(p.patNum)}">
<input type="hidden" name="patient" value="${esc(p.patNum)}"><input type="hidden" name="show" value="${esc(show)}">
<div class="tdc-seg" role="group" aria-label="Call status">${['', 'called', 'scheduled', 'declined'].map((s) => `<button type="submit" name="status" value="${s}" aria-pressed="${p.status === s ? 'true' : 'false'}">${esc(STATUS_LABEL[s])}</button>`).join('')}</div>
</form>`;
  const againForm = (p) => `<form class="fi-again" method="post" action="${b}/lists/${id}/again" data-patnum="${esc(p.patNum)}"${p.status === 'called' || p.status === 'declined' ? '' : ' hidden'}>
<input type="hidden" name="patient" value="${esc(p.patNum)}"><input type="hidden" name="show" value="${esc(show)}">
<label class="tdc-visually-hidden" for="fi-again-${esc(p.patNum)}">Call again</label>
<select id="fi-again-${esc(p.patNum)}" name="days"><option value="" selected>Call again…</option>${AGAIN_CHOICES.map((d) => `<option value="${d}">${AGAIN_LABEL[d]}</option>`).join('')}<option value="0">Don’t call again</option></select>
<button class="tdc-btn fi-again-set" type="submit">Set</button>
<span class="fi-again-date tdc-muted">${esc(p.due ? 'Call again today' : againText(p.again, today))}</span>
</form>`;
  const noteBox = (p) => `<details class="fi-note" data-patnum="${esc(p.patNum)}">
<summary class="tdc-btn">Call notes${p.notes && p.notes.length ? ` <span class="tdc-mono">· ${p.notes.length}</span>` : ''}</summary>
<div class="fi-note-body">
  <div class="fi-note-recent" aria-live="polite"></div>
  <form class="fi-note-form" method="post" action="${b}/lists/${id}/note">
    <input type="hidden" name="patient" value="${esc(p.patNum)}"><input type="hidden" name="show" value="${esc(show)}">
    <label for="fi-note-${esc(p.patNum)}">New call note</label>
    <textarea id="fi-note-${esc(p.patNum)}" name="note" rows="2" maxlength="1000" required></textarea>
    <div class="fi-quick" aria-label="Quick phrases">${QUICK_PHRASES.map((q) => `<button type="button" class="tdc-btn" data-phrase="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div class="fi-note-actions"><button class="tdc-btn tdc-btn-primary" type="submit">Add to Open Dental</button><span class="tdc-hint">Goes in the patient’s communication log (commlog) as a phone call, after you confirm.</span></div>
  </form>
</div>
</details>`;
  const rowHtml = (p) => `<div class="tdc-row" data-status="${p.due ? 'new' : STATUS_STRIPE[p.status || '']}" data-row="${esc(p.patNum)}" data-tdc-patient="${esc(p.patNum)}">
  <div class="tdc-row-main">
    <p class="tdc-row-title">${nameButton(p.r, 'span')} <span class="tdc-mono tdc-muted" style="font-size:13px;font-weight:400">#${esc(p.patNum)}</span></p>
    <div class="tdc-row-chips">${p.r.planned ? chip(`${money(p.r.planned)} planned`, 'info') : ''}${p.r.lastVisit ? chip(`Last ${shortDate(p.r.lastVisit, today)}`) : ''}${p.r.nextVisit === 'none' ? chip('No future appt', 'warn') : p.r.nextVisit && p.r.nextVisit !== 'booked' ? chip(`Next ${shortDate(p.r.nextVisit, today)}`, 'ok') : p.r.nextVisit === 'booked' ? chip('Appt scheduled', 'ok') : ''}${p.due ? chip(`Call again · was ${STATUS_LABEL[p.status]}`, 'new') : ''}${p.status && p.by ? chip(`${STATUS_LABEL[p.status]} by ${p.by}`) : ''}</div>
    ${txPanel(p.patNum)}
    ${p.r.insured ? `<div class="fi-row-benefits">${benefits(p.r, low)}</div>` : ''}
    ${noteBox(p)}
  </div>
  <div class="tdc-row-side fi-row-side" data-tdc-pm-here>${phoneButton(p.r)}${flexButton(flex, p.patNum)}${statusForm(p)}${againForm(p)}</div>
</div>`;
  const done = list.counts.called + list.counts.scheduled + list.counts.declined;
  return page({
    base, title: list.name, current: '', // a drill-down page: no current header button, so the shell adds ‹ Back (DESIGN 'Back inside a module')
    exportHref: canExport ? `/lists/${list.id}/export.csv` : '',
    body: `<div class="tdc-stats" role="tablist" aria-label="Show">
${tabs.map(([k, s, icon, label, n]) => statLink({ href: `${b}/lists/${id}${k === 'all' ? '' : '?show=' + k}`, status: s, icon, label, count: n, current: show === k })).join('\n')}
</div>
${banner('list', list.name, `${done}/${list.size} done`, 'Tap a name to see the treatment planned, Phone to see a number, then mark what happened. Everyone using the Treatment Finder sees the same list.')}
${flash ? callout(flash.status, flash.status === 'ok' ? 'check' : 'alert', flash.heading, flash.text || '') : ''}
${partial ? callout('warn', 'alert', 'Some details may be missing.', 'Open Dental returned the most rows it allows.') : ''}
${listResults(list, booked)}
<div class="tdc-btn-row" style="margin:0 0 12px">
  ${list.query ? `<a class="tdc-btn" href="${b}/?${esc(list.query)}"><span data-icon="search"></span> Run the search again</a>` : ''}
  ${canExport ? `<a class="tdc-btn" href="${b}/lists/${id}/export.csv" download><span data-icon="down"></span> Export CSV</a>` : ''}
  ${canDelete ? `<form method="post" action="${b}/lists/${id}/delete" class="fi-delete" style="margin:0 0 0 auto"><button class="tdc-btn tdc-btn-danger" type="submit"><span data-icon="x"></span> Delete list</button></form>` : ''}
</div>
${filtered.length ? `<section class="tdc-list" aria-label="Patients">\n${filtered.map(rowHtml).join('\n')}\n</section>` : '<div class="tdc-empty"><p>Nobody here</p>No patients with this status.</div>'}
<p class="tdc-muted" style="font-size:13px;margin-top:12px">Made by ${esc(list.createdBy || 'someone')} on <span class="tdc-mono">${esc(shortDate(String(list.createdAt).slice(0, 10), today))}</span>.</p>`,
  });
}

/**
 * The list's results in one line: reached (called, scheduled or declined), scheduled and the
 * share of those reached, call notes, and the planned treatment now on appointments for the
 * scheduled patients (booked_by_patient, opendental-claude #122; left out on an older gateway).
 */
function listResults(list, booked) {
  const c = list.counts;
  const reached = c.called + c.scheduled + c.declined;
  if (!reached) return '';
  const notes = list.patients.reduce((a, p) => a + (Array.isArray(p.notes) ? p.notes.length : 0), 0);
  const auto = list.patients.filter((p) => p.auto).length;
  const bits = [
    `<strong>${plural(reached, 'patient')}</strong> reached`,
    `<strong>${c.scheduled}</strong> scheduled${reached ? ` (${Math.round((c.scheduled / reached) * 100)}%)` : ''}${auto ? `, ${auto} marked by Open Dental` : ''}`,
    ...(booked && booked.total > 0 ? [`<strong>${esc(money(booked.total))}</strong> of planned treatment now booked`] : []),
    ...(notes ? [plural(notes, 'call note')] : []),
  ];
  return `<p class="tdc-card fi-results" aria-label="Results">Results: ${bits.join(' · ')}</p>`;
}

// ---------- Call note: confirm (used when the page script isn't running) ----------

function noteConfirmPage({ base, list, patNum, name, text, show }) {
  const b = esc(base);
  return page({
    base, title: 'Confirm call note', current: '', narrow: true, // DESIGN: one patient to read, 1140px
    body: `${banner('list', 'Add this note to Open Dental?', '', '')}
<div class="tdc-card" style="padding:16px">
  <p style="margin:0 0 8px"><strong>${esc(fullName(name))}</strong> <span class="tdc-mono tdc-muted">#${esc(patNum)}</span>, communication log, as a phone call:</p>
  <p class="tdc-card" style="padding:12px;margin:0 0 12px;white-space:pre-wrap">${esc(text)}</p>
  <form method="post" action="${b}/lists/${esc(list.id)}/note" class="tdc-btn-row">
    <input type="hidden" name="patient" value="${esc(patNum)}"><input type="hidden" name="note" value="${esc(text)}"><input type="hidden" name="show" value="${esc(show)}"><input type="hidden" name="confirm" value="1">
    <button class="tdc-btn tdc-btn-primary" type="submit">Confirm</button>
    <a class="tdc-btn" href="${b}/lists/${esc(list.id)}">Cancel</a>
  </form>
</div>`,
  });
}

// ---------- Saved searches ----------

/** items: [{ id, name, query, createdBy, createdAt, words: [..], count: n|null, mayDelete }] */
function searchesPage({ base, items, today, flash }) {
  const b = esc(base);
  const rows = items.map((x) => `<div class="tdc-row" data-status="${x.count ? 'info' : 'new'}">
  <div class="tdc-row-main">
    <p class="tdc-row-title"><a href="${b}/?${esc(x.query)}">${esc(x.name)}</a></p>
    <div class="tdc-row-chips">${x.words.map((w) => chip(w)).join('')}</div>
    <p class="tdc-muted" style="font-size:13px;margin:4px 0 0">Saved by ${esc(x.createdBy || 'someone')} · <span class="tdc-mono">${esc(shortDate(String(x.createdAt).slice(0, 10), today))}</span></p>
  </div>
  <div class="tdc-row-side fi-row-side">
    <span class="tdc-mono" style="font-weight:700;font-size:18px">${x.count === null ? '–' : esc(x.count.toLocaleString('en-US'))}</span><span class="tdc-muted" style="font-size:13px">${x.count === 1 ? 'patient' : 'patients'} now</span>
    <a class="tdc-btn tdc-btn-primary" href="${b}/?${esc(x.query)}"><span data-icon="search"></span> Open</a>
    ${x.mayDelete ? `<form method="post" action="${b}/searches/${esc(x.id)}/delete" class="fi-delete fi-delete-search" style="margin:0"><button class="tdc-btn" type="submit" aria-label="Delete ${esc(x.name)}"><span data-icon="x"></span></button></form>` : ''}
  </div>
</div>`).join('\n');
  return page({
    base, title: 'Saved searches', current: 'searches',
    body: `${banner('filter', 'Saved searches', plural(items.length, 'search', 'searches'), 'Filters kept to run again. Opening one always finds who matches today, so the list stays up to date. The counts are as of now.')}
${flash ? callout(flash.status, flash.status === 'ok' ? 'check' : 'alert', flash.heading, flash.text || '') : ''}
${items.length ? `<section class="tdc-list" aria-label="Saved searches">\n${rows}\n</section>` : `<div class="tdc-empty"><p>No saved searches yet</p>Pick filters on Find patients, tap Find, then Save search. <a href="${b}/">Find patients</a></div>`}
<h2 class="tdc-gh" data-gk="common"><span>Common searches</span><span class="tdc-gcount">${F.commonFor(today).length}</span></h2>
<section class="tdc-list" aria-label="Common searches">
${F.commonFor(today).map((c) => `<div class="tdc-row" data-status="info">
  <div class="tdc-row-main">
    <p class="tdc-row-title"><a href="${b}/?${esc(c.query)}">${esc(c.label)}</a></p>
    <p class="tdc-muted" style="font-size:13px;margin:2px 0 0">${esc(c.hint)}</p>
  </div>
  <div class="tdc-row-side fi-row-side"><a class="tdc-btn tdc-btn-primary" href="${b}/?${esc(c.query)}"><span data-icon="search"></span> Open</a></div>
</div>`).join('\n')}
</section>`,
  });
}

// ---------- CSV ----------

/** One CSV cell; cells that a spreadsheet would run as a formula get a leading apostrophe. */
function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV for staff to call from. No phone numbers (they show only on a tap), no birthdates. */
function csv(rows, { statuses = null } = {}) {
  const head = ['Last name', 'First name', 'Patient #', 'Planned $', 'Planned codes', 'Benefits left $', 'Carrier', 'Last visit', 'Next appointment', 'X-rays due', 'Recall due', ...(statuses ? ['Status', 'Marked by'] : [])];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    const st = statuses ? statuses.get(r.patNum) || { status: '', by: '' } : null;
    lines.push([
      r.name.LName, r.name.FName, r.patNum, r.planned ? r.planned.toFixed(2) : '', r.plannedCodes.join(' '),
      r.benefits !== null ? r.benefits.toFixed(2) : '', r.carrier, r.lastVisit || '',
      r.nextVisit === 'none' ? 'None' : r.nextVisit === 'booked' ? 'Scheduled' : r.nextVisit || '',
      r.xrayDue.join(' '), r.recallDue || '',
      ...(st ? [STATUS_LABEL[st.status || ''], st.by || ''] : []),
    ].map(csvCell).join(','));
  }
  return '﻿' + lines.join('\r\n') + '\r\n'; // BOM so Excel on Windows reads the names right
}

module.exports = { esc, money, againText, page, problemPage, findPage, listsPage, listPage, searchesPage, noteConfirmPage, csv, csvCell, fullName, shortName };
