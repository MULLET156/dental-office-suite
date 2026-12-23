'use strict';
// HR (Dental Office Suite module): pages, form posts, tiles and the manifest. CONTRACT.md version 1.
// Pages are plain HTML forms, so they work on any device; public/hr.js adds the signature pad.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { verifyTdcRequest, hasRole, officeFromHeaders } = require('./tdc-verify');
const F = require('./flow');
const { FORMS, GROUPS, OFFICIAL, getForm, fieldsOf } = require('./forms');

const VERSION = require('../package.json').version;
const ALL = ['owner', 'admin', 'doctor', 'hygienist', 'assistant', 'front'];
const DESK = ['owner', 'admin'];
const MANIFEST = {
  contract: 1, id: 'hr', name: 'HR', version: VERSION,
  description: 'Office HR forms: sent, filled in, signed and kept on the office server',
  icon: 'note', roles: ALL,
  nav: [{ label: 'My forms', path: '/' }, { label: 'Start a form', path: '/forms' }],
  tiles: [
    { id: 'mine', title: 'My HR forms', path: '/tiles/mine', roles: ALL, refreshSeconds: 300 },
    { id: 'desk', title: 'HR to review', path: '/tiles/desk', roles: DESK, refreshSeconds: 300 },
  ],
  opendental: 'none',
  settings: { path: '/settings', description: 'Who can see pay forms', roles: ['owner'] },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
const stamp = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const short = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ROUTES = { owner: 'the owner', admin: 'the office manager' };

function createApp({ secret, practice = () => '', store, log = () => {} }) {
  const getSecret = typeof secret === 'function' ? secret : () => secret;
  const office = () => (typeof practice === 'function' ? practice() : practice) || 'the office';

  // ---------- page shell ----------
  function page(who, { title, body, head, help, status = 200, current }) {
    const b = esc(who.base); const desk = F.isManager(who);
    const btn = (href, icon, label, kind) => `<a class="tdc-hbtn" data-kind="${kind}" data-icon="${icon}" href="${b}${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`;
    return { status, html: `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · HR</title>
<link rel="stylesheet" href="/shared/tdc.css"><link rel="stylesheet" href="${b}/static/hr.css?v=${VERSION}">
<script src="/shared/shell.js" defer></script><script src="${b}/static/hr.js?v=${VERSION}" defer></script>
</head><body data-module="hr">
<main class="tdc-main">
<h1 class="tdc-visually-hidden">HR</h1>
<nav class="tdc-actions" aria-label="Page actions">
${btn('/', 'user', 'My forms', 'list')}
${desk ? btn('/desk', 'bell', 'To review', 'list') : ''}
${btn('/forms', 'plus', desk ? 'Forms' : 'Start a form', 'new')}
${desk ? btn('/people', 'user-plus', 'People', 'list') : ''}
${desk ? btn('/official', 'link', 'Official forms', 'tool') : ''}
</nav>
${head || `<header class="tdc-pagehead"><h2>${esc(title)}</h2>${help ? `<p class="tdc-help">${esc(help)}</p>` : ''}</header>`}
${body}
</main></body></html>` };
  }
  const message = (who, title, text, status = 400, back = '/') => page(who, { title, status, body: `<div class="tdc-empty"><p>${esc(text)}</p><a href="${esc(who.base)}${back}">Go back</a></div>` });

  // ---------- lists ----------
  const visible = (who) => store.docs().map((d) => ({ d, a: F.access(who, d, store) })).filter((x) => x.a);
  const newest = (a, b) => (a.d.created < b.d.created ? 1 : -1);
  const waitingOnMe = (who) => visible(who).filter((x) => x.a === 'full' && x.d.status === 'open' && x.d.turn === 'person' && F.isPerson(who, x.d, store)).sort(newest);
  const forDesk = (who) => visible(who).filter((x) => x.d.status === 'open' && x.d.turn === 'manager' && F.isManager(who) && (F.isOwner(who) || !F.isPerson(who, x.d, store))).sort(newest);

  function stateOf(d) {
    if (d.status === 'draft') return ['new', 'Draft'];
    if (d.status === 'void') return ['new', 'Cancelled'];
    if (d.status === 'done') return ['ok', d.sigs.some((s) => s.declined) ? 'Done, not signed' : 'Signed'];
    return d.turn === 'person' ? ['warn', 'Waiting for signature'] : ['info', 'Office to review'];
  }
  function row(who, { d, a }, { showName = true } = {}) {
    const [st, words] = stateOf(d);
    const conf = d.def.file === 'confidential' ? '<span class="tdc-chip">Confidential</span>' : '';
    const pay = d.def.pay ? '<span class="tdc-chip">Pay</span>' : '';
    return `<div class="tdc-row" data-status="${st}"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${esc(who.base)}/doc/${d.id}">${esc(d.def.title)}</a></p>
<div class="tdc-row-chips">${showName ? `<span>${esc(d.personName)}</span>` : ''}<span class="tdc-chip" data-status="${st}">${words}</span>${conf}${pay}${a === 'locked' ? '<span class="tdc-chip">Locked</span>' : ''}</div></div>
<div class="tdc-row-side">${short(d.doneAt || d.created)}</div></div>`;
  }
  const group = (title, items, opts = {}) => `<section><h3 class="tdc-gh">${esc(title)} <span class="tdc-gcount">${items.length}</span></h3><div class="tdc-list">${items.join('') || `<div class="tdc-empty"><p>${esc(opts.empty || 'Nothing here')}</p></div>`}</div></section>`;

  function home(who) {
    const wait = waitingOnMe(who);
    const mine = visible(who).filter((x) => F.isPerson(who, x.d, store) && !wait.includes(x)).sort(newest);
    const active = mine.filter((x) => x.d.status === 'open'); const past = mine.filter((x) => x.d.status !== 'open' && x.d.status !== 'draft');
    return page(who, { title: 'My forms', current: '/', help: 'Forms waiting for your signature, requests you’ve sent, and copies of everything you’ve signed.',
      body: group('For you to sign', wait.map((x) => row(who, x, { showName: false })), { empty: 'Nothing to sign' })
        + (active.length ? group('With the office', active.map((x) => row(who, x, { showName: false }))) : '')
        + group('My copies', past.map((x) => row(who, x, { showName: false })), { empty: 'Signed forms will be kept here' }) });
  }
  function desk(who) {
    const v = visible(who).filter((x) => F.isManager(who)).sort(newest);
    const review = forDesk(who); const out = v.filter((x) => x.d.status === 'open' && x.d.turn === 'person' && !F.isPerson(who, x.d, store)); const drafts = v.filter((x) => x.d.status === 'draft');
    const done = v.filter((x) => x.d.status === 'done').sort((a, b) => (a.d.doneAt < b.d.doneAt ? 1 : -1)).slice(0, 20);
    return page(who, { title: 'To review', current: '/desk', help: 'Requests waiting for the office, forms out for signature, and your drafts.',
      body: group('Waiting for the office', review.map((x) => row(who, x)), { empty: 'All caught up' }) + group('Out for signature', out.map((x) => row(who, x))) + (drafts.length ? group('Drafts', drafts.map((x) => row(who, x))) : '') + group('Recently finished', done.map((x) => row(who, x))) });
  }

  // ---------- library ----------
  function canStart(who, form) { return F.isManager(who) ? (!form.pay || F.isOwner(who) || Boolean(store.settings().adminPay) || form.start !== 'manager') : form.start !== 'manager'; }
  function library(who) {
    const b = esc(who.base);
    const sections = GROUPS.map((g) => {
      const items = FORMS.filter((x) => x.group === g && canStart(who, x)).map((x) => `<div class="tdc-row" data-hr-find="${esc(`${x.title} ${x.about}`.toLowerCase())}"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${b}/new?form=${x.id}">${esc(x.title)}</a></p><p class="tdc-row-sub">${esc(x.about)}</p></div><div class="tdc-row-side">${x.file === 'confidential' ? '<span class="tdc-chip">Confidential</span>' : ''}</div></div>`);
      return items.length ? group(g, items) : '';
    }).join('');
    return page(who, { title: F.isManager(who) ? 'Forms' : 'Start a form', current: '/forms', help: 'Choose a form to start.', body: `<div class="tdc-find"><input type="search" id="hr-find" placeholder="Search forms…" aria-label="Search forms" autocomplete="off"></div>${sections}` });
  }
  function startPage(who, form, err, preset) {
    const b = esc(who.base); const me = mePerson(who); const mgr = F.isManager(who);
    let pick = '';
    if (!form.noPerson) {
      const list = store.people().filter((x) => !x.left || x.id === preset);
      const choose = mgr ? list.filter((x) => (form.start === 'manager' ? (F.isOwner(who) || x.user !== who.user) : form.start === 'staff' ? (!x.user || x.id === me.id) : true)) : [me];
      pick = mgr ? `<label>Who is it for?<select name="person" required><option value="">Choose…</option>${choose.sort((x, y) => x.name.localeCompare(y.name)).map((x) => `<option value="${x.id}"${x.id === preset || (!preset && form.start === 'staff' && x.id === me.id) ? ' selected' : ''}>${esc(x.name)}${x.kind === 'applicant' ? ' (applicant)' : ''}</option>`).join('')}</select></label><p class="tdc-hint">Not listed? <a href="${b}/people">Add the person first</a>.${form.start === 'staff' ? ' People with a login start this one themselves.' : ''}</p>` : `<input type="hidden" name="person" value="${me.id}">`;
    }
    let route = '';
    if (form.route) {
      const own = !mgr || form.start === 'staff';
      let opts = Object.keys(ROUTES).filter((r) => (own ? !who.roles.includes(r) : who.roles.includes(r)));
      if (!opts.length) opts = Object.keys(ROUTES);
      route = `<fieldset><legend>Who should receive it?</legend>${opts.map((r) => `<label class="hr-check"><input type="radio" name="route" value="${r}" required> <span>${r === 'owner' ? 'The owner' : 'The office manager'}</span></label>`).join('')}<p class="tdc-hint">In this app, only you and the person you choose can open it.</p></fieldset>`;
    }
    const steps = form.signers.map((s) => (s === 'person' ? 'the person' : 'the office')).join(', then ');
    return page(who, { title: form.title, help: form.about, status: err ? 400 : 200, body: `${err ? callout('alert', err) : ''}<form class="tdc-card tdc-form" method="post" action="${b}/new"><p>${esc(form.about)}</p><p class="tdc-hint">Signed by ${steps}.${form.file === 'confidential' ? ' Kept in the confidential file.' : ''}</p><input type="hidden" name="form" value="${form.id}">${pick}${route}<div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Start</button></div></form>` });
  }
  const callout = (st, text) => `<div class="tdc-callout${st === 'alert' ? ' tdc-msg-error' : ''}" data-status="${st}" role="status"><div>${esc(text)}</div></div>`;

  // ---------- one form ----------
  function fill(text, doc) {
    const all = { ...(doc.values.m || {}), ...(doc.values.e || {}) };
    return esc(text).replace(/\{([\w-]+)\}/g, (_, k) => {
      if (k === 'practice') return esc(doc.practice); if (k === 'name') return esc(doc.personName); if (k === 'today') return esc(day(doc.created.slice(0, 10)));
      const v = all[k]; if (!v || typeof v !== 'string') return '<span class="hr-blank">________</span>';
      return `<strong>${esc(/^\d{4}-\d{2}-\d{2}$/.test(v) ? day(v) : v)}</strong>`;
    });
  }
  function input(x, v) {
    const name = `${x.by}.${x.key}`; const need = x.req ? ' required' : ''; const star = x.req ? '' : ' <span class="tdc-hint">(optional)</span>'; const hint = x.hint ? `<span class="tdc-hint">${esc(x.hint)}</span>` : '';
    if (x.t === 'rows') {
      const have = v || [];
      return `<fieldset class="hr-rows"><legend>${esc(x.label)}</legend>${Array.from({ length: x.n }, (_, r) => `<div class="hr-rowset"${r > Math.max(0, have.length) ? ' data-extra' : ''}>${x.cols.map((c, i) => `<label>${esc(c)}<input type="text" name="${name}.${r}.${i}" value="${esc((have[r] || [])[i] || '')}" maxlength="1000"></label>`).join('')}</div>`).join('')}</fieldset>`;
    }
    if (x.type === 'check') return `<label class="hr-check"><input type="checkbox" name="${name}" value="yes"${v ? ' checked' : ''}${need}> <span>${esc(x.label)}</span></label>`;
    if (x.type === 'yesno') return `<fieldset><legend>${esc(x.label)}${star}</legend>${['Yes', 'No'].map((o) => `<label class="hr-check"><input type="radio" name="${name}" value="${o}"${v === o ? ' checked' : ''}${need}> <span>${o}</span></label>`).join('')}</fieldset>`;
    if (x.type === 'select') return `<label>${esc(x.label)}${star}${hint}<select name="${name}"${need}><option value="">Choose…</option>${x.opts.map((o) => `<option${v === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (x.type === 'area') return `<label>${esc(x.label)}${star}${hint}<textarea name="${name}" rows="4" maxlength="10000"${need}>${esc(v || '')}</textarea></label>`;
    return `<label>${esc(x.label)}${star}${hint}<input type="${x.type === 'date' ? 'date' : 'text'}" name="${name}" value="${esc(v || '')}" maxlength="${x.max || 500}" autocomplete="off"${need}></label>`;
  }
  function answer(x, v) {
    if (x.t === 'rows') return `<div class="hr-answer"><span class="hr-label">${esc(x.label)}</span>${v ? `<div class="tdc-table-wrap"><table class="tdc-table"><thead><tr>${x.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${v.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<span class="hr-none">Not filled in</span>'}</div>`;
    if (x.type === 'check') return `<p class="hr-tick">${v ? '☑' : '☐'} ${esc(x.label)}</p>`;
    return `<div class="hr-answer"><span class="hr-label">${esc(x.label)}</span>${v ? `<span class="hr-value">${esc(x.type === 'date' ? day(v) : v)}</span>` : '<span class="hr-none">Not filled in</span>'}</div>`;
  }
  /** The paper: wording, answers so far, and inputs for the phase being filled in (edit). */
  function paper(doc, edit) {
    const text = doc.def.body.filter((x) => x.t === 'p').map((x) => x.text).join(' ');
    const order = { m: 0, e: 1, d: 2 }; const now = { draft: 0, done: 3, void: 3 }[doc.status] ?? (doc.turn === 'person' ? 1 : 2);
    const out = [];
    for (const x of doc.def.body) {
      if (x.t === 'h') out.push({ h: `<h3>${esc(x.text)}</h3>` });
      else if (x.t === 'p') out.push({ c: `<p>${fill(x.text, doc)}</p>` });
      else if (x.t === 'ul') out.push({ c: `<ul>${x.items.map((i) => `<li>${fill(i, doc)}</li>`).join('')}</ul>` });
      else {
        const v = (doc.values[x.by] || {})[x.key];
        if (x.by === edit) out.push({ c: input(x, v) });
        else if (order[x.by] > now || (doc.status === 'void' && v === undefined)) continue;
        else if (x.by === 'm' && x.t === 'f' && v && text.includes(`{${x.key}}`)) continue; // already in the letter's text
        else out.push({ c: answer(x, v) });
      }
    }
    return out.filter((o, i) => o.c || (out[i + 1] && out[i + 1].c)).map((o) => o.c || o.h).join('\n'); // no heading without anything under it
  }
  const drawing = (s) => (s.strokes.length ? `<svg class="hr-sig" viewBox="0 0 600 160" role="img" aria-label="Drawn signature">${s.strokes.map((l) => `<polyline points="${l.map((q) => `${Number(q[0])},${Number(q[1])}`).join(' ')}"/>`).join('')}</svg>` : `<span class="hr-typed">${esc(s.name)}</span>`);
  function signatures(doc) {
    if (!doc.sigs.length) return '';
    return `<div class="hr-sigs">${doc.sigs.map((s) => (s.declined ? `<div class="hr-sigbox"><strong>${esc(s.name)} did not sign</strong><p>${esc(s.note)}</p><p class="tdc-hint">Recorded by ${esc(s.by)}, ${esc(stamp(s.at))}</p></div>`
      : `<div class="hr-sigbox">${drawing(s)}<p><strong>${esc(s.name)}</strong>${s.party === 'manager' ? ` for ${esc(doc.practice)}` : ''}</p><p class="tdc-hint">Signed ${esc(stamp(s.at))}, ${s.how === 'in person' ? `in person with ${esc(s.witnessName)}` : 'on their own login'}</p></div>`)).join('')}</div>`;
  }
  function sealLine(doc) {
    if (!doc.sigs.length) return '';
    return F.verify(doc, store) ? `<p class="hr-seal">✓ Unchanged since it was signed. Seal ${esc(doc.sigs[doc.sigs.length - 1].hash.slice(0, 16))}</p>` : callout('alert', 'This record no longer matches what was signed. Don’t rely on it: compare it with a backup copy.');
  }
  function docPage(who, doc, err, draftValues) {
    const b = esc(who.base); const a = F.actor(who, doc, store); const ph = a ? F.phaseNow(doc) : null;
    const view = draftValues && ph ? { ...doc, values: { ...doc.values, [ph]: draftValues } } : doc;
    const [st, words] = stateOf(doc); const manage = F.canManage(who, doc, store); const url = `${b}/doc/${doc.id}`;
    const signing = a && (a !== 'draft' || F.signsOnDraft(doc));
    const party = a === 'person' || a === 'in-person' ? doc.personName : who.name;
    const signBox = signing ? `<fieldset class="hr-sign"><legend>${a === 'in-person' ? `${esc(doc.personName)} signs here` : 'Sign'}</legend>
${a === 'in-person' ? `<p class="tdc-hint">${esc(doc.personName)} has no login, so they sign on this device while you’re with them. Don’t sign for them. Stay with the device: it is on your login.</p>` : ''}
<label class="hr-check"><input type="checkbox" name="consent" value="yes" required> <span>${esc(F.CONSENT)}</span></label>
<label>Type the full name: ${esc(party)}<input type="text" name="typed" required maxlength="120" autocomplete="off"></label>
<div class="hr-pad" data-pad><span class="hr-label">Draw the signature${a === 'in-person' ? '' : ' (optional: your typed name counts)'}</span><canvas width="600" height="160" aria-label="Draw the signature with a finger or mouse"></canvas><input type="hidden" name="strokes" value=""><button class="tdc-btn" type="button" data-pad-clear>Clear</button></div></fieldset>` : '';
    const buttons = a ? `<div class="tdc-btn-row hr-go">${signing ? `<button class="tdc-btn tdc-btn-primary" type="submit" formaction="${url}/sign">${a === 'draft' && doc.def.signers.length > 1 ? 'Sign and send' : 'Sign'}</button>` : `<button class="tdc-btn tdc-btn-primary" type="submit" formaction="${url}/send">${doc.def.signers[0] === 'person' ? 'Send to sign' : 'Send'}</button>`}${ph ? `<button class="tdc-btn" type="submit" formaction="${url}/save" formnovalidate>Save for later</button>` : ''}</div>` : '';
    const canAttach = doc.status !== 'void' && (manage || a === 'person') && doc.files.length < 10;
    const files = doc.files.length || canAttach ? `<section class="tdc-card"><h3>Attached files</h3>${doc.files.map((x) => `<p><a class="tdc-tap" href="${url}/file/${x.n}">File ${x.n} (${x.ext.toUpperCase()}, ${Math.max(1, Math.round(x.size / 1024))} KB)</a> <span class="tdc-hint">${esc(x.name)}, ${esc(short(x.at))}</span></p>`).join('') || '<p class="tdc-hint">None yet.</p>'}${canAttach ? `<label class="hr-attach">Attach a PDF, JPG or PNG (up to 15 MB)<input type="file" data-attach="${url}/file" accept="application/pdf,image/jpeg,image/png"></label><p class="tdc-hint" data-attach-msg role="status">${ph ? 'Save what you’ve typed first: the page reloads after a file is added.' : ''}</p>` : ''}</section>` : '';
    const office = [];
    if (manage && doc.status === 'open' && doc.turn === 'person' && doc.def.decline && !F.isPerson(who, doc, store)) office.push(`<details><summary>They would not sign</summary><form class="tdc-form" method="post" action="${url}/decline"><label>What happened<textarea name="note" required maxlength="1000" rows="2"></textarea></label><button class="tdc-btn" type="submit">Record it</button></form></details>`);
    if (manage && ['open', 'done'].includes(doc.status)) office.push(`<details><summary>Cancel this form</summary><form class="tdc-form" method="post" action="${url}/void"><p class="tdc-hint">It stays on file, marked cancelled. To correct a signed form, cancel it and start a new one.</p><label>Why<textarea name="note" required maxlength="500" rows="2"></textarea></label><button class="tdc-btn tdc-btn-danger" type="submit">Cancel this form</button></form></details>`);
    const mineUnsigned = doc.origin === 'person' && doc.createdBy === who.user && doc.status === 'open' && doc.turn === 'person' && !doc.sigs.length;
    if ((doc.status === 'draft' && manage) || mineUnsigned) office.push(`<details><summary>Delete this draft</summary><form method="post" action="${url}/delete"><button class="tdc-btn tdc-btn-danger" type="submit">Delete the draft</button></form></details>`);
    const history = `<details><summary>History</summary><ul class="hr-history">${doc.events.map((e) => `<li>${esc(stamp(e.at))}: ${esc(e.what)} (${esc(e.name)})${e.note ? `: ${esc(e.note)}` : ''}</li>`).join('')}</ul></details>`;
    const wait = !a && doc.status === 'open' ? callout('info', doc.turn === 'person' ? `Waiting for ${doc.personName} to sign.` : 'The office is reviewing this. You’ll see the answer here.') : '';
    const inner = `${paper(view, ph)}${signatures(doc)}`;
    return page(who, { title: doc.def.title, status: err ? 400 : 200,
      head: `<header class="tdc-pagehead"><h2>${esc(doc.def.title)}</h2><span class="tdc-count">${esc(doc.personName)}</span></header>`,
      body: `<div class="hr-bar"><span class="tdc-sbadge" data-status="${st}">${words}</span>${doc.def.file === 'confidential' ? '<span class="tdc-chip">Confidential</span>' : ''}${doc.route ? `<span class="tdc-chip">For ${ROUTES[doc.route]}</span>` : ''}<a class="tdc-btn" href="${url}/print">Print or save as PDF</a></div>
${err ? callout('alert', err) : ''}${wait}${a ? `<form class="tdc-card tdc-form hr-paper" method="post" action="${url}/save"><input type="hidden" name="rev" value="${doc.rev}">${inner}${signBox}${buttons}</form>` : `<article class="tdc-card hr-paper">${inner}</article>`}
${sealLine(doc)}${files}<section class="tdc-card hr-office">${office.join('')}${history}</section>` });
  }
  function lockedPage(who, doc) {
    return page(who, { title: doc.def.title, body: '<div class="tdc-card"><p class="tdc-hint"><span data-icon="lock"></span> This form shows pay.</p><button type="button" class="tdc-btn" data-tdc-unlock>Show owner numbers</button></div>' });
  }
  function printPage(who, doc) {
    const b = esc(who.base);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(doc.def.title)} · HR</title>
<link rel="stylesheet" href="/shared/tdc.css"><link rel="stylesheet" href="${b}/static/hr.css?v=${VERSION}"><script src="${b}/static/hr.js?v=${VERSION}" defer></script></head>
<body class="hr-print" data-module="hr"><div class="hr-printbar tdc-noprint"><button class="tdc-btn tdc-btn-primary" type="button" data-print>Print or save as PDF</button> <a class="tdc-btn" href="${b}/doc/${doc.id}">Back</a></div>
<article class="hr-paper hr-sheet"><header><p class="hr-practice">${esc(doc.practice)}</p><h1>${esc(doc.def.title)}</h1><p>${esc(doc.personName)} · ${esc(day(doc.created.slice(0, 10)))}${doc.def.file === 'confidential' ? ' · CONFIDENTIAL' : ''}${doc.status === 'void' ? ' · CANCELLED' : doc.status !== 'done' ? ' · NOT FINISHED' : ''}</p></header>
${paper(doc, null)}${signatures(doc)}${sealLine(doc)}<footer>Record ${doc.id}</footer></article></body></html>`;
  }

  // ---------- people ----------
  function mePerson(who) {
    const all = store.people(); let x = all.find((q) => q.user === who.user);
    if (x) return x;
    const same = all.filter((q) => !q.user && !q.left && q.kind === 'employee' && q.name.toLowerCase() === who.name.toLowerCase());
    x = same.length === 1 ? { ...same[0], user: who.user } : { id: store.newId(), name: who.name, title: '', user: who.user, kind: 'employee' };
    return store.savePerson(x);
  }
  function peoplePage(who, err) {
    const b = esc(who.base); const all = store.people().sort((x, y) => x.name.localeCompare(y.name));
    const r = (x) => `<div class="tdc-row"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${b}/people/${x.id}">${esc(x.name)}</a></p><p class="tdc-row-sub">${esc(x.title || (x.kind === 'applicant' ? 'Applicant' : 'No job title yet'))}${x.user ? '' : ' · signs in person'}</p></div></div>`;
    const team = all.filter((x) => x.kind === 'employee' && !x.left); const app = all.filter((x) => x.kind === 'applicant' && !x.left); const left = all.filter((x) => x.left);
    return page(who, { title: 'People', current: '/people', status: err ? 400 : 200, help: 'People with a Dashboard login are added the first time they open HR. Add applicants, temps and anyone else here.',
      body: `${err ? callout('alert', err) : ''}<form class="tdc-card tdc-form" method="post" action="${b}/people"><h3>Add a person</h3><label>Full name<input type="text" name="name" required maxlength="80"></label><label>Job title <span class="tdc-hint">(optional)</span><input type="text" name="title" maxlength="80"></label><label>They are<select name="kind"><option value="applicant">An applicant</option><option value="employee">An employee or temp</option></select></label><div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Add</button></div></form>
${group('Team', team.map(r))}${group('Applicants', app.map(r))}${left.length ? group('No longer here', left.map(r)) : ''}` });
  }
  function personPage(who, x, err) {
    const b = esc(who.base); const mine = visible(who).filter((q) => q.d.personId === x.id).sort(newest);
    const reg = mine.filter((q) => q.d.def.file === 'regular'); const conf = mine.filter((q) => q.d.def.file === 'confidential');
    const packet = FORMS.filter((q) => q.packet); const self = x.user === who.user;
    return page(who, { title: 'Personnel file', status: err ? 400 : 200, head: `<header class="tdc-pagehead"><h2>${esc(x.name)}</h2><span class="tdc-count">${esc(x.title || x.kind)}</span></header>`,
      body: `${err ? callout('alert', err) : ''}<div class="tdc-btn-row hr-bar"><a class="tdc-btn tdc-btn-primary" href="${b}/forms">Start a form</a></div>
${x.left || (self && !F.isOwner(who)) ? '' : `<details class="tdc-card"${mine.length ? '' : ' open'}><summary>Send the new hire packet</summary><form class="tdc-form" method="post" action="${b}/people/${x.id}/packet">${packet.map((q) => `<label class="hr-check"><input type="checkbox" name="form" value="${q.id}" checked> <span>${esc(q.title)}</span></label>`).join('')}<p class="tdc-hint">The office’s own version of each form. Form I-9, the W-4s and the state notices are under Official forms.</p><button class="tdc-btn tdc-btn-primary" type="submit">Send these forms</button></form></details>`}
${group('Personnel file', reg.map((q) => row(who, q, { showName: false })))}${group('Confidential file', conf.map((q) => row(who, q, { showName: false })), { empty: 'Nothing here. Medical papers and concerns are kept in this part.' })}
<details class="tdc-card"><summary>Edit this person</summary><form class="tdc-form" method="post" action="${b}/people/${x.id}"><label>Full name<input type="text" name="name" value="${esc(x.name)}" required maxlength="80"></label><label>Job title<input type="text" name="title" value="${esc(x.title || '')}" maxlength="80"></label><label>They are<select name="kind"><option value="applicant"${x.kind === 'applicant' ? ' selected' : ''}>An applicant</option><option value="employee"${x.kind === 'employee' ? ' selected' : ''}>An employee or temp</option></select></label><label class="hr-check"><input type="checkbox" name="left" value="yes"${x.left ? ' checked' : ''}> <span>No longer here (their file is kept)</span></label><div class="tdc-btn-row"><button class="tdc-btn" type="submit">Save</button></div></form></details>` });
  }
  const officialPage = (who) => page(who, { title: 'Official forms', current: '/official', help: 'Government forms and notices. Always use the current copy from the agency.', body: `<div class="tdc-list">${OFFICIAL.map((o) => `<div class="tdc-row"><div class="tdc-row-main"><p class="tdc-row-title"><a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${esc(o.title)} <span data-icon="external"></span></a></p><p class="tdc-row-sub">${esc(o.by)}. ${esc(o.note)}</p></div></div>`).join('')}</div>` });
  function settingsPage(who) {
    const on = Boolean(store.settings().adminPay);
    return page(who, { title: 'Settings', head: '<header class="tdc-pagehead"><h2><a class="tdc-back" href="/settings">‹ Settings</a><span data-icon="settings"></span><span class="tdc-settings-title">Settings</span><span class="tdc-settings-here">HR</span></h2><p class="tdc-help">Who can see what in HR. Owners only.</p></header>',
      body: `<h3 class="tdc-gh">Privacy</h3><section class="tdc-card"><div class="tdc-setrow"><div class="tdc-setrow-text"><span class="tdc-setrow-name">Office managers can see pay forms</span><span class="tdc-setrow-help">Offer letters, pay changes and other forms that show pay. Off: only owners and the person themself.</span></div><div class="tdc-setrow-ctl"><form method="post" action="${esc(who.base)}/settings"><input type="hidden" name="adminPay" value="${on ? 'off' : 'on'}"><button class="tdc-switch" type="submit" role="switch" aria-checked="${on}" aria-label="${on ? 'Turn off' : 'Turn on'} pay forms for office managers"><span></span></button></form></div></div></section>` });
  }

  // ---------- tiles (CONTRACT §5): counts and form names only, never a person ----------
  function tile(id, who) {
    const list = id === 'mine' ? waitingOnMe(who) : forDesk(who); const n = list.length;
    return { title: id === 'mine' ? 'My HR forms' : 'HR to review', value: String(n), label: id === 'mine' ? (n === 1 ? 'form to sign' : 'forms to sign') : (n === 1 ? 'form to review' : 'forms to review'), status: n ? 'warn' : 'ok',
      items: list.slice(0, 8).map((x) => ({ text: (x.d.def.file === 'confidential' ? 'Confidential form' : x.d.def.title).slice(0, 60), href: `/doc/${x.d.id}` })), link: id === 'mine' ? '/' : '/desk', updated: new Date().toISOString() };
  }

  // ---------- HTTP ----------
  const send = (res, status, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body); };
  const json = (res, status, o) => send(res, status, JSON.stringify(o), 'application/json; charset=utf-8');
  const show = (res, pg) => send(res, pg.status, pg.html);
  const go = (res, who, to) => send(res, 303, '', 'text/plain', { Location: `${to}` });
  const readBody = (req, limit) => new Promise((resolve, reject) => {
    const c = []; let n = 0; let over = false;
    req.on('data', (x) => { n += x.length; if (n > limit) { over = true; c.length = 0; } else if (!over) c.push(x); });
    req.on('end', () => (over ? reject(new F.Refused('That is too large.')) : resolve(Buffer.concat(c)))); req.on('error', reject);
  });
  const STATIC = { 'hr.js': 'text/javascript; charset=utf-8', 'hr.css': 'text/css; charset=utf-8' };

  async function handle(req, res, who) {
    const url = new URL(req.url, 'http://module'); const p = url.pathname; const get = req.method === 'GET'; const post = req.method === 'POST';
    const off = officeFromHeaders(req); if (off.tz && off.tz !== process.env.TZ) process.env.TZ = off.tz;
    if (p === '/manifest.json' && get) return json(res, 200, MANIFEST);
    if (!hasRole(who, ALL)) return send(res, 403, 'Not allowed', 'text/plain');
    const st = p.match(/^\/static\/([a-z.]+)$/);
    if (st && get && STATIC[st[1]]) return send(res, 200, fs.readFileSync(path.join(__dirname, '..', 'public', st[1])), STATIC[st[1]], { 'Cache-Control': 'public, max-age=300' });
    const t = p.match(/^\/tiles\/(mine|desk)$/);
    if (t && get) return t[1] === 'desk' && !F.isManager(who) ? json(res, 403, { error: 'Not allowed' }) : json(res, 200, tile(t[1], who));
    if (!get && !post) return send(res, 405, 'Not allowed', 'text/plain');

    const me = mePerson(who); const mgr = F.isManager(who);
    const deny = () => show(res, message(who, 'Not found', 'That page isn’t here, or it isn’t yours to open.', 404));
    const file = p.match(/^\/doc\/([a-f0-9]{20})\/file$/);
    const body = post && !file ? new URLSearchParams((await readBody(req, 1024 * 1024)).toString('utf8')) : null;

    if (p === '/' && get) return show(res, home(who));
    if (p === '/desk' && get) return mgr ? show(res, desk(who)) : deny();
    if (p === '/forms' && get) return show(res, library(who));
    if (p === '/official' && get) return mgr ? show(res, officialPage(who)) : deny();
    if (p === '/settings') {
      if (!F.isOwner(who)) return deny();
      if (post) { store.saveSettings({ ...store.settings(), adminPay: body.get('adminPay') === 'on' }); log({ time: new Date().toISOString(), event: 'setting', name: 'adminPay', user: who.user }); return go(res, who, '/settings'); }
      return show(res, settingsPage(who));
    }
    if (p === '/new') {
      const form = getForm(get ? url.searchParams.get('form') : body.get('form'));
      if (!form || !canStart(who, form)) return deny();
      if (get) return show(res, startPage(who, form));
      try {
        const doc = F.create({ store, who, formId: form.id, personId: form.noPerson ? null : (mgr ? body.get('person') : me.id), practice: office(), route: body.get('route') });
        return go(res, who, `/doc/${doc.id}`);
      } catch (e) { if (e instanceof F.Refused) return show(res, startPage(who, form, e.message, body.get('person'))); throw e; }
    }
    if (p.startsWith('/people')) {
      if (!mgr) return deny();
      const clean = (k) => String(body.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (p === '/people') {
        if (get) return show(res, peoplePage(who));
        if (clean('name').length < 2) return show(res, peoplePage(who, 'Type the person’s full name.'));
        const x = store.savePerson({ id: store.newId(), name: clean('name'), title: clean('title'), user: null, kind: body.get('kind') === 'employee' ? 'employee' : 'applicant' });
        return go(res, who, `/people/${x.id}`);
      }
      const m = p.match(/^\/people\/([a-f0-9]{20})(\/packet)?$/); const x = m && store.person(m[1]); if (!x) return deny();
      if (get && !m[2]) return show(res, personPage(who, x));
      if (post && m[2]) {
        const pick = body.getAll('form').filter((id) => { const q = getForm(id); return q && q.packet; });
        if (!pick.length) return show(res, personPage(who, x, 'Tick at least one form.'));
        try {
          for (const formId of pick) {
            const doc = F.create({ store, who, formId, personId: x.id, practice: office() });
            if (doc.status === 'draft') F.send({ store, who, doc, body: new URLSearchParams() });
          }
        } catch (e) { if (e instanceof F.Refused) return show(res, personPage(who, x, e.message)); throw e; }
        return go(res, who, `/people/${x.id}`);
      }
      if (post) {
        if (clean('name').length < 2) return show(res, personPage(who, x, 'Type the person’s full name.'));
        store.savePerson({ ...x, name: clean('name'), title: clean('title'), kind: body.get('kind') === 'employee' ? 'employee' : 'applicant', left: Boolean(body.get('left')) });
        return go(res, who, `/people/${x.id}`);
      }
    }
    const m = p.match(/^\/doc\/([a-f0-9]{20})(?:\/([a-z]+)(?:\/(\d{1,2}))?)?$/);
    if (m) {
      const doc = store.doc(m[1]); const a = doc && F.access(who, doc, store); if (!a) return deny();
      if (a === 'locked') return post ? show(res, lockedPage(who, doc)) : show(res, lockedPage(who, doc));
      const act = m[2];
      if (get && !act) return show(res, docPage(who, doc));
      if (get && act === 'print') return send(res, 200, printPage(who, doc));
      if (get && act === 'file' && m[3]) {
        const f = doc.files.find((x) => x.n === Number(m[3])); if (!f) return deny();
        return send(res, 200, store.readFile(doc.id, f.n), f.type, { 'Content-Disposition': `attachment; filename="hr-${doc.id.slice(0, 6)}-${f.n}.${f.ext}"` });
      }
      if (post && act === 'file' && !m[3]) {
        try { F.attach({ store, who, doc, buf: await readBody(req, 15 * 1024 * 1024) }); return json(res, 200, { ok: true }); } catch (e) { if (e instanceof F.Refused) return json(res, 400, { ok: false, message: e.message }); throw e; }
      }
      if (post) {
        const note = body.get('note');
        const run = { save: () => F.save({ store, who, doc, body }), send: () => F.send({ store, who, doc, body }), sign: () => F.sign({ store, who, doc, body }), decline: () => F.decline({ store, who, doc, note }), void: () => F.voidDoc({ store, who, doc, note }), delete: () => F.removeDraft({ store, who, doc }) }[act];
        if (!run) return deny();
        try { run(); } catch (e) {
          if (!(e instanceof F.Refused)) throw e;
          const fresh = store.doc(doc.id); const ph = F.phaseNow(fresh); let typed = null; // keep what they typed
          if (ph && ['save', 'send', 'sign'].includes(act)) typed = echo(fresh, ph, body);
          return show(res, docPage(who, fresh, e.message, typed));
        }
        return go(res, who, act === 'delete' ? '/' : `/doc/${doc.id}`);
      }
    }
    return deny();
  }
  function echo(doc, ph, body) {
    const out = {};
    for (const x of fieldsOf(doc.def, ph)) {
      if (x.t === 'rows') { const t = Array.from({ length: x.n }, (_, r) => x.cols.map((_c, c) => String(body.get(`${ph}.${x.key}.${r}.${c}`) || ''))); if (t.some((r) => r.some(Boolean))) out[x.key] = t; } else { const v = body.get(`${ph}.${x.key}`); if (v) out[x.key] = v; }
    }
    return out;
  }

  const server = http.createServer((req, res) => {
    const t0 = Date.now(); let user = '-';
    // CONTRACT §8: one line per request; no query strings, bodies or names. Form ids are left out too.
    res.on('finish', () => log({ time: new Date().toISOString(), user, method: req.method, path: req.url.split('?')[0].replace(/[a-f0-9]{20}/g, ':id'), status: res.statusCode, ms: Date.now() - t0 }));
    if (req.url === '/health' && req.method === 'GET') return json(res, 200, { ok: true, version: VERSION, contract: 1 });
    const s = getSecret(); const who = s && s.length >= 64 ? verifyTdcRequest(s, req, Date.now(), { withUnlock: true }) : null;
    if (!who || !who.user) { req.resume(); return send(res, 401, 'Unauthorized', 'text/plain'); }
    user = who.user;
    handle(req, res, who).catch((err) => {
      if (err instanceof F.Refused && !res.headersSent) { show(res, message(who, 'Not saved', err.message)); return; }
      log({ time: new Date().toISOString(), event: 'error', message: err.message });
      if (!res.headersSent) send(res, 500, 'Something went wrong. Nothing was signed. Please go back and try again.', 'text/plain'); else res.destroy();
    });
    return undefined;
  });
  return { server, listen: (...a) => server.listen(...a), close: (cb) => { server.close(cb); server.closeAllConnections(); } };
}
module.exports = { createApp, MANIFEST, VERSION };
