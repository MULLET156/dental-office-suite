'use strict';
// HTML for the Daysheet pages, built from the shared classes in /shared/tdc.css
// (DESIGN.md §8) and the design tokens; layout-only inline styles where the
// shared file has no class (goal cards, insurance bars, appointment book).
// No inline scripts (CONTRACT §6): the page script is /static/daysheet.js.

const { shortDate, longDate, clock, addDays, daysBetween } = require('./dates');
const { clockText, unconfirmed, lunchStart } = require('./huddle');
const { shortName } = require('./data');
const { dayColours, PROV_COLOURS } = require('./office');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(n) {
  if (n === null || n === undefined || n === '') return '';
  const v = Math.abs(Number(n));
  const cents = Math.round(v * 100) % 100 !== 0;
  return (Number(n) < 0 ? '−' : '') + '$' + v.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// Long text (a treatment name with its fee) may wrap instead of running past a phone's edge (#21).
const chip = (text, status) => `<span class="tdc-chip"${status ? ` data-status="${status}"` : ''}${String(text).length > 24 ? ' style="white-space:normal;max-width:100%"' : ''}>${esc(text)}</span>`;
// Provider colours (DESIGN.md §2, shared classes from tdc-shared.css, #105): a dot or a name
// chip; the row's left stripe stays the status colour. No colour from the Dashboard: plain chip.
const C = (c) => (PROV_COLOURS.includes(c) ? c : null);
const swatch = (c) => (C(c) ? `<span class="tdc-prov-swatch" style="background:var(--tdc-prov-${c})" aria-hidden="true"></span>` : '');
// Text in the normal ink colour: four of the six provider colours on their own tint are under
// 4.5:1 in dark mode (TDC-Office-Plan design issue); the dot carries the colour.
const provChip = (name, c) => (C(c) ? `<span class="tdc-prov-chip" style="background:var(--tdc-prov-${c}-tint);color:var(--tdc-ink);margin-right:0">${swatch(c)}${esc(name)}</span>` : chip(name));
/** The day's provider colours: { abbr: colour }. */
const coloursFor = (d, prov) => dayColours(
  [...(d.goals ? d.goals.providers.map((p) => p.name) : []), ...d.rows.flatMap((r) => [r.appt.Provider, r.appt.Hygienist])].filter(Boolean),
  d.provNums, prov,
);
const mono = (t) => `<span class="tdc-mono">${esc(t)}</span>`;
const h3 = (t, extra = '') => `<h3 class="tdc-section-title" style="font-size:18px;margin-top:18px${extra}">${t}</h3>`;
const prioText = (p) => (/^\d+$/.test(String(p)) ? 'Priority ' + p : p);

// ---------- Page frame ----------

function actions(base, current, date) {
  // Three views (Ryan, 2026-12-17): Day (list or chairs), Week, Huddle (with To do). Unscheduled is
  // the Treatment Finder's, one click away in the side rail.
  const on = (keys) => (keys.includes(current) ? ' aria-current="page"' : '');
  const q = date ? `?date=${esc(date)}` : '';
  return `<nav class="tdc-actions" aria-label="Page actions">
<a class="tdc-hbtn" data-kind="list" data-icon="calendar" href="${base}/${date ? `day${q}` : ''}"${on(['today', 'day', 'book'])}>Day</a>
<a class="tdc-hbtn" data-kind="list" data-icon="list" href="${base}/week${q}"${on(['week'])}>Week</a>
<a class="tdc-hbtn" data-kind="list" data-icon="clock" href="${base}/huddle${q}"${on(['huddle', 'todo'])}>Huddle</a>
</nav>`;
}

/**
 * A two-way switch between sibling pages, as one GET form (works without JavaScript):
 * List | Chairs on Day, Huddle | To do on the Huddle. items: [[label, path, pressed, extraHidden]].
 */
function pageSwitch(b, label, date, items, keep = '') {
  return `<form method="get" style="margin:0">${date ? `<input type="hidden" name="date" value="${esc(date)}">` : ''}${keep}<div class="tdc-seg" role="group" aria-label="${esc(label)}">${items.map(([text, path, pressed]) => `<button type="submit" formaction="${b}${path}" aria-pressed="${pressed ? 'true' : 'false'}">${text}</button>`).join('')}</div></form>`;
}

/** Takes out the links to the Treatment Finder and Insurance for people who can't open them (assistants). */
function withoutFinder(html) {
  return html
    .replace(/\n?<a class="tdc-hbtn" data-kind="money" data-icon="dollar" href="[^"]*\/unscheduled"[^>]*>Unscheduled<\/a>/g, '')
    .replace(/<a class="tdc-btn" data-tdc-needs="finder" href="\/m\/finder\/">Open the Treatment Finder<\/a>/g, '')
    .replace(/<p style="margin:8px 0 0"><a class="tdc-btn" data-tdc-needs="insurance" href="\/m\/insurance\/patient\/\d+">(?:Open|Verify) in Insurance<\/a><\/p>/g, '');
}

function page({ base, title, current, body, date, notice = '', narrow = false }) {
  // Chairs and To do are switches of Day and the Huddle, not pages below them: no shell ‹ Back.
  if (current === 'book' || current === 'todo') body = body.replace('<header class="tdc-pagehead">', '<header class="tdc-pagehead" data-tdc-noback>');
  const b = esc(base);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="same-origin">
<title>${esc(title)} · Dental Daysheet</title>
<link rel="stylesheet" href="/shared/tdc.css">
<script src="/shared/shell.js" defer></script>
<script src="${b}/static/daysheet.js" defer></script>
</head>
<body data-module="daysheet" data-base="${b}">
<main class="tdc-main${narrow ? ' tdc-narrow' : ''}">
${actions(b, current, date)}
${notice}${body}
</main>
</body></html>`;
}

function problemPage({ base, title, current, heading, text, status = 'alert', icon = 'alert', more = 'The page will work again as soon as the Open Dental gateway answers. Try again in a minute.' }) {
  return page({
    base, title, current,
    body: `<div class="tdc-callout" data-status="${status}" role="${status === 'alert' ? 'alert' : 'status'}"><span data-icon="${esc(icon)}"></span><div><strong>${esc(heading)}</strong>${esc(text)}</div></div>
<div class="tdc-empty"><p>Nothing to show right now</p>${esc(more)}</div>`,
  });
}

function banner(icon, title, count, help) {
  return `<header class="tdc-pagehead">
  <h2><span data-icon="${icon}"></span>${esc(title)}</h2>
  <span class="tdc-count" id="ds-count">${esc(count)}</span>
  <p class="tdc-help">${esc(help)}</p>
</header>`;
}

/** The shared date bar (DESIGN §5 Date bar, 2026-12-22): ‹ Prev · date · Next › · Today, then the
 * page's own view buttons. The shell opens a picked date at once; Go is only for no-JavaScript. */
function dayBar(b, path, date, today, { step = 1, backLabel = 'Today', backHref = null, extra = '', keepAll = false } = {}) {
  const prev = addDays(date, -step); const next = addDays(date, step);
  const label = step === 7 ? 'week' : 'day';
  const all = keepAll ? '&amp;all=1' : ''; // My day: Everyone stays chosen while you move between days
  return `<nav class="tdc-datebar" aria-label="Choose the ${label}">
  <a class="tdc-btn" href="${b}${path}?date=${prev}${all}" rel="prev" aria-label="Previous ${label}">‹ Prev</a>
  <form class="tdc-datebar-pick" method="get" action="${b}${path}"><input type="date" name="date" value="${esc(date)}" aria-label="Pick a day">${keepAll ? '<input type="hidden" name="all" value="1">' : ''}<button class="tdc-btn tdc-datebar-go" type="submit">Go</button></form>
  <a class="tdc-btn" href="${b}${path}?date=${next}${all}" rel="next" aria-label="Next ${label}">Next ›</a>
  ${backHref ? `<a class="tdc-btn tdc-btn-primary" href="${b}${backHref}">${esc(backLabel)}</a>` : ''}${extra}
</nav>
`;
}

/** A 6–10px bar (DESIGN.md §5 progress bar), optional dark tick at a threshold. */
function bar(pct, status, { height = 6, tick = null, width = '100%' } = {}) {
  const p = Math.max(0, Math.min(100, pct));
  return `<div style="position:relative;height:${height}px;width:${width};max-width:100%;border-radius:99px;background:var(--tdc-sunk);margin-top:6px" aria-hidden="true">
  <div style="position:absolute;inset:0 auto 0 0;width:${p.toFixed(1)}%;border-radius:99px;background:var(--tdc-${status})"></div>
  ${tick !== null ? `<div style="position:absolute;top:-4px;bottom:-4px;left:${Math.max(0, Math.min(100, tick)).toFixed(1)}%;width:2px;background:var(--tdc-ink);opacity:.65"></div>` : ''}
</div>`;
}

/** Insurance verified in the last 30 days (opendental-claude #60: LastVerified). */
function insVerified(ins, today) {
  return !!(ins && !ins.none && ins.verified && today && daysBetween(ins.verified, today) >= 0 && daysBetween(ins.verified, today) <= 30);
}
/** "$932 of $2,000 left" with a bar (amber when low); or why there's no number. */
/**
 * Benefits left: the shared design (DESIGN.md §5 Benefits left, `.tdc-benefits` in
 * tdc-shared.css, #250). "$932 of $2,000 left · Delta Dental" with a bar; compact drops the carrier.
 */
/** Has insurance, and it wasn't verified in the last 30 days (the Insurance module lists the same people). */
function needsVerify(r, today) {
  const ins = r.panel && r.panel.ins;
  return !r.broken && !r.complete && !!ins && !ins.none && ins.verified !== undefined && !insVerified(ins, today);
}

function insuranceBlock(ins, { low = 500, compact = false } = {}) {
  if (ins.none) return compact ? '<div class="tdc-muted" style="font-size:13px">No insurance</div>' : '<p class="tdc-muted" style="margin:4px 0">No insurance on file.</p>';
  if (ins.left === null) return compact ? chip('No ins max on file', 'alert') : `<div>${chip('No ins max on file', 'alert')} <span class="tdc-muted">${esc(ins.carrier || '')} · verify coverage</span></div>`;
  const status = ins.left < low ? 'warn' : 'ok';
  const of = ins.max ? ` of ${money(ins.max)}` : '';
  const pct = ins.max ? Math.max(0, Math.min(100, (ins.left / ins.max) * 100)) : 100;
  return `<div class="tdc-benefits${compact ? ' tdc-benefits-compact' : ''}" data-status="${status}">
<div class="tdc-benefits-text"><span class="tdc-benefits-left">${esc(money(ins.left))}</span>${esc(of)} left${ins.carrier ? ` <span class="tdc-benefits-carrier">· ${esc(ins.carrier)}</span>` : ''}</div>
<div class="tdc-benefits-bar" style="--tdc-pct:${Math.round(pct * 10) / 10}%"></div></div>`;
}

// ---------- The patient panel (opened from a row) ----------

/** X-ray codes the Plan button offers (the gateway enforces the office list: xrayPlanCodes). */
const PLAN_CODES = { FMX: [['D0210', 'FMX']], BWX: [['D0274', '4 BWX'], ['D0272', '2 BWX']] };

/**
 * Plan BWX / FMX (CONTRACT §4, #285): adds it to the chart as treatment planned on this
 * appointment. Posts to /plan-xray, which asks to confirm first (daysheet.js confirms in place).
 * plan: { base, back, today, can } ; only for a scheduled appointment today or later.
 */
function planXrayForm(appt, flag, plan, margin = '6px 8px 0 0') {
  // plan.can: true/false, or a test per PatNum (WRITE_PATNUMS: any patient unless a list is set).
  if (!plan || !appt || !PLAN_CODES[flag] || !(typeof plan.can === 'function' ? plan.can(appt.PatNum) : plan.can)) return '';
  const date = String(appt.AptDateTime || '').slice(0, 10);
  if (!date || date < plan.today || appt.Status !== 'Scheduled') return '';
  let codes = PLAN_CODES[flag];
  if (flag === 'BWX' && appt.Age !== null && appt.Age !== undefined && Number(appt.Age) < 13) codes = [codes[1], codes[0]];
  const t = clock(appt.Time || appt.AptDateTime);
  const ask = `Plan ${flag} for ${shortName(appt)} on the ${t ? t.text + ' ' + t.ap : ''} appointment (${shortDate(date, plan.today)})? It goes on the chart as treatment planned, attached to that appointment.`;
  const hidden = (n, v) => `<input type="hidden" name="${n}" value="${esc(v)}">`;
  return `<form method="post" action="${esc(plan.base)}/plan-xray" class="tdc-noprint" data-confirm="${esc(ask)}" style="display:inline-flex;gap:6px;align-items:center;margin:${margin}">
${hidden('patient', appt.PatNum)}${hidden('apt', appt.AptNum)}${hidden('date', date)}${hidden('back', plan.back)}
${codes.length > 1 ? `<select name="code" aria-label="Which ${flag}" style="font:inherit;padding:6px 8px;border-radius:8px;border:1px solid var(--tdc-line);background:var(--tdc-card);color:var(--tdc-ink)">${codes.map(([c, l]) => `<option value="${c}">${esc(l)} (${c})</option>`).join('')}</select>` : hidden('code', codes[0][0])}
<button class="tdc-btn" type="submit" data-icon="plus">Plan ${esc(flag)}</button></form>`;
}

/** After a Plan button: ?planned=CODE or ?plan_error=reason, shown once on the page it came back to. */
function planNotice(q) {
  const ok = q.get('planned');
  const err = q.get('plan_error');
  if (ok && /^D\d{4}$/.test(ok)) return `<div class="tdc-callout" data-status="ok" role="status" style="margin:0 0 14px"><span data-icon="check"></span><div><strong>Planned ${esc(ok)}.</strong> It's on the chart as treatment planned and attached to the appointment.</div></div>`;
  const why = { forbidden: 'The gateway didn\'t allow it: that code isn\'t on the office x-ray list, or the appointment isn\'t this patient\'s or has passed.', conflict: 'That x-ray is already planned for this patient. Nothing was changed.', not_available: 'Planning x-rays isn\'t switched on with this gateway yet.', test_only: 'Planning x-rays is limited to listed test patients right now (WRITE_PATNUMS in the install file).', paused: 'Open Dental isn\'t available here right now. Nothing was changed.', bad_input: 'Something was missing from the request. Nothing was changed.' };
  if (err) return `<div class="tdc-callout" data-status="alert" role="alert" style="margin:0 0 14px"><span data-icon="alert"></span><div><strong>Not planned.</strong> ${esc(why[err] || 'Open Dental didn\'t confirm it. Check the chart before trying again.')}</div></div>`;
  return '';
}

/**
 * One folded line in the panel (Ryan, 2026-12-17: calmer, succinct, no scrolling): the shared
 * Connections fold (`details.tdc-card.tdc-fold`, tdc.css): icon, what it is, the one fact, a chip
 * when it needs someone; tap for the details.
 */
function fold(icon, title, fact, { status = '', body = '', open = false, label = title } = {}) {
  return `<details class="tdc-card tdc-fold" style="margin:0 0 8px"${open ? ' open' : ''}>
<summary aria-label="${esc(label)}"><span data-icon="${icon}"></span><span class="tdc-fold-t"><strong>${title}</strong> <span class="tdc-muted" style="font-weight:400">· ${fact}</span></span>${status}</summary>
<div class="tdc-fold-body">${body}</div>
</details>`;
}

/**
 * A tooth in the office's numbering (CONTRACT §8 TDC_TEETH, #431/#436): Open Dental keeps Universal
 * (1–32, A–T); FDI shows two digits (11–48, primary 51–85). Anything else is shown as it is.
 */
const PRIMARY = 'ABCDEFGHIJKLMNOPQRST';
function toothText(t, teeth) {
  const v = String(t || '').trim();
  if (teeth !== 'fdi') return v;
  if (/^\d+$/.test(v) && +v >= 1 && +v <= 32) { const n = +v; return String(n <= 8 ? 19 - n : n <= 16 ? 12 + n : n <= 24 ? 55 - n : 16 + n); }
  const i = PRIMARY.indexOf(v.toUpperCase());
  if (v.length === 1 && i >= 0) return String(i < 5 ? 55 - i : i < 10 ? 56 + i : i < 15 ? 85 - i : 66 + i);
  return v;
}

function renderPanel(p, { today, settings, showFinder = false, plan = null }) {
  const a = p.appt;
  const t = a ? clock(a.Time || a.AptDateTime) : null;
  // Head: who, when, what. One line each; the codes are in Planned and Open Dental.
  const when = a ? [t ? `<span class="tdc-mono">${esc(t.text + ' ' + t.ap)}</span>` : '', esc(a.OpName || ''), esc(a.Provider || '') + (a.Hygienist ? ' / ' + esc(a.Hygienist) : ''), a.Minutes ? esc(a.Minutes) + ' min' : '', a.ScheduledFee ? mono(money(a.ScheduledFee)) : ''].filter(Boolean).join(' · ') : '';
  const what = a ? (a.ProcDescript || String(a.Procedures || '').split(/,\s*/).filter(Boolean).join(', ')) : '';
  const head = `<button class="tdc-btn" type="button" data-close style="float:right;margin:0 0 8px 12px">Close</button>
<h2 id="ds-panel-title" tabindex="-1" style="outline:none;margin-bottom:2px">${esc(shortName(p.name))} <span class="tdc-id tdc-mono" style="font-weight:400;font-size:14px;color:var(--tdc-muted)">#${esc(p.patNum)}</span>${a && a.Age !== undefined && a.Age !== null ? ` <span class="tdc-muted" style="font-size:15px;font-weight:400">· age ${esc(a.Age)}</span>` : ''}</h2>
${a ? `<p class="tdc-muted" style="margin:0 0 2px;font-size:14px">${when}</p>
<p style="margin:0 0 4px;font-size:15px">${esc(what)}${a.IsNewPatient ? ' ' + chip('New patient', 'info') : ''}${a.Confirmed && !/^confirmed$/i.test(a.Confirmed) ? ' ' + chip(a.Confirmed) : ''}</p>` : ''}`;

  // Planned, not scheduled
  const planned = fold('dollar', 'Planned', p.items.length ? `${mono(money(p.total))} · ${p.items.length} item${p.items.length === 1 ? '' : 's'}` : 'nothing waiting', {
    label: 'Planned, not scheduled',
    body: p.items.length ? `<section class="tdc-list" aria-label="Planned, not scheduled">
${p.items.map((x) => `<div class="tdc-row" data-status="${x.priority ? 'info' : 'new'}" style="padding:8px 12px">
  <div class="tdc-row-main">
    <p class="tdc-row-title" style="font-size:15px">${esc(x.label)}${x.grouped && x.tooth ? ' #' + esc(toothText(x.tooth, settings.teeth)) : ''}</p>
    <div class="tdc-row-chips">${x.codes.map((c) => `<span class="tdc-chip tdc-mono">${esc(c)}</span>`).join('')}${!x.grouped && x.tooth ? chip('#' + toothText(x.tooth, settings.teeth) + (x.surf ? ' ' + x.surf : '')) : !x.grouped && x.surf ? chip(x.surf) : ''}${x.priority ? chip(prioText(x.priority), 'info') : ''}${x.dateTP ? chip('Planned ' + shortDate(x.dateTP, today)) : ''}</div>
  </div>
  <div class="tdc-row-side" style="color:var(--tdc-ink);font-weight:700;font-size:15px">${esc(money(x.fee))}</div>
</div>`).join('\n')}
</section>` : '<p class="tdc-muted" style="margin:0;font-size:14px">No planned treatment that isn\'t already scheduled (hygiene isn\'t counted).</p>',
  });

  // Insurance this year
  const ok = insVerified(p.ins, today);
  // Whole dollars on the line (Ryan, 2026-12-17); the exact amount is in the details.
  const insFact = p.ins.none ? 'none on file' : p.ins.left === null ? 'no max on file' : `${mono(money(Math.round(p.ins.left)))}${p.ins.max ? ' of ' + esc(money(Math.round(p.ins.max))) : ''} left`;
  const insChip = p.ins.none ? '' : p.ins.verified === undefined ? '' : ok ? chip('Verified ' + shortDate(p.ins.verified, today), 'ok') : chip('Verify', 'warn');
  const ins = fold(ok ? 'shield-check' : 'shield', 'Insurance', insFact, {
    label: 'Insurance this year',
    status: insChip,
    body: `${!p.ins.none && p.ins.verified !== undefined ? `<p style="margin:0 0 6px;font-size:13px">${ok ? `Benefits verified ${esc(shortDate(p.ins.verified, today))}` : p.ins.verified ? `<span class="tdc-muted">Last verified ${esc(shortDate(p.ins.verified, today))}</span>` : '<span class="tdc-muted">Not verified in Open Dental</span>'}</p>` : ''}${insuranceBlock(p.ins, { low: settings.lowInsurance })}
<p class="tdc-muted" style="font-size:13px;margin:6px 0 0">Estimate from Open Dental's claims and the plan's annual maximum, not a live check with the insurer.</p>${p.ins.none ? '' : `<p style="margin:8px 0 0"><a class="tdc-btn" data-tdc-needs="insurance" href="/m/insurance/patient/${esc(p.patNum)}">${ok ? 'Open in Insurance' : 'Verify in Insurance'}</a></p>`}`,
  });

  // X-rays: the one thing to do here (Plan BWX/FMX) opens the fold by itself.
  const adds = p.due.flags.filter((f) => f.state === 'add');
  const onAppt = p.due.flags.filter((f) => f.state !== 'add');
  const fmxEvery = settings.fmxMonths % 12 === 0 ? `${settings.fmxMonths / 12} years` : `${settings.fmxMonths} months`;
  const planBtns = adds.map((f) => planXrayForm(p.appt, f.name, plan, '0')).join('');
  const xrFact = [adds.length ? `add ${adds.map((f) => f.name).join(' + ')}` : '', onAppt.length ? `${onAppt.map((f) => f.name).join(' + ')} on the appointment` : ''].filter(Boolean).join(' · ') || 'none due';
  const xrays = fold('xray', 'X-rays', esc(xrFact), {
    status: adds.length ? chip('Due', 'warn') : '',
    body: `<div class="tdc-row-chips" style="margin-bottom:8px">${chip('Last FMX ' + (p.due.fmxLast ? shortDate(p.due.fmxLast, today) : 'Never'))}${chip('Last BWX ' + (p.due.bwxLast ? shortDate(p.due.bwxLast, today) : 'Never'))}</div>
${p.xrays.length ? `<section class="tdc-list" aria-label="X-ray insurance limits">
${p.xrays.map((x) => `<div class="tdc-row" data-status="${x.status}" style="padding:8px 12px">
  <div class="tdc-row-main">
    <p class="tdc-row-title" style="font-size:15px">${esc(x.name)}</p>
    <div class="tdc-row-chips">${chip(x.label, x.status)}${x.limit && x.limit !== 'No insurance on file' ? chip(x.limit) : ''}</div>
  </div>
  <div class="tdc-row-side">${x.next ? `<div>Next covered</div><div style="color:var(--tdc-ink)">${esc(shortDate(x.next, today))}</div>` : '<div>—</div>'}</div>
</div>`).join('\n')}
</section>` : ''}
<p class="tdc-muted" style="font-size:13px;margin:6px 0 0">Due: FMX every ${esc(fmxEvery)}; BWX every ${esc(settings.bwxMonths)} months unless an FMX was taken in that time. Coverage comes from the primary plan's frequency limits.</p>`,
  });

  // Lab cases: only when there are any.
  const lab = (l) => `<div class="tdc-row" data-status="${l.status}" style="padding:8px 12px">
  <div class="tdc-row-main">
    <p class="tdc-row-title" style="font-size:15px">${esc(l.lab)} <span class="tdc-id">#${esc(l.id)}</span></p>
    <div class="tdc-row-chips">${chip(l.label, l.status)}${l.sent ? chip('Sent ' + shortDate(l.sent, today)) : ''} <a data-tdc-needs="lab" href="${labHref(l)}">Open in Lab Tracker</a></div>
    ${l.instructions ? `<div class="tdc-row-sub">${esc(l.instructions)}</div>` : ''}
  </div>
  <div class="tdc-row-side">${l.due ? `<div${l.status === 'alert' ? ' class="tdc-urgent"' : ''}>Due ${esc(shortDate(l.due, today))}</div>` : '<div>No due date</div>'}${l.seat ? `<div>Seat ${esc(shortDate(l.seat, today))}</div>` : ''}</div>
</div>`;
  const allLabs = [...p.labsHere, ...p.labsOther];
  const worst = allLabs.find((l) => l.status === 'alert') || allLabs.find((l) => l.status === 'warn') || allLabs[0];
  const labs = allLabs.length ? fold('flask', 'Lab', `${p.labsHere.length ? `${p.labsHere.length} for this visit` : 'none for this visit'}${p.labsOther.length ? ` · ${p.labsOther.length} other open` : ''}`, {
    label: 'Lab cases',
    status: worst && worst.status !== 'ok' ? chip(worst.label, worst.status) : '',
    body: `${p.labsHere.length ? `<section class="tdc-list" aria-label="Lab cases for this visit">${p.labsHere.map(lab).join('')}</section>` : ''}${p.labsOther.length ? `<p class="tdc-muted" style="margin:8px 0 4px;font-size:13px">Other open lab cases</p><section class="tdc-list" aria-label="Other open lab cases">${p.labsOther.map(lab).join('')}</section>` : ''}`,
  }) : '';

  // Patient-first links (Ryan, 2026-12-13): straight to this patient in Smart Notes and the
  // Treatment Planner. The Dashboard's shell hides a link when that module is off or not allowed.
  // Open in Flex (DESIGN §5, #335) last in the row, only when the office set its Flex address.
  const go = `<div class="tdc-btn-row tdc-patlinks" style="margin:8px 0 12px">
<a class="tdc-btn" data-tdc-needs="notes" data-icon="note" href="/m/notes/?pat=${esc(p.patNum)}">Start note</a>
<a class="tdc-btn" data-tdc-needs="planner" data-icon="clipboard" href="/m/planner/?pat=${esc(p.patNum)}">Plan treatment</a>${planBtns}${settings.flexUrl ? `
<a class="tdc-btn tdc-flex" href="${esc(settings.flexUrl)}/#/pats/details/${encodeURIComponent(p.patNum)}" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex (opens in a new tab)" title="Open in Flex"><img src="/shared/flex-mark.png" alt="" width="22" height="22"></a>` : ''}${showFinder ? `
<a class="tdc-btn" data-tdc-needs="finder" href="/m/finder/">Treatment Finder</a>` : ''}
</div>`;
  return `${head}
${go}
${planned}
${ins}
${xrays}
${labs}`;
}

const panelShell = `<div class="tdc-scrim" id="ds-panel" hidden>
  <div class="tdc-dialog tdc-sheet" role="dialog" aria-modal="true" aria-labelledby="ds-panel-title" style="width:min(720px,100%)">
    <div id="ds-panel-body"></div>
  </div>
</div>`;

// ---------- Goal cards ----------

function goalCard(g, { office = false, colour = null } = {}) {
  if (g.scheduled === null) return '';
  const pct = g.goal ? Math.round((g.scheduled / g.goal) * 100) : null;
  const scale = g.goal ? Math.max(g.goal * 1.25, g.scheduled) : Math.max(g.scheduled, 1);
  const status = pct === null ? 'accent' : pct >= 100 ? 'ok' : 'warn';
  const diff = g.goal ? g.scheduled - g.goal : null;
  const sub = g.goal
    ? `of ${esc(money(g.goal))} goal · <span class="tdc-mono" style="font-weight:700">${pct}%</span>${office ? ` · <span class="tdc-mono" style="font-weight:700;color:var(--tdc-${diff >= 0 ? 'ok' : 'alert'})">${diff >= 0 ? '+' : '−'}${esc(money(Math.abs(diff)))}</span>` : ''}`
    : 'scheduled';
  return `<div class="tdc-card" style="padding:14px 16px;margin:0">
  <div style="font-family:var(--tdc-font-head);font-weight:800;font-size:16px;text-transform:uppercase;color:var(--tdc-muted);display:flex;align-items:center;gap:6px">${swatch(colour)}${esc(g.name)}${g.hygienist ? ' <span style="text-transform:none;font-weight:600">(hyg)</span>' : ''}</div>
  <div class="tdc-mono" style="font-size:clamp(20px,5vw,28px);font-weight:700;line-height:1.15;margin:6px 0 2px">${esc(money(g.scheduled))}</div>
  <div class="tdc-muted" style="font-size:13px">${sub}</div>
  ${bar((g.scheduled / scale) * 100, status, { height: 10, tick: g.goal ? (g.goal / scale) * 100 : null })}
</div>`;
}

function goalCards(goals, colours = {}, { skipOffice = false } = {}) {
  if (goals.office.scheduled === null) return '';
  if (skipOffice && !goals.providers.length) return '';
  const cards = [skipOffice ? '' : goalCard(goals.office, { office: true }), ...goals.providers.map((p) => goalCard(p, { colour: colours[p.name] }))].filter(Boolean);
  return `<section aria-label="Production and goals" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 14px">${cards.join('')}</section>
${goals.available ? '' : '<p class="tdc-muted" style="font-size:13px;margin:-6px 0 14px">Provider goals appear when the gateway shares each provider\'s hourly goal and scheduled hours.</p>'}`;
}

// ---------- Day summary cards (Ryan, 2026-12-02): Today's focal point, and the top of the huddle ----------

/** A goal bar: green at goal, amber under 80%, accent between. */
function meter(p) {
  if (p === null || p === undefined) return '';
  const s = p >= 100 ? 'ok' : p < 80 ? 'warn' : 'accent';
  return `<span class="tdc-meter" style="--value:${Math.max(0, Math.min(p, 100))}%;--s:var(--tdc-${s})" aria-hidden="true"></span><span class="tdc-meter-label">${p}%</span>`;
}
const card = (icon, title, inner, extra = '') => `<div class="tdc-card" style="padding:14px 16px;margin:0;min-width:0"${extra}>
<h3 style="display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:15px"><span data-icon="${icon}"></span>${esc(title)}</h3>
${inner}</div>`;
const kv = (label, value, sub = '') => `<div style="display:flex;gap:8px;align-items:baseline;justify-content:space-between;padding:3px 0"><span>${label}</span><span class="tdc-mono" style="text-align:right">${value}${sub ? `<span class="tdc-muted" style="font-weight:400"> ${sub}</span>` : ''}</span></div>`;
/** "8:00–8:30 am" (one am/pm when both ends share it). */
const span = (a, b) => { const x = clockText(a); const y = clockText(b); return x.slice(-2) === y.slice(-2) ? `${x.slice(0, -3)}–${y}` : `${x}–${y}`; };
const when = (o, today) => `<strong>${o.date === today ? 'Today' : esc(shortDate(o.date, today))}</strong><br><span class="tdc-mono" style="font-size:13px">${esc(span(o.start, o.end))}</span>`;

/**
 * My day switch (Ryan, 2026-12-16): Mine (the signed-in provider's patients) / Everyone.
 * A GET form, so it works without JavaScript; Everyone is kept across Prev / Next (all=1).
 */
function mineSwitch(b, path, date, isHome, { mine, n, all }) {
  return `
  <form method="get" action="${b}${path}" style="margin:0">${isHome ? '' : `<input type="hidden" name="date" value="${esc(date)}">`}<div class="tdc-seg" role="group" aria-label="Whose patients"><button type="submit" name="all" value="0" aria-pressed="${mine ? 'true' : 'false'}">Mine <span class="tdc-mono">${n}</span></button><button type="submit" name="all" value="1" aria-pressed="${mine ? 'false' : 'true'}">All <span class="tdc-mono">${all}</span></button></div></form>`;
}

/**
 * Yesterday (Ryan, 2026-12-16; from Dental Intelligence's Yesterday / Today / Tomorrow): one line at
 * the top of the huddle about the last clinic day: produced against goal, then its wins. Empty
 * when the daily_wins report is missing.
 */
function yesterdayLine(s, { today }) {
  const w = s && s.wins;
  if (!w || w.production === null) return '';
  const status = w.pct === null ? 'info' : w.pct >= 100 ? 'ok' : w.pct >= 80 ? 'info' : 'warn';
  const bits = [
    w.newPatients ? `${w.newPatients} new ${w.newPatients === 1 ? 'patient' : 'patients'}` : '',
    w.sameDayAmount ? `${money(w.sameDayAmount)} same-day treatment` : '',
    w.scheduledAmount ? `${money(w.scheduledAmount)} scheduled from plans` : '',
  ].filter(Boolean);
  const label = w.date === addDays(today, -1) ? 'Yesterday' : `Last clinic day, ${shortDate(w.date, today)}`;
  return `<section class="tdc-card" aria-label="${esc(label)}" data-status="${status}" style="padding:12px 16px;margin:0 0 14px">
<p style="margin:0;font-size:15px"><strong>${esc(label)}:</strong> produced <span class="tdc-mono" style="font-weight:700">${esc(money(w.production))}</span>${w.goal ? ` of ${esc(money(w.goal))} (<span class="tdc-mono">${w.pct}%</span>)` : ''}${bits.length ? ` · ${esc(bits.join(' · '))}` : ''}</p>
</section>`;
}

/**
 * The goal as one thin line on Day (Ryan, 2026-12-17): "$930 to goal", a bar, "$430 of $1,360
 * scheduled" and the first open block to fill. The month lives in Practice Numbers now.
 */
function goalLine(s, { base, today, mine = null, date = null }) {
  const h = headline(s, { base, today, mine, date, slim: true });
  return h;
}

/**
 * The headline (Ryan, 2026-12-11, idea B): one number that says what winning the day means
 * ("$1,240 to goal"), one bar, the month in a line, and the best open block with who could fit.
 * Replaces the Goal and Month cards' sentences. Empty when the goal reports are missing.
 */
function headline(s, { base, today, mine = null, date = null, slim = false }) {
  if (!s) return '';
  // My day: the provider's own scheduled production against their own goal; the month stays office-wide.
  const l = mine
    ? (mine.goal ? { label: `${(s.goalLines.find((x) => x.date === s.date) || { label: 'This day' }).label} · ${mine.name || 'you'}`, date: s.date, amount: mine.scheduled || 0, goal: mine.goal, kind: date && today && date < today ? 'produced' : 'scheduled', pct: Math.round(((mine.scheduled || 0) / mine.goal) * 100) } : null)
    : s.goalLines.find((x) => x.date === s.date && x.goal && x.amount !== null);
  if (!l) return '';
  const gap = l.goal - l.amount;
  const done = l.kind === 'produced';
  const status = gap <= 0 ? 'ok' : l.pct < 80 ? 'warn' : 'accent';
  const big = gap > 0 ? money(gap) : `+${money(-gap)}`;
  const word = gap > 0 ? (done ? 'short of goal' : 'to goal') : (done ? 'over goal' : 'over goal scheduled');
  const m = null; // the month moved to Practice Numbers (Ryan, 2026-12-17)
  const o = !done && s.date >= today ? (s.openToday || []).find((x) => !mine || !x.provNum || Number(x.provNum) === mine.prov) : null;
  const fit = o && (o.fits || [])[0];
  const kind = { production: 'production', filling: 'filling' };
  if (slim) {
    // Day (Ryan, 2026-12-24, #628): one line inside the banner, no card, so the first patient comes
    // up sooner on phones. The full card with the bar stays on the Morning huddle.
    return `<p aria-label="Goal" data-status="${status}" style="flex-basis:100%;margin:2px 0 0;font-size:14px"><span class="tdc-mono" style="font-weight:700;color:var(--tdc-${status === 'accent' ? 'ink' : status})">${esc(big)}</span> <span class="tdc-muted">${esc(word)} (${esc(money(l.goal))})${mine ? ` · ${esc(mine.name || 'you')}` : ''}</span>${o ? ` · <a href="${esc(base)}/huddle?date=${esc(s.date)}#hd-room">Fill ${esc(clockText(o.start))} ${esc(kind[o.kind] || 'open')}${fit ? ` · ${esc(shortName(fit.r.appt))}` : ''}</a>` : ''}</p>`;
  }
  return `<section class="tdc-card" aria-label="Goal" data-status="${status}" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px 24px;padding:14px 18px;margin:0 0 14px">
<div style="min-width:150px"><div class="tdc-muted" style="font-size:13px">${esc(l.label)} · ${esc(word)}</div><div class="tdc-mono" style="font-size:clamp(26px,6vw,34px);font-weight:700;line-height:1.1;color:var(--tdc-${status === 'accent' ? 'ink' : status})">${esc(big)}</div></div>
<div style="flex:1 1 220px;min-width:0"><div class="tdc-muted" style="font-size:13px;margin:0 0 4px"><span class="tdc-mono" style="color:var(--tdc-ink);font-weight:700">${esc(money(l.amount))}</span> of ${esc(money(l.goal))} ${done ? 'produced' : 'scheduled'}</div>${bar(Math.min(100, (l.amount / l.goal) * 100), status === 'accent' ? 'accent' : status, { height: 10 })}${m ? `<div class="tdc-muted" style="font-size:13px;margin:6px 0 0">${esc(m.label)}: <span class="tdc-mono" style="color:var(--tdc-ink)">${m.pct}%</span> of ${esc(money(m.goal))}${m.projected < m.goal ? ` · <span class="tdc-mono" style="color:var(--tdc-ink)">${esc(money(m.goal - m.projected))}</span> to schedule` : ''}${m.perDay ? ` · <span class="tdc-mono" style="color:var(--tdc-ink)">${esc(money(m.perDay))}</span> a clinic day to reach it (${m.daysLeft} left)` : ''}</div>` : ''}</div>
${o ? `<div style="flex:1 1 200px;min-width:0;font-size:14px"><div class="tdc-muted" style="font-size:13px">Fill it</div><a href="${esc(base)}/huddle?date=${esc(s.date)}#hd-room" style="color:inherit"><span class="tdc-mono" style="font-weight:700">${esc(clockText(o.start))}</span> ${esc(kind[o.kind] || 'open')} · ${esc(o.minutes)} min</a>${fit ? `<div>${esc(shortName(fit.r.appt))} could fit <span class="tdc-muted">(${esc(fit.codes.slice(0, 2).join(', '))})</span></div>` : ''}</div>` : ''}
</section>`;
}

/**
 * The summary cards. where: 'day' (Today / any day; "Show them" filters the list) or 'huddle'.
 * Each card shows only when its report answered, so an older gateway just shows fewer cards.
 */
function summaryCards(s, { base, today, where = 'day', extra = '' }) {
  if (!s) return extra;
  const b = esc(base);
  const cards = [];
  // With the headline (idea B) the day itself and the month live up there; the card keeps the days around it, one line each.
  const head = s.goalLines.some((x) => x.date === s.date && x.goal && x.amount !== null);
  const lines = s.goalLines.filter((l) => (l.goal || l.amount !== null) && !(head && l.date === s.date));
  if (lines.length) {
    cards.push(card('chart', 'Goal', lines.map((l) => kv(`<strong>${esc(l.label)}</strong>`, l.amount !== null ? esc(money(l.amount)) : '–', l.pct !== null ? `${l.pct}%` : '')).join('')));
  }
  // The month goal card moved to Practice Numbers (Ryan, 2026-12-17).
  const pl = s.planned;
  if (pl && pl.patients) {
    const show = where === 'day'
      ? `<button class="tdc-btn tdc-noprint" type="button" data-show="planned" style="margin-top:8px">Show them</button>`
      : '';
    cards.push(card('dollar', 'Planned, not scheduled', `<p style="margin:0 0 4px"><span class="tdc-mono" style="font-size:22px;font-weight:700">${esc(money(pl.total))}</span> <span class="tdc-muted">· ${esc(plural(pl.patients, 'patient'))}</span></p>
${pl.split ? `${kv('To schedule', esc(money(pl.schedule)))}${kv('To discuss', esc(money(pl.discuss)))}${pl.declinedPatients ? kv('<span class="tdc-muted">Declined</span>', `<span class="tdc-muted">${esc(money(pl.declined))}</span>`) : ''}` : ''}${show}`));
  }
  if (s.openings) {
    const name = { production: 'Production', filling: 'Filling', hygiene: 'Hygiene' };
    cards.push(card('clock', 'Next openings', s.openings.map((o) => kv(`<strong>${name[o.kind]}</strong>`, o.first ? `<a href="${b}/book?date=${o.first.date}" style="color:inherit">${when(o.first, today)}</a>` : '<span class="tdc-muted">none in 60 days</span>')).join('')));
  }
  if (s.wins && where !== 'huddle') { // the huddle says it in its Yesterday line
    const w = s.wins;
    cards.push(card('check', `Wins · ${shortDate(w.date, today)}`, `${w.production !== null ? kv('Produced', `<strong>${esc(money(w.production))}</strong>`, w.pct !== null ? `${w.pct}% of goal` : '') : ''}
${w.scheduledAmount !== null ? kv('Scheduled from plans', esc(money(w.scheduledAmount)), w.scheduledProcedures ? `${w.scheduledProcedures} proc` : '') : ''}
${w.sameDayAmount !== null ? kv('Same-day treatment', esc(money(w.sameDayAmount)), w.sameDayProcedures ? `${w.sameDayProcedures} proc` : '') : ''}
${w.newPatients !== null ? kv('New patients', esc(w.newPatients)) : ''}`));
  }
  if (where === 'day' && s.tight.length) {
    cards.push(card('alert', 'Tight spots', `${s.tight.slice(0, 4).map((t) => `<p style="margin:3px 0;font-size:14px">${chip(t.status === 'alert' ? 'Check' : t.status === 'info' ? 'Note' : 'Heads-up', t.status)} ${esc(t.title)}</p>`).join('')}${s.tight.length > 4 ? `<p class="tdc-muted" style="margin:4px 0 0;font-size:13px">+${s.tight.length - 4} more on the Morning huddle</p>` : ''}`));
  }
  if (!cards.length) return extra;
  const grid = `<section aria-label="Day summary" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:0 0 16px">
${cards.join('\n')}
</section>`;
  // The Huddle only since 2026-12-17 (Ryan): Day keeps one thin goal line, the cards print open here.
  return `${grid}
${extra}`;
}

// ---------- Today / any day ----------

function timeGroup(hour) { return hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'; }
const feeOf = (a) => (a.ScheduledFee !== undefined && a.ScheduledFee !== null ? Number(a.ScheduledFee) : null);

/**
 * One patient row (Ryan, 2026-12-11, idea A): time, name and the visit on one line; under it only
 * the provider and chair and what needs doing, each a one-word chip (Design issue
 * TDC-Office-Plan #390 asks whether these may become icons). Patient #, age, carrier and the
 * x-rays already on the appointment are in the panel. The fee stays on the right.
 */
/**
 * Status marks on schedule rows (DESIGN §5, #390, approved 2026-12-12): small icons in place of
 * chip words, only on the day list and book blocks. Order: lab, insurance, x-rays, confirmed,
 * new patient, unscheduled treatment; at most 4. Never red: late lab and no insurance max keep
 * their word chip (words(), below). Each mark carries its word in aria-label and title.
 */
/**
 * The Lab Tracker is a module next to us (lab, 2026-12-12): its case page is /m/lab/case/<LabCaseNum>.
 * Links to other modules carry data-tdc-needs="<id>": the shell shows them only when that module
 * is on and this person may open it (DESIGN §5, 2026-12-13).
 */
const labHref = (l) => `/m/lab/case/${encodeURIComponent(l.id)}`;

function marksFor(r, today) {
  const a = r.appt; const p = r.panel;
  const open = !r.complete && !r.broken;
  const out = [];
  if (p.labsHere.length && !p.labsHere.some((l) => l.status === 'alert')) out.push(p.labsHere.every((l) => l.status === 'ok') ? ['flask', 'ok', 'Lab case back'] : ['flask', 'warn', 'Lab case out']);
  if (!p.ins.none) {
    if (needsVerify(r, today)) out.push(['shield', 'warn', 'Insurance to verify']);
    else if (insVerified(p.ins, today)) out.push(['shield-check', 'ok', 'Insurance verified']);
  }
  const xr = open ? p.due.flags.filter((f) => f.state === 'add').map((f) => f.name) : [];
  if (xr.length) out.push(['xray', 'warn', `X-rays due (${xr.join(', ')})`]);
  if (open && unconfirmed(a)) out.push(['phone-off', 'warn', 'Not confirmed']);
  if (a.IsNewPatient) out.push(['user-plus', 'accent', 'New patient']);
  if (p.items.length) out.push(['dollar', 'info', `Unscheduled treatment ${money(p.total)}`]);
  return out.slice(0, 4);
}
const MARK_ORDER = ['flask', 'shield', 'shield-check', 'xray', 'phone-off', 'user-plus', 'dollar'];
function marksHtml(ms) {
  return ms.length ? `<span class="tdc-marks">${ms.map(([icon, st, word]) => `<span class="tdc-mark" data-status="${st}" data-icon="${icon}" role="img" aria-label="${esc(word)}" title="${esc(word)}"></span>`).join('')}</span>` : '';
}
/** The key above the list: each mark used on the page (icon and colour), once, in the marks' order. */
function markKey(lists) {
  const seen = new Map();
  // Short words, like the tiles (Ryan, 2026-12-24, #628: less before the first patient on phones).
  const short = { 'Insurance to verify': 'Verify ins', 'Insurance verified': 'Ins verified', 'Unscheduled treatment': 'Unsched Tx', 'Lab case back': 'Lab back', 'Lab case out': 'Lab out' };
  for (const ms of lists) for (const [icon, st, word] of ms) { const w = word.replace(/ \(.*\)$/, '').replace(/ \$[\d,]+$/, ''); if (!seen.has(icon + st)) seen.set(icon + st, [icon, st, short[w] || w]); }
  if (!seen.size) return '';
  return `<p class="tdc-markkey">${[...seen.values()].sort((x, y) => MARK_ORDER.indexOf(x[0]) - MARK_ORDER.indexOf(y[0]) || (x[1] === 'ok') - (y[1] === 'ok')).map(([icon, st, word]) => `<span><span class="tdc-mark" data-status="${st}" data-icon="${icon}" aria-hidden="true"></span>${esc(word)}</span>`).join('')}</p>`;
}

function dayRow(r, { base, date, today, colours = {} }) {
  const a = r.appt;
  const t = clock(a.Time || a.AptDateTime) || { text: '', ap: '', hour: 0 };
  const p = r.panel;
  const procs = String(a.Procedures || '').split(/,\s*/).filter(Boolean);
  const visit = a.ProcDescript || procs.slice(0, 3).join(', ') + (procs.length > 3 ? ` +${procs.length - 3}` : '');
  const open = !r.complete && !r.broken;
  const marks = marksHtml(marksFor(r, today));
  const href = `${base}/patient?patient=${a.PatNum}&apt=${a.AptNum}&date=${date}`;
  const search = [a.LName, a.FName, shortName(a), a.PatNum, a.Procedures, a.ProcDescript, a.OpName, a.Provider, a.Hygienist, p.ins.carrier].join(' ').toLowerCase();
  const fee = feeOf(a);
  // Red states keep their word (never an icon alone); Broken and Done are the row's state.
  const status = [
    p.labsHere.some((l) => l.status === 'alert') ? chip('Lab late', 'alert') : '',
    !p.ins.none && p.ins.left === null ? chip('No ins max', 'alert') : '',
    r.broken ? chip('Broken', 'new') : '',
    r.complete ? chip('Done', 'ok') : '',
  ].join('');
  return `<div class="tdc-row" data-status="${r.status}" data-apt="${esc(a.AptNum)}" data-tdc-patient="${esc(a.PatNum)}" data-search="${esc(search)}" data-prov="${esc(a.Provider || '')}" data-hyg="${esc(a.Hygienist || '')}" data-op="${esc(a.OpName || '')}" data-time="${esc(timeGroup(t.hour))}" data-total="${fee || 0}" data-f-lab="${r.labNotBack ? 1 : 0}" data-f-planned="${p.items.length ? 1 : 0}" data-f-xray="${r.xrayAdd ? 1 : 0}" data-f-done="${r.complete ? 1 : 0}" data-f-verify="${needsVerify(r, today) ? 1 : 0}" style="cursor:pointer">
  <div class="tdc-row-main">
    <p class="tdc-row-title"><span class="tdc-mono" style="font-weight:700">${esc(t.text)}</span> <span class="tdc-mono tdc-muted" style="font-size:13px;font-weight:400">${esc(t.ap)}</span> <a href="${esc(href)}" data-panel="${esc(a.AptNum)}" style="color:inherit;text-decoration:none">${esc(shortName(a))}</a>${visit ? ` <span class="tdc-muted" style="font-weight:400">· ${esc(visit)}</span>` : ''} ${marks}</p>
    <div class="tdc-row-chips">${a.Provider ? provChip(a.Provider, colours[a.Provider]) : ''}${a.Hygienist ? provChip(a.Hygienist, colours[a.Hygienist]) : ''}${a.OpName ? chip(a.OpName) : ''}${status}</div>
  </div>
  <div class="tdc-row-side">${fee !== null ? `<div style="color:var(--tdc-ink);font-weight:700;font-size:15px">${esc(money(fee))}</div>` : ''}${a.Minutes ? `<div class="tdc-mono">${esc(a.Minutes)}m</div>` : ''}</div>
</div>`;
}

function statTile(key, status, icon, label, short, count, selected, badge) {
  // DESIGN.md §5 (#180): tiles inside a role="tablist" are role="tab" with aria-selected.
  return `<button class="tdc-stat" type="button" role="tab" data-filter="${key}" data-status="${status}" aria-selected="${selected ? 'true' : 'false'}"><span class="tdc-stat-count">${count}</span><span data-icon="${icon}"></span><span class="tdc-stat-label"${short ? ` data-short="${short}"` : ''}>${label}</span>${badge ? `<span class="tdc-stat-badge">${esc(badge)}</span>` : ''}</button>`;
}

function dayPage(d, { base, today, current, showBroken, settings, isHome, closed = '', prov = {}, summary = null, canPlan = false, notice = '', mySwitch = null }) {
  const isToday = d.date === today;
  const colours = coloursFor(d, prov);
  const c = d.counts;
  const b = esc(base);
  const provs = [...new Set(d.rows.flatMap((r) => [r.appt.Provider, r.appt.Hygienist]).filter(Boolean))].sort();
  const ops = [...new Set(d.rows.map((r) => r.appt.OpName).filter(Boolean))].sort();
  const rows = d.rows.filter((r) => showBroken || !r.broken);
  const list = ['Morning', 'Afternoon', 'Evening'].map((g) => {
    const rs = rows.filter((r) => timeGroup((clock(r.appt.Time || r.appt.AptDateTime) || { hour: 0 }).hour) === g);
    if (!rs.length) return '';
    const tot = rs.reduce((s, r) => s + Number(feeOf(r.appt) || 0), 0);
    return `<h3 class="tdc-gh" data-gk="time:${g}"><span>${g}</span><span class="tdc-gcount">${rs.length}</span>${d.production !== null ? `<span class="tdc-mono" style="margin-left:auto;text-transform:none">${esc(money(tot))}</span>` : ''}</h3>\n${rs.map((r) => dayRow(r, { base: b, date: d.date, today, colours })).join('\n')}`;
  }).join('\n');
  const panels = rows.map((r) => `<template id="ds-p-${esc(r.appt.AptNum)}">${renderPanel(r.panel, { today, settings, plan: { can: canPlan, base, today, back: isHome ? '/' : `/day?date=${d.date}` } })}</template>`).join('\n');
  // The date is the title (Ryan, 2026-12-17).
  const title = isHome && !isToday ? `Next clinic day · ${shortDate(d.date, today)}` : isToday ? `Today · ${shortDate(d.date, today)}` : shortDate(d.date, today);
  const count = `${plural(c.all, 'patient')}${d.production !== null ? ' · ' + money(d.production) : ''}`;
  const dayWord = isToday ? 'today' : daysBetween(today, d.date) === 1 ? 'tomorrow' : 'on this day';
  const verifyN = rows.filter((r) => needsVerify(r, today)).length;

  // Compact tiles sit in the search row (Ryan, #453, DESIGN §5): Patients (show all) and only the
  // ones with something in them.
  return page({
    base, title: isToday ? 'Today' : shortDate(d.date, today), current, date: d.date, notice,
    body: `${banner('calendar', title, count, `Everyone scheduled ${dayWord}. Tap a patient for the details.`).replace('<header class="tdc-pagehead">', '<header class="tdc-pagehead" data-tdc-noback>').replace('</header>', `${goalLine(summary, { base, today, mine: d.mine || null, date: d.date })}\n</header>`)}
${closed ? `<div class="tdc-callout" data-status="info" role="status"><span data-icon="info"></span><div><strong>${closed === 'closed' ? 'Office closed' : 'Not a clinic day'}</strong>${closed === 'closed' ? 'This date is marked closed in Dashboard settings.' : 'The office doesn\'t usually see patients on this day.'}</div></div>` : ''}
${dayBar(b, '/day', d.date, today, { backHref: isHome ? null : '/', keepAll: !!(mySwitch && !mySwitch.mine) })}
<div class="tdc-find" style="flex-wrap:wrap">
  <input type="search" id="ds-search" placeholder="Search name, patient #, procedure, carrier…" aria-label="Search" style="flex:1 1 220px;min-width:0">
  <div class="tdc-stats tdc-stats-compact" role="tablist" aria-label="Show">
  ${statTile('all', 'accent', 'calendar', 'Patients', '', c.all, true)}
  ${c.xray ? statTile('xray', 'warn', 'tooth', 'X-rays to add', 'X-rays', c.xray, false) : ''}
  ${c.planned ? statTile('planned', 'info', 'dollar', 'Unsched Tx', 'Tx', c.planned, false, c.plannedIns ? `${c.plannedIns} ins` : '') : ''}
  ${c.lab ? statTile('lab', 'alert', 'flask', 'Lab not back', 'Lab', c.lab, false) : ''}
  ${verifyN ? statTile('verify', 'warn', 'shield', 'Verify ins', 'Ins', verifyN, false) : ''}
  </div>
  <select id="ds-prov" aria-label="Provider"><option value="">All providers</option>${provs.map((p) => `<option>${esc(p)}</option>`).join('')}</select>
  <select id="ds-op" aria-label="Chair"><option value="">All chairs</option>${ops.map((p) => `<option>${esc(p)}</option>`).join('')}</select>
  <select id="ds-broken" aria-label="Broken appointments" data-href-0="${b}/day?date=${d.date}" data-href-1="${b}/day?date=${d.date}&amp;broken=1"><option value="0"${showBroken ? '' : ' selected'}>Without broken</option><option value="1"${showBroken ? ' selected' : ''}>With broken</option></select>
  <div class="tdc-groupby" style="margin:0">
    <span class="tdc-seg-label">Group by</span>
    <div class="tdc-seg" role="group" aria-label="Group by" data-remember="daysheet-groupby" id="ds-groupby">
      <button type="button" data-group="time" aria-pressed="true">Time</button>
      <button type="button" data-group="prov" aria-pressed="false">Provider</button>
      <button type="button" data-group="op" aria-pressed="false">Chair</button>
    </div>
  </div>
  ${pageSwitch(b, 'View', d.date, [['List', '/day', true], ['Chairs', '/book', false]])}${mySwitch ? mineSwitch(b, isHome ? '/' : '/day', d.date, isHome, mySwitch) : ''}
</div>
${markKey(rows.map((r) => marksFor(r, today)))}
<section class="tdc-list" id="ds-list" aria-label="Appointments" data-money="${d.production !== null ? 1 : 0}">
${list}
</section>
<div class="tdc-empty" id="ds-empty"${rows.length ? ' hidden' : ''}><p>${rows.length ? 'No patients match' : 'Nobody scheduled'}</p>${rows.length ? 'Try another tile or <a href="#" id="ds-clear">Clear search</a>.' : `No appointments ${esc(dayWord)}. Use Next › to look ahead.`}</div>
${panels}
${panelShell}`,
  });
}

// ---------- Appointment book ----------

function bookPage(d, ops, { base, today, prov = {}, summary = null }) {
  const b = esc(base);
  const colours = coloursFor(d, prov);
  const blockProv = (a) => a.Hygienist || a.Provider;
  const rows = d.rows.filter((r) => !r.broken);
  const startMin = (r) => { const m = String(r.appt.Time || r.appt.AptDateTime).match(/(\d{1,2}):(\d{2})(?::\d{2})?$/); return m ? +m[1] * 60 + +m[2] : 8 * 60; };
  const starts = rows.map(startMin);
  const ends = rows.map((r, i) => starts[i] + Math.max(10, Number(r.appt.Minutes || 30)));
  const first = rows.length ? Math.floor(Math.min(...starts) / 60) * 60 : 8 * 60;
  const last = rows.length ? Math.ceil(Math.max(...ends) / 60) * 60 : 17 * 60;
  const PX = 1.6; // pixels per minute: 96px an hour
  const height = Math.round((last - first) * PX);

  // Columns in Open Dental's operatory order (operatories report); only chairs used that day.
  const used = [...new Set(rows.map((r) => r.appt.OpName).filter(Boolean))];
  const order = (ops || []).filter((o) => !Number(o.IsHidden)).map((o) => o.OpName);
  const cols = [...order.filter((n) => used.includes(n)), ...used.filter((n) => !order.includes(n)).sort()];
  const provOf = (op) => { const n = {}; rows.filter((r) => r.appt.OpName === op).forEach((r) => { const k = r.appt.Hygienist || r.appt.Provider; if (k) n[k] = (n[k] || 0) + 1; }); return Object.keys(n).sort((x, y) => n[y] - n[x]).map((k) => `${swatch(colours[k])}${esc(k)}`).join(', '); };

  const lines = `repeating-linear-gradient(to bottom, var(--tdc-line) 0, var(--tdc-line) 1px, transparent 1px, transparent ${30 * PX}px)`;
  const times = [];
  for (let m = first; m <= last; m += 30) {
    const h = Math.floor(m / 60); const isHour = m % 60 === 0;
    times.push(`<span class="tdc-mono" style="position:absolute;right:6px;top:${Math.round((m - first) * PX)}px;transform:translateY(-50%);font-size:11px;${isHour ? 'font-weight:700;color:var(--tdc-ink)' : 'color:var(--tdc-muted)'}">${isHour ? `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}` : ':30'}</span>`);
  }
  const block = (r, i) => {
    const a = r.appt;
    const top = Math.round((starts[i] - first) * PX);
    const h = Math.max(22, Math.round((ends[i] - starts[i]) * PX) - 3);
    const late = r.panel.labsHere.some((l) => l.status === 'alert'); // red keeps its word
    const ms = marksFor(r, today);
    return `<a href="${b}/day?date=${d.date}&amp;apt=${esc(a.AptNum)}" title="${esc(shortName(a))} · ${esc(a.Procedures || '')}" style="position:absolute;left:4px;right:4px;top:${top}px;height:${h}px;overflow:hidden;border-radius:8px;border:1px solid var(--tdc-line);border-left:6px solid var(--tdc-${r.status === 'new' ? 'accent' : r.status});background:${C(colours[blockProv(a)]) ? `var(--tdc-prov-${colours[blockProv(a)]}-tint)` : 'var(--tdc-surface)'};color:var(--tdc-ink);text-decoration:none;padding:3px 6px;font-size:12px;line-height:1.25">
  <span style="float:right;margin-left:4px">${late ? '<span class="tdc-chip" data-status="alert" style="font-size:10px;padding:0 4px">Lab late</span> ' : ''}${marksHtml(ms)}</span><strong style="display:flex;align-items:center;gap:5px;font-size:13px">${swatch(colours[blockProv(a)])}${esc(shortName(a))}</strong>${h >= 56 ? `<span style="display:block;color:${C(colours[blockProv(a)]) ? 'var(--tdc-ink)' : 'var(--tdc-muted)'}">${esc(a.ProcDescript || a.Procedures || '')}</span>` : ''}${feeOf(a) && h >= 40 ? `<span class="tdc-mono" style="font-weight:700;font-size:11.5px">${esc(money(feeOf(a)))}</span>` : ''}
</a>`;
  };
  // Open time (Ryan, 2026-12-11, idea C): gaps of 30+ minutes in a chair between the day's first
  // and last appointment, lunch left out, drawn as dashed holes that open Room to add treatment.
  const iv = rows.map((r, i) => ({ s: starts[i], e: ends[i] }));
  const dayFrom = rows.length ? Math.min(...starts) : first;
  const dayTo = rows.length ? Math.max(...ends) : last;
  const lunch = lunchStart(iv);
  let lunchEnd = null;
  if (lunch !== null) { lunchEnd = lunch; while (lunchEnd < dayTo && !iv.some((x) => x.s <= lunchEnd && lunchEnd < x.e)) lunchEnd++; }
  const gapsIn = (op) => {
    const xs = iv.filter((x, i) => rows[i].appt.OpName === op).sort((a, z) => a.s - z.s);
    const out = []; let at = dayFrom;
    for (const x of [...xs, { s: dayTo, e: dayTo }]) {
      if (x.s - at >= 30) {
        const parts = lunch !== null && at < lunchEnd && x.s > lunch ? [[at, lunch], [lunchEnd, x.s]] : [[at, x.s]];
        for (const [a2, z] of parts) if (z - a2 >= 30) out.push([a2, z]);
      }
      at = Math.max(at, x.e);
    }
    return out;
  };
  // Who could fit (Ryan, 2026-12-16): the open production / filling block in this chair when the
  // schedule has one here, else anyone here today with planned production or filling, closest first.
  const opNumOf = (op) => { const o = (ops || []).find((x) => x.OpName === op); return o ? Number(o.OperatoryNum) : null; };
  const fitFor = (op, a2, z) => {
    if (!summary || !summary.fitsAt) return null;
    const o0 = (ops || []).find((x) => x.OpName === op);
    if (o0 && (o0.IsHygiene === true || Number(o0.IsHygiene) === 1)) return null; // no crowns in a hygiene chair
    const n = opNumOf(op);
    const block = (summary.openToday || []).find((o) => (n === null || Number(o.opNum) === n) && o.start < z && o.end > a2);
    const list = block ? (block.fits || []).map((x) => ({ ...x, kind: block.kind })) : summary.fitsAt(a2);
    return { kind: block ? block.kind : null, list };
  };
  const hole = (op) => ([a2, z]) => {
    const f = fitFor(op, a2, z);
    const h = Math.round((z - a2) * PX) - 5;
    const first1 = f && f.list[0];
    const tip = f && f.list.length ? `Could fit: ${f.list.map((x) => `${shortName(x.r.appt)} (${x.codes.slice(0, 2).join(', ')})`).join('; ')}` : 'Open time';
    return `<a href="${b}/huddle?date=${d.date}#hd-room" class="ds-open" title="${esc(tip)}" style="position:absolute;left:4px;right:4px;top:${Math.round((a2 - first) * PX) + 2}px;height:${h}px;overflow:hidden;border:1.5px dashed var(--tdc-muted);border-radius:8px;color:var(--tdc-muted);text-decoration:none;padding:3px 6px;font-size:12px">Open${f && f.kind ? ` ${f.kind}` : ''} · ${z - a2} min${first1 && h >= 34 ? `<br><span style="color:var(--tdc-ink)">Could fit ${esc(shortName(first1.r.appt))}</span> <span class="tdc-mono">${esc(first1.codes[0] || '')}</span>` : ''}</a>`;
  };
  const colHtml = cols.map((op) => `<div style="position:relative;height:${height}px;border-left:1px solid var(--tdc-line);background:${lines}">${gapsIn(op).map(hole(op)).join('')}${rows.map((r, i) => (r.appt.OpName === op ? block(r, i) : '')).join('')}</div>`).join('');
  const heads = cols.map((op) => `<div style="padding:8px 4px;text-align:center;border-left:1px solid var(--tdc-line);border-bottom:1px solid var(--tdc-line);background:var(--tdc-sunk)"><div style="font-family:var(--tdc-font-head);font-weight:800;font-size:15px;text-transform:uppercase">${esc(op)}</div><div class="tdc-muted" style="font-size:11px;display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap">${provOf(op)}</div></div>`).join('');
  const legend = [['accent', 'Scheduled'], ['info', 'Unscheduled treatment'], ['warn', 'X-rays to add'], ['alert', 'Lab not back'], ['ok', 'Done']]
    .map(([s, t]) => `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px;white-space:nowrap"><span style="width:12px;height:12px;border-radius:3px;background:var(--tdc-${s})"></span>${t}</span>`).join('')
    + '<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px;white-space:nowrap"><span style="width:12px;height:12px;border-radius:3px;border:1.5px dashed var(--tdc-muted)"></span>Open time</span>'
    + Object.entries(colours).map(([n, c]) => `<span style="margin-right:12px">${provChip(n, c)}</span>`).join('');

  return page({
    base, title: 'Appointment book', current: 'book', date: d.date,
    body: `${banner('grid', `Chairs · ${shortDate(d.date, today)}`, `${plural(rows.length, 'appointment')}${d.production !== null ? ' · ' + money(d.production) : ''}`, 'The day by chair. Dashed boxes are open time. Tap an appointment to open that patient.')}
${dayBar(b, '/book', d.date, today, { backHref: d.date === today ? null : '/book', backLabel: 'Today', extra: `\n  ${pageSwitch(b, 'View', d.date, [['List', '/day', false], ['Chairs', '/book', true]])}` })}
${cols.length ? `${markKey(rows.map((r) => marksFor(r, today)))}<div style="overflow-x:auto;border:1px solid var(--tdc-line);border-radius:var(--tdc-radius);background:var(--tdc-surface)">
<div style="display:grid;grid-template-columns:56px repeat(${cols.length},minmax(140px,1fr));min-width:${56 + cols.length * 140}px">
  <div style="background:var(--tdc-sunk);border-bottom:1px solid var(--tdc-line)"></div>${heads}
  <div style="position:relative;height:${height}px">${times.join('')}</div>${colHtml}
</div></div>
<p class="tdc-muted" style="font-size:13px;margin:10px 2px 0">${legend}</p>` : '<div class="tdc-empty"><p>Nobody scheduled</p>No appointments on this day.</div>'}`,
  });
}

// ---------- This week ----------

function weekPage(w, { base, today }) {
  const b = esc(base);
  const row = (r, date) => {
    const a = r.appt; const t = clock(a.Time || a.AptDateTime) || { text: '', ap: '' };
    const search = [a.LName, a.FName, shortName(a), a.PatNum, r.ins.carrier, ...r.items.map((i) => i.label + ' ' + i.codes.join(' '))].join(' ').toLowerCase();
    return `<div class="tdc-row" data-status="info" data-tdc-patient="${esc(a.PatNum)}" data-search="${esc(search)}" data-total="${r.total}" style="cursor:pointer">
  <div class="tdc-row-main">
    <p class="tdc-row-title"><span class="tdc-mono" style="font-weight:700">${esc(t.text)}</span> <span class="tdc-mono tdc-muted" style="font-size:13px;font-weight:400">${esc(t.ap)}</span> · <a href="${b}/patient?patient=${esc(a.PatNum)}&amp;apt=${esc(a.AptNum)}&amp;date=${date}" data-fetch="${esc(a.PatNum)}" data-apt="${esc(a.AptNum)}" data-date="${date}" style="color:inherit;text-decoration:none">${esc(shortName(a))}</a> <span class="tdc-id">#${esc(a.PatNum)}</span></p>
    <div class="tdc-row-chips">${r.ins.carrier ? chip(r.ins.carrier) : ''}${r.items.map((i) => chip(`${i.label} ${money(i.fee)}`, 'info')).join('')}</div>
  </div>
  <div class="tdc-row-side"><div style="color:var(--tdc-ink);font-weight:700;font-size:15px">${esc(money(r.total))}</div><div${r.ins.left < 100 ? ' class="tdc-urgent"' : ''}>${esc(money(r.ins.left))} ins left</div></div>
</div>`;
  };
  const list = w.days.map((d) => (d.rows.length
    ? `<h3 class="tdc-gh" data-gk="week:${d.date}"><span>${esc(shortDate(d.date, today))}</span><span class="tdc-gcount">${d.rows.length}</span><span class="tdc-mono" style="margin-left:auto;text-transform:none">${esc(money(d.total))}</span></h3>\n${d.rows.map((r) => row(r, d.date)).join('\n')}`
    : '')).join('\n');
  const thisMonday = addDays(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));
  return page({
    base, title: 'This week', current: 'week',
    body: `${banner('list', `Week of ${shortDate(w.monday, today)}`, `${plural(w.count, 'patient')} · ${money(w.total)}`, 'Patients coming in this week who have insurance left this year and treatment that isn\'t scheduled yet, a chance to schedule it while they\'re here.')}
${dayBar(b, '/week', w.monday, today, { step: 7, backHref: w.monday === thisMonday ? null : '/week', backLabel: 'This week' })}
<div class="tdc-find"><input type="search" id="ds-search" placeholder="Search name, patient #, carrier, procedure…" aria-label="Search"></div>
<section class="tdc-list" id="ds-list" aria-label="Patients this week" data-static="1">
${list}
</section>
<div class="tdc-empty" id="ds-empty"${w.count ? ' hidden' : ''}><p>${w.count ? 'No patients match' : 'Nothing this week'}</p>${w.count ? '<a href="#" id="ds-clear">Clear search</a>.' : 'No one scheduled this week has both insurance left and unscheduled treatment.'}</div>
${panelShell}`,
  });
}

/** The panel as its own page (no-JavaScript fallback and direct links). */
function patientPage(panel, { base, today, back, settings, canPlan = false, self = '', notice = '' }) {
  // One patient to read, and the confirm form: narrow pages (DESIGN §5 Width, 1140px).
  return page({ narrow: true,
    // DESIGN §5 Names: the tab title carries the Open Dental number, never the name (browsers keep titles in history).
    base, title: Number(panel.patNum) > 0 ? `Pt #${Number(panel.patNum)}` : 'Patient', current: '', notice,
    // DESIGN §5 Back inside a module (#410): the usual page title with our own ‹ Back, so it
    // returns to the day this patient was opened from. The panel's own title moves up here.
    body: `<header class="tdc-pagehead"><h2><a class="tdc-back" href="${esc(back)}">‹ Back</a>${esc(shortName(panel.name))} <span class="tdc-id tdc-mono" style="font-weight:400;font-size:14px;color:var(--tdc-muted)">#${esc(panel.patNum)}</span></h2></header>
<div class="tdc-card">${renderPanel(panel, { today, settings, showFinder: true, plan: { can: canPlan, base, today, back: self } }).replace(/<button class="tdc-btn[^"]*" type="button" data-close[^>]*>Close<\/button>/g, '').replace(/<h2 id="ds-panel-title"[\s\S]*?<\/h2>/, (h) => (/age \d/.test(h) ? `<p class="tdc-muted" style="margin:0 0 6px">${h.match(/age \d+/)[0]}</p>` : ''))}</div>`,
  });
}

/** The no-JavaScript confirm step for Plan BWX/FMX (daysheet.js confirms in place instead). */
function confirmPlanPage({ base, today, appt, code, date, back }) {
  const b = esc(base);
  const t = appt ? clock(appt.Time || appt.AptDateTime) : null;
  const hidden = (n, v) => `<input type="hidden" name="${n}" value="${esc(v)}">`;
  return page({ narrow: true,
    base, title: 'Plan x-rays', current: '',
    // Our own ‹ Back to the day (DESIGN §5 Back inside a module).
    body: `<header class="tdc-pagehead"><h2><a class="tdc-back" href="${b}${esc(back)}">‹ Back</a>Plan ${esc(code)}?</h2></header>
<div class="tdc-card" style="max-width:560px">
<p>For <strong>${esc(appt ? shortName(appt) : 'this patient')}</strong>${t ? ` on the <strong>${esc(t.text + ' ' + t.ap)}</strong> appointment` : ''}, ${esc(shortDate(date, today))}. It goes on the chart as treatment planned, attached to that appointment.</p>
<form method="post" action="${b}/plan-xray" class="tdc-btn-row">
${hidden('patient', appt ? appt.PatNum : '')}${hidden('apt', appt ? appt.AptNum : '')}${hidden('date', date)}${hidden('code', code)}${hidden('back', back)}${hidden('confirm', 'yes')}
<button class="tdc-btn tdc-btn-primary" type="submit">Yes, plan it</button>
<a class="tdc-btn" href="${b}${esc(back)}">Cancel</a>
</form></div>`,
  });
}

/**
 * Morning huddle (#22; redesigned with Ryan, 2026-12-02): one printable page for a clinic day.
 * The summary cards on top (goal, month, planned treatment, next openings, wins), then short
 * lists: tight spots, room to add treatment, doctor treatment to schedule / to discuss (hygiene
 * left out), x-rays due, lab cases. Broken appointments are left out. Prints black on white
 * (shared print rules, DESIGN.md §11): no header buttons, group headings kept with their rows.
 */
function huddlePage(d, { base, today, closed = '', summary = null, canPlan = false, notice = '', prov = {} }) {
  const b = esc(base);
  const s = summary;
  const live = d.rows.filter((r) => !r.broken);
  const tm = (a) => { const c = clock(a.Time || a.AptDateTime); return c ? c.text + ' ' + c.ap : ''; };
  const who = (r) => `<span class="tdc-mono" style="font-weight:700">${esc(tm(r.appt))}</span> ${esc(shortName(r.appt))}<span class="tdc-muted" style="font-weight:400"> · ${esc(r.appt.Hygienist || r.appt.Provider || '')}${r.appt.OpName ? ' · ' + esc(r.appt.OpName) : ''}</span>`;
  // Patient rows carry data-tdc-patient so the shell adds the shared ⋯ menu (DESIGN §5 Patient menu).
  const line = (r, rest, status = r.status) => `<div class="tdc-row" data-status="${status}" data-tdc-patient="${esc(r.appt.PatNum)}" style="padding:8px 12px">
  <div class="tdc-row-main"><p class="tdc-row-title" style="font-size:15px">${who(r)}</p>
  ${rest}</div></div>`;
  const section = (id, status, title, items, render, none, note = '') => `<section id="${id}" style="margin:0 0 18px">
<h3 class="tdc-gh" data-status="${status}"><span>${esc(title)}</span><span class="tdc-gcount">${items.length}</span></h3>
${items.length ? `<div class="tdc-list">${items.map(render).join('\n')}</div>` : `<p class="tdc-muted" style="margin:4px 2px 0">${esc(none)}</p>`}${note}
</section>`;
  const codes = (cs) => cs.slice(0, 6).map((c) => chip(c, 'info')).join('') + (cs.length > 6 ? chip(`+${cs.length - 6}`) : '');

  const xr = live.filter((r) => r.xrayAdd);
  const labs = live.filter((r) => r.labNotBack);

  // Tight spots
  const tight = s ? section('hd-tight', 'alert', 'Tight spots', s.tight, (t) => `<div class="tdc-row" data-status="${t.status}" style="padding:8px 12px"><div class="tdc-row-main"><p class="tdc-row-title" style="font-size:15px">${esc(t.title)}</p>
  <div class="tdc-row-sub">${t.rows.slice(0, 6).map((r) => `${esc(tm(r.appt))} ${esc(shortName(r.appt))}${r.appt.OpName ? ' (' + esc(r.appt.OpName) + ')' : ''}`).join(' · ')}${t.rows.length > 6 ? ` · +${t.rows.length - 6}` : ''}</div></div></div>`, 'Nothing double-booked, every lab case is back and everyone is confirmed.') : '';

  // Room to add treatment today
  let room = '';
  if (s && (s.openToday.length || s.room.length)) {
    const kind = { production: 'Production block', filling: 'Filling block' };
    room = `<section id="hd-room" style="margin:0 0 18px">
<h3 class="tdc-gh" data-status="ok"><span>Room to add treatment</span><span class="tdc-gcount">${s.openToday.length}</span></h3>
${s.openToday.length ? `<div class="tdc-list">${s.openToday.map((o) => `<div class="tdc-row" data-status="ok" style="padding:8px 12px"><div class="tdc-row-main"><p class="tdc-row-title" style="font-size:15px"><span class="tdc-mono" style="font-weight:700">${esc(clockText(o.start))}–${esc(clockText(o.end))}</span> ${esc(kind[o.kind] || 'Open')} <span class="tdc-muted" style="font-weight:400">· ${esc(o.minutes)} min open</span></p>
  ${(o.fits || []).length ? `<div class="tdc-row-sub" style="margin-top:4px">Could fit: ${o.fits.map((f) => `<strong>${esc(shortName(f.r.appt))}</strong> <span class="tdc-muted">(here ${esc(tm(f.r.appt))})</span> ${f.codes.slice(0, 3).map((c) => chip(c, 'info')).join('')}${f.status === 'discuss' ? ' <span class="tdc-muted">to discuss</span>' : ''}`).join(' · ')}</div>` : `<div class="tdc-row-sub tdc-muted" style="margin-top:4px">Nobody here today has ${o.kind === 'filling' ? 'fillings' : 'crown, endo, implant or surgery treatment'} planned.</div>`}</div></div>`).join('\n')}</div>` : `<p class="tdc-muted" style="margin:4px 2px 0">No open production or filling time ${s.date === today ? 'today' : 'this day'}.</p>`}
${s.room.length ? `<p style="margin:8px 2px 0">${esc(plural(s.room.length, 'patient'))} here ${s.date === today ? 'today' : 'this day'} ${s.room.length === 1 ? 'has' : 'have'} treatment that could go in: see <a href="#hd-tx">Treatment to schedule</a>${s.planned && s.planned.split ? ' and <a href="#hd-discuss">to discuss</a>' : ''}.</p>` : ''}
</section>`;
  }

  // Doctor treatment: to schedule / to discuss (plan_status), or one list on older gateways.
  let tx;
  if (s && s.planned && s.planned.split) {
    const insLeft = (r) => (r.panel.ins.left > 0 ? chip(`Ins left ${money(r.panel.ins.left)}`, 'ok') : '');
    const render = (x) => line(x.r, `<div class="tdc-row-chips">${codes(x.p.codes)}${insLeft(x.r)}</div><p class="tdc-muted" style="margin:4px 0 0;font-size:13px">${esc(plural(x.p.procedures, 'procedure'))} · <span class="tdc-mono" style="font-weight:700">${esc(money(x.p.total))}</span></p>`, 'info');
    tx = section('hd-tx', 'info', 'Treatment to schedule', s.schedule, render, 'Nobody here has presented treatment waiting to be scheduled.', '<p class="tdc-muted" style="margin:6px 2px 0;font-size:13px">Planned before their last visit, so already presented. Doctor treatment only.</p>')
      + section('hd-discuss', 'info', 'Treatment to discuss', s.discuss, render, 'Nothing new to discuss.', `<p class="tdc-muted" style="margin:6px 2px 0;font-size:13px">Planned at or since their last visit.${s.planned.declinedPatients ? ` ${esc(plural(s.planned.declinedPatients, 'patient'))} declined treatment (${esc(money(s.planned.declined))}), not listed.` : ''}</p>`);
  } else {
    const items = live.filter((r) => r.panel.items.length);
    tx = section('hd-tx', 'info', 'Unscheduled treatment', items, (r) => line(r, `<div class="tdc-row-chips">${r.panel.items.map((i) => chip(`${i.label} ${money(i.fee)}`, 'info')).join('')}${r.panel.ins.left > 0 ? chip(`Ins left ${money(r.panel.ins.left)}`, 'ok') : ''}</div><p class="tdc-muted" style="margin:4px 0 0;font-size:13px">Planned: <span class="tdc-mono" style="font-weight:700">${esc(money(r.panel.total))}</span></p>`), 'Nobody this day has planned treatment waiting.');
  }

  const body = `<header class="tdc-pagehead">
  <h2><span data-icon="clock"></span>Morning huddle · ${esc(longDate(d.date))}</h2>
  <span class="tdc-count">${esc(plural(live.length, 'patient'))}${d.production !== null ? ' · ' + esc(money(d.production)) + ' scheduled' : ''}</span>
  <p class="tdc-help">For the team's morning meeting. Print it, or show it on a screen.</p>
</header>
<div class="tdc-noprint">${dayBar(b, '/huddle', d.date, today, { backHref: d.date === today ? null : '/huddle', backLabel: 'Today', extra: `\n  ${pageSwitch(b, 'Huddle', d.date, [['Huddle', '/huddle', true], ['To do', '/todo', false]])}\n  <button class="tdc-btn" type="button" data-print data-icon="list">Print</button>` })}</div>
${closed ? `<div class="tdc-callout" data-status="info" role="status" style="margin:0 0 14px"><span data-icon="calendar"></span><div><strong>${closed === 'closed' ? 'The office is closed this day.' : 'Not a clinic day.'}</strong></div></div>` : ''}
${yesterdayLine(s, { today })}
${headline(s, { base, today })}
${summaryCards(s, { base, today, where: 'huddle', extra: goalCards(d.goals, coloursFor(d, prov), { skipOffice: true }) })}
${tight}
${room}
${tx}
${section('hd-xray', 'warn', 'X-rays due', xr, (r) => line(r, `<div class="tdc-row-chips">${r.panel.due.flags.filter((f) => f.state === 'add').map((f) => chip('Add ' + f.name, 'warn')).join('')}</div>${r.panel.due.flags.filter((f) => f.state === 'add').map((f) => planXrayForm(r.appt, f.name, { can: canPlan, base, today, back: `/huddle?date=${d.date}` })).join('')}`), 'No x-rays due.', '<p class="tdc-muted" style="margin:6px 2px 0;font-size:13px">Due by insurance and not already on the appointment.</p>')}
${section('hd-lab', 'alert', 'Lab cases not back', labs, (r) => line(r, `<div class="tdc-row-chips">${r.panel.labsHere.filter((l) => l.status !== 'ok').map((l) => `${chip(`${l.lab}: ${l.label}${l.due ? ' · due ' + shortDate(l.due, today) : ''}`, l.status)} <a data-tdc-needs="lab" href="${labHref(l)}">Open in Lab Tracker</a>`).join(' ')}</div>`), 'Every lab case for this day is back.')}`;
  return page({ base, title: 'Morning huddle', current: 'huddle', date: d.date, notice, body });
}

/**
 * To do (Ryan, 2026-12-11, idea D): one action list per role. role = 'front' | 'hygiene' | 'doctor' | 'all'.
 * items from lib/todo.js; ticks = Map(id -> { by, at }) for the day. A tick is a small POST that
 * only changes the Daysheet's memory, never Open Dental; things fixed in Open Dental drop off by themselves.
 */
function todoPage(d, items, ticks, { base, today, role, roles, closed = '' }) {
  const b = esc(base);
  const tm = (r) => { const c = r && clock(r.appt.Time || r.appt.AptDateTime); return c ? c.text + ' ' + c.ap : ''; };
  const tabs = [...Object.entries(roles), ['all', 'All']].map(([k, label]) => {
    const n = items.filter((i) => (k === 'all' || i.role === k) && !ticks.has(i.id)).length;
    return `<button type="submit" name="role" value="${k}" aria-pressed="${k === role ? 'true' : 'false'}">${esc(label)} <span class="tdc-mono">${n}</span></button>`;
  }).join('');
  const row = (i) => {
    const t = ticks.get(i.id);
    const r = i.row;
    const href = r ? `${b}/patient?patient=${esc(r.appt.PatNum)}&amp;apt=${esc(r.appt.AptNum)}&amp;date=${esc(d.date)}` : `${b}/huddle?date=${esc(d.date)}#hd-room`;
    return `<div class="tdc-row" data-status="${t ? 'ok' : 'info'}" data-todo="${esc(i.id)}"${r ? ` data-tdc-patient="${esc(r.appt.PatNum)}"` : ''} style="padding:8px 12px">
  <div class="tdc-row-main"><p class="tdc-row-title" style="font-size:15px">${t ? '<span class="tdc-chip" data-status="ok">Done</span> ' : ''}<strong>${esc(i.what)}</strong>${r ? ` · <span class="tdc-mono">${esc(tm(r))}</span> <a href="${href}" style="color:inherit">${esc(shortName(r.appt))}</a>` : ` · <a href="${href}" style="color:inherit">Room to add treatment</a>`}</p>
  ${i.detail || t ? `<div class="tdc-row-sub">${esc(i.detail)}${t ? `${i.detail ? ' · ' : ''}ticked by ${esc(t.by)}` : ''}</div>` : ''}</div>
  <div class="tdc-row-side"><form method="post" action="${b}/todo/tick" data-tick style="margin:0">
<input type="hidden" name="date" value="${esc(d.date)}"><input type="hidden" name="id" value="${esc(i.id)}"><input type="hidden" name="role" value="${esc(role)}"><input type="hidden" name="done" value="${t ? 0 : 1}">
<button class="tdc-btn" type="submit">${t ? 'Undo' : 'Done'}</button></form></div>
</div>`;
  };
  const shown = Object.keys(roles).filter((k) => role === 'all' || k === role);
  const lists = shown.map((k) => {
    const its = items.filter((i) => i.role === k);
    const open = its.filter((i) => !ticks.has(i.id));
    const sorted = [...open, ...its.filter((i) => ticks.has(i.id))];
    return `<section style="margin:0 0 18px"><h3 class="tdc-gh" data-gk="todo:${k}"><span>${esc(roles[k])}</span><span class="tdc-gcount">${open.length}</span></h3>
${its.length ? `<div class="tdc-list">${sorted.map(row).join('\n')}</div>` : '<p class="tdc-muted" style="margin:4px 2px 0">Nothing to do.</p>'}</section>`;
  }).join('\n');
  return page({
    base, title: 'To do', current: 'todo', date: d.date,
    body: `${banner('check', `To do · ${shortDate(d.date, today)}`, plural(items.filter((i) => !ticks.has(i.id)).length, 'item') + ' left', 'Fixed in Open Dental, it drops off. Done ticks are shared and last the day.')}
${dayBar(b, '/todo', d.date, today, { backHref: d.date === today ? null : '/todo', extra: `\n  ${pageSwitch(b, 'Huddle', d.date, [['Huddle', '/huddle', false], ['To do', '/todo', true]])}` })}
${closed ? `<div class="tdc-callout" data-status="info" role="status" style="margin:0 0 14px"><span data-icon="calendar"></span><div><strong>${closed === 'closed' ? 'The office is closed this day.' : 'Not a clinic day.'}</strong></div></div>` : ''}
<form method="get" action="${b}/todo" class="tdc-groupby" style="margin:0 0 14px"><input type="hidden" name="date" value="${esc(d.date)}"><div class="tdc-seg" role="group" aria-label="Whose list">${tabs}</div></form>
${lists}`,
  });
}

module.exports = {
  toothText, todoPage, needsVerify, withoutFinder, esc, money, page, summaryCards, planXrayForm, planNotice, confirmPlanPage, problemPage, renderPanel, dayPage, bookPage, weekPage, patientPage, huddlePage };
