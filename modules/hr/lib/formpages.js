'use strict';
// The forms side of HR: library, one form, signing, printing, PDF copies, required forms, sending.
// flow.js decides who may do what; this file draws the pages. `who` is the signed-in person for one
// request, with .b (base path), .me (their record or null), .page() (sends a page) and .record() (history).
const F = require('./flow'); const R = require('./required'); const K = require('./packets'); const D = require('./dates'); const { makePdf } = require('./pdf'); const { makeZip } = require('./zip');
const { FORMS, GROUPS, OFFICIAL, getForm, fieldsOf, ownerOnly } = require('./forms');
const VERSION = require('../package.json').version;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (s) => D.show(s, { month: 'long', day: 'numeric', year: 'numeric' });
const ROUTES = { owner: 'the owner', admin: 'the office manager' };
const isDay = D.isDay;

const { clean } = require('./archive');
function createForms({ store, archive, practice = () => '', log = () => {} }) {
  let tz = process.env.TZ || 'America/Los_Angeles'; let base = '';
  const office = () => practice() || 'the office';
  /** The office's own calendar day for a moment in time, not the UTC one. */
  const ymd = (iso) => D.today(tz, iso ? new Date(iso) : new Date());
  const stamp = (iso) => D.stamp(iso, tz); const short = (iso) => D.show(ymd(iso));
  const page = (who, o) => who.page(o); const here = () => (store.settings().law || {}).state || '';
  const callout = (st, text) => `<div class="tdc-callout${st === 'alert' ? ' tdc-msg-error hr-err' : ''}" data-status="${st}" role="status"><div>${esc(text)}</div></div>`;

  // ---------- lists ----------
  const visible = (who) => store.docs().map((d) => ({ d, a: F.access(who, d, store) })).filter((x) => x.a);
  const newest = (a, b) => (a.d.created < b.d.created ? 1 : -1);
  const waitingOnMe = (who) => visible(who).filter((x) => x.a === 'full' && x.d.status === 'open' && x.d.turn === 'person' && F.isPerson(who, x.d, store)).sort(newest);
  const forDesk = (who) => visible(who).filter((x) => x.d.status === 'open' && x.d.turn !== 'person' && F.isManager(who) && (F.isOwner(who) || !F.isPerson(who, x.d, store))).sort(newest);

  function stateOf(d) {
    if (d.status === 'draft') return ['new', 'Draft'];
    if (d.status === 'void') return ['new', 'Cancelled'];
    if (d.status === 'done') return ['ok', d.sigs.some((s) => s.declined) ? 'Done, not signed' : 'Signed'];
    if (d.turn === 'paper') return ['warn', 'Waiting for paper copy'];
    return d.turn === 'person' ? ['warn', 'Waiting for signature'] : ['info', 'Office to review'];
  }
  /** What the office still has to do on a form: give an answer, fill something in, or only sign. */
  const officeStep = (d) => (d.def.body.some((x) => x.by === 'd' && x.key === 'decision') ? ['Needs your answer', 'Answer it and sign for the office', 'Answer and sign'] : d.def.body.some((x) => x.by === 'd') ? ['Needs you to finish it', 'Fill in the office part, then sign for the office', 'Finish and sign'] : ['Needs your signature', 'Read it, then sign for the office', 'Sign for the office']);
  function row(who, { d, a }, { showName = true } = {}) {
    let [st, words] = stateOf(d); if (d.status === 'open' && !['person', 'paper'].includes(d.turn) && F.canManage(who, d, store)) { st = 'warn'; [words] = officeStep(d); }
    const conf = d.def.file === 'confidential' && !d.def.medical ? '<span class="tdc-chip">Confidential</span>' : '';
    const pay = d.def.pay ? '<span class="tdc-chip">Pay</span>' : d.def.medical ? '<span class="tdc-chip">Medical</span>' : '';
    return `<div class="tdc-row" data-status="${st}"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${who.b}/doc/${d.id}">${esc(d.def.title)}</a></p>
<div class="tdc-row-chips">${showName ? `<span>${esc(d.personName)}</span>` : ''}<span class="tdc-chip" data-status="${st}">${words}</span>${conf}${pay}${a === 'locked' ? '<span class="tdc-chip">Locked</span>' : ''}</div></div>
<div class="tdc-row-side">${short(d.doneAt || d.created)}</div></div>`;
  }
  const group = (title, items, opts = {}) => `<section class="hr-group"><h3 class="tdc-gh">${esc(title)} <span class="tdc-gcount">${items.length}</span></h3><div class="tdc-list">${items.join('') || `<div class="tdc-empty"><p>${esc(opts.empty || 'Nothing here')}</p></div>`}</div></section>`;

  const bar = (n, of) => `<progress class="hr-bar-meter" value="${n}" max="${of || 1}" aria-label="${n} of ${of} done"></progress>`;
  function desk(who) {
    const v = visible(who).filter((x) => F.isManager(who)).sort(newest);
    const review = forDesk(who); const out = v.filter((x) => x.d.status === 'open' && x.d.turn === 'person' && !F.isPerson(who, x.d, store)); const drafts = v.filter((x) => x.d.status === 'draft');
    const done = v.filter((x) => x.d.status === 'done').sort((a, b) => (a.d.doneAt < b.d.doneAt ? 1 : -1)).slice(0, 20);
    return page(who, { title: 'To review', current: '/desk', help: 'Requests waiting for the office, certificates to check, forms out for signature, and your drafts.',
      body: who.toCheck() + group('Waiting for you', deskRows(who, '/desk'), { empty: 'All caught up' }) + group('Out for signature', out.map((x) => row(who, x))) + (drafts.length ? group('Drafts', drafts.map((x) => row(who, x))) : '') + group('Recently finished', done.map((x) => row(who, x))) });
  }

  // ---------- library ----------
  function canStart(who, form) { return F.isManager(who) ? (!ownerOnly(form) || F.isOwner(who) || (form.start !== 'manager' && Boolean(who.me))) : form.start !== 'manager'; }
  const tag = (x) => (x.medical ? '<span class="tdc-chip">Medical</span>' : x.pay ? '<span class="tdc-chip">Pay</span>' : x.file === 'confidential' ? '<span class="tdc-chip">Confidential</span>' : '');
  /** self: someone's own list, also for the owner and office manager: only what a person starts for themselves. */
  function library(who, self) {
    const b = who.b; const mgr = !self && F.isManager(who);
    const order = mgr ? GROUPS : ['During employment', 'Safety and concerns', 'Leave and accommodation', ...GROUPS.filter((g) => !['During employment', 'Safety and concerns', 'Leave and accommodation'].includes(g))]; // what staff use most comes first
    const sections = order.map((g) => {
      const items = FORMS.filter((x) => x.group === g && (self ? x.start !== 'manager' : canStart(who, x))).map((x) => `<div class="tdc-row" data-hr-row="form" data-hr-find="${esc(`${x.title} ${x.about}`.toLowerCase())}"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${b}/new?form=${x.id}${self && who.me && F.isManager(who) ? `&amp;person=${who.me.id}` : ''}">${esc(x.title)}</a></p><p class="tdc-row-sub">${esc(x.about)}</p></div><div class="tdc-row-act hr-over">${tag(x)}${mgr && R.canPush(x) && (F.isOwner(who) || !ownerOnly(x)) ? `<a class="tdc-btn" href="${b}/send?form=${x.id}">Send to several</a>` : ''}${mgr ? `<a class="tdc-btn" href="${b}/blank/${x.id}">Print blank</a>` : ''}</div></div>`);
      return items.length ? group(g, items) : '';
    }).join('');
    return page(who, { title: mgr ? 'Forms' : 'Start a form', current: '/forms', side: self ? 'me' : 'admin', help: 'Choose a form to start.', body: `<div class="tdc-find"><input type="search" id="hr-find" placeholder="Search forms…" aria-label="Search forms" autocomplete="off"></div>${mgr ? `<div class="tdc-btn-row hr-bar"><a class="tdc-btn" href="${b}/send">Send forms to people</a><a class="tdc-btn" href="${b}/official">Official forms</a></div>` : ''}${mgr && F.isOwner(who) && here() && here() !== 'OR' ? callout('warn', 'These forms were written for Oregon. Law updates suggests wording for your state: go through those before using the forms.') : ''}${sections}<div id="hr-none" hidden><div class="tdc-empty"><p>No form matches</p></div></div>` });
  }
  function startPage(who, form, err, preset) {
    const b = who.b; const me = who.me; const mgr = F.isManager(who); const only = ownerOnly(form) && !F.isOwner(who); // an office manager's own
    let pick = '';
    if (!form.noPerson) {
      const list = store.people().filter((x) => !x.left || x.id === preset);
      const choose = only ? [me] : mgr ? list.filter((x) => (form.start === 'manager' ? (F.isOwner(who) || x.user !== who.user) : form.start === 'staff' ? (!x.user || x.id === (me || {}).id) : true)) : [me];
      pick = mgr ? `<label>Who is it for?<select name="person" required><option value="">Choose…</option>${choose.sort((x, y) => x.name.localeCompare(y.name)).map((x) => `<option value="${x.id}"${x.id === preset || (!preset && form.start === 'staff' && x.id === (me || {}).id) ? ' selected' : ''}>${esc(x.name)}${x.kind === 'applicant' ? ' (applicant)' : ''}</option>`).join('')}</select></label><p class="tdc-hint">Not listed? <a href="${b}/person/new">Add the person first</a>.${form.start === 'staff' ? ' People with a login start this one themselves.' : ''}</p>` : `<input type="hidden" name="person" value="${me.id}">`;
    }
    let route = '';
    if (form.route) {
      const own = !mgr || form.start === 'staff';
      let opts = Object.keys(ROUTES).filter((r) => (own ? !who.roles.includes(r) : who.roles.includes(r)));
      if (!opts.length) opts = Object.keys(ROUTES);
      route = `<fieldset><legend>Who should receive it?</legend>${opts.map((r) => `<label class="hr-check"><input type="radio" name="route" value="${r}" required> <span>${r === 'owner' ? 'The owner' : 'The office manager'}</span></label>`).join('')}<p class="tdc-hint">In this app, only you and the person you choose can open it.</p></fieldset>`;
    }
    const steps = form.signers.map((s) => (s === 'person' ? 'the person' : 'the office')).join(', then ');
    return page(who, { title: form.title, help: form.about, status: err ? 400 : 200, body: `${err ? callout('alert', err) : ''}<form class="tdc-card tdc-form" method="post" action="${b}/new"><p>${esc(form.about)}</p><p class="tdc-hint">Signed by ${steps}.${form.medical ? ' Kept in the medical part, which only the owner can open.' : form.pay ? ' Only the owner and the person can open it.' : form.file === 'confidential' ? ' Kept in the confidential file.' : ''}</p><input type="hidden" name="form" value="${form.id}">${pick}${route}<div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Start</button>${mgr && !only && R.readyToSend(form) ? '<button class="tdc-btn" type="submit" name="paper" value="yes">Already signed on paper</button>' : ''}</div></form>` });
  }
  
  // ---------- one form ----------
  function fill(text, doc) {
    const all = { ...(doc.values.m || {}), ...(doc.values.e || {}) };
    return esc(text).replace(/\{([\w-]+)\}/g, (_, k) => {
      if (k === 'practice') return esc(doc.practice); if (k === 'name') return esc(doc.personName); if (k === 'today') return esc(day(ymd(doc.created)));
      const v = all[k]; if (doc.def.policy) return `{${k}}`; if (!v || typeof v !== 'string') return '<span class="hr-blank">________</span>';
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
  const line = (x) => {
    if (x.t === 'rows') return `<div class="hr-answer"><span class="hr-label">${esc(x.label)}</span><table class="tdc-table hr-blanktable"><thead><tr>${x.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${'<tr>'.concat('<td>&nbsp;</td>'.repeat(x.cols.length), '</tr>').repeat(x.n)}</tbody></table></div>`;
    if (x.type === 'check') return `<p class="hr-tick">☐ ${esc(x.label)}</p>`;
    if (x.type === 'select' || x.type === 'yesno') return `<div class="hr-answer"><span class="hr-label">${esc(x.label)}</span><span>${(x.opts || ['Yes', 'No']).map((o) => `<span class="hr-opt">☐ ${esc(o)}</span>`).join(' ')}</span></div>`;
    return `<div class="hr-answer"><span class="hr-label">${esc(x.label)}</span>${'<span class="hr-line"></span>'.repeat(x.type === 'area' ? 3 : 1)}</div>`;
  };
  const onPaper = (doc) => doc.turn === 'paper' || doc.sigs.some((s) => s.party === 'paper');
  /** blank: answers that aren't there yet become lines to write on. */
  function paper(doc, edit, blank) {
    const text = doc.def.body.filter((x) => x.t === 'p').map((x) => x.text).join(' ');
    const order = { m: 0, e: 1, d: 2 }; const now = { draft: 0, done: 3, void: 3 }[doc.status] ?? (doc.turn === 'person' ? 1 : 2);
    const out = [];
    for (const x of doc.def.body) {
      if (x.t === 'h') out.push({ h: `<h3>${esc(x.text)}</h3>` });
      else if (x.t === 'p') out.push({ c: `<p>${fill(x.text, doc)}</p>` });
      else if (x.t === 'doc') out.push({ c: `<p><a class="tdc-btn tdc-btn-primary" href="${base}/policies/${x.policy}/file/${x.n}" target="_blank" rel="noopener">Open and read it (PDF)</a></p>` });
      else if (x.t === 'ul') out.push({ c: `<ul>${x.items.map((i) => `<li>${fill(i, doc)}</li>`).join('')}</ul>` });
      else {
        const v = (doc.values[x.by] || {})[x.key];
        if (x.by === edit) out.push({ c: input(x, v) });
        else if (blank && order[x.by] >= now && v === undefined) out.push({ c: line(x) });
        else if (onPaper(doc) && x.by !== 'm' && v === undefined) continue; // on the attached scan
        else if (order[x.by] > now || (doc.status === 'void' && v === undefined)) continue;
        else if (x.by === 'm' && x.t === 'f' && v && text.includes(`{${x.key}}`)) continue; // already in the letter's text
        else out.push({ c: answer(x, v) });
      }
    }
    return out.filter((o, i) => o.c || (out[i + 1] && out[i + 1].c)).map((o) => o.c || o.h).join('\n'); // no heading without anything under it
  }
  function blankSigs(doc) {
    return `<div class="hr-sigs">${doc.def.signers.slice(doc.step || 0).map((s) => `<div class="hr-sigbox"><span class="hr-line hr-signline"></span><p>${s === 'person' ? `Signature${doc.personId ? ` of ${esc(doc.personName)}` : ''}` : `For ${esc(doc.practice)}`}</p><span class="hr-line"></span><p>Printed name and date</p></div>`).join('')}</div>`;
  }
  const drawing = (s) => (s.strokes.length ? `<svg class="hr-sig" viewBox="0 0 600 160" role="img" aria-label="Drawn signature">${s.strokes.map((l) => `<polyline points="${l.map((q) => `${Number(q[0])},${Number(q[1])}`).join(' ')}"/>`).join('')}</svg>` : `<span class="hr-typed">${esc(s.name)}</span>`);
  function signatures(doc) {
    if (!doc.sigs.length) return '';
    return `<div class="hr-sigs">${doc.sigs.map((s) => (s.declined ? `<div class="hr-sigbox"><strong>${esc(s.name)} did not sign</strong><p>${esc(s.note)}</p><p class="tdc-hint">Recorded by ${esc(s.by)}, ${esc(stamp(s.at))}</p></div>`
      : s.party === 'paper' ? `<div class="hr-sigbox"><strong>Signed on paper ${esc(day(s.signedOn))}</strong><p>The signatures are on the attached scan.</p><p class="tdc-hint">Checked and filed by ${esc(s.by)}, ${esc(stamp(s.at))}</p></div>` : `<div class="hr-sigbox">${drawing(s)}<p><strong>${esc(s.name)}</strong>${s.party === 'manager' ? ` for ${esc(doc.practice)}` : ''}</p><p class="tdc-hint">Signed ${esc(stamp(s.at))}, ${s.how === 'in person' ? `in person with ${esc(s.witnessName)}` : 'on their own login'}</p></div>`)).join('')}</div>`;
  }
  function sealLine(doc) {
    if (!doc.sigs.length) return '';
    return F.verify(doc, store) ? `<p class="hr-seal">✓ Unchanged since it was signed. Seal ${esc(doc.sigs[doc.sigs.length - 1].hash.slice(0, 16))}</p>` : callout('alert', 'This record no longer matches what was signed. Don’t rely on it: compare it with a backup copy.');
  }
  function docPage(who, doc, err, draftValues) {
    const b = who.b; const a = F.actor(who, doc, store); const ph = a ? F.phaseNow(doc) : null;
    const view = draftValues && ph ? { ...doc, values: { ...doc.values, [ph]: draftValues } } : doc;
    const [st, words] = a === 'manager' ? ['warn', officeStep(doc)[0]] : stateOf(doc); const manage = F.canManage(who, doc, store); const url = `${b}/doc/${doc.id}`;
    const signing = a && a !== 'paper' && (a !== 'draft' || F.signsOnDraft(doc));
    const party = a === 'person' || a === 'in-person' ? doc.personName : who.name;
    const pk = doc.packet && ['person', 'in-person'].includes(a) ? K.progress(store.docs(), doc.personId).find((q) => q.run === doc.packet.run) : null; // where they are in the packet
    const pkLine = pk && pk.total > 1 ? `<div class="hr-packet"><p><strong>${esc(pk.name)}</strong> <span>${pk.done + 1} of ${pk.total}</span></p>${bar(pk.done, pk.total)}</div>` : '';
    const tap = signing && (a === 'manager' || a === 'draft');
    const signBox = tap ? `<div class="hr-tapsign"${a === 'manager' ? ' id="office"' : ''}><input type="hidden" name="tap" value="yes"><p>Your signature: <strong>${esc(who.name)}</strong> for ${esc(doc.practice)}. Pressing the button signs it.</p></div>` : signing ? `<fieldset class="hr-sign"${a === 'manager' ? ' id="office"' : ''}><legend>${a === 'in-person' ? `${esc(doc.personName)} signs here` : a === 'manager' ? `Sign for ${esc(doc.practice)}` : 'Sign'}</legend>
${a === 'in-person' ? `<p class="tdc-hint">${esc(doc.personName)} has no login, so they sign on this device while you’re with them. Don’t sign for them. Stay with the device: it is on your login.</p>` : ''}
<label class="hr-check"><input type="checkbox" name="consent" value="yes" required> <span>${esc(F.CONSENT)}</span></label>
<label>Type the full name: ${esc(party)}<input type="text" name="typed" required maxlength="120" autocomplete="off"></label>
<div class="hr-pad" data-pad><span class="hr-label">Draw the signature${a === 'in-person' ? '' : ' (optional: your typed name counts)'}</span><canvas width="600" height="160" aria-label="Draw the signature with a finger or mouse"></canvas><input type="hidden" name="strokes" value=""><button class="tdc-btn" type="button" data-pad-clear>Clear</button></div></fieldset>` : '';
    const added = doc.files.length > (doc.paperFrom || 0);
    const paperBox = a === 'paper' ? `<fieldset class="hr-sign"><legend>Signed on paper</legend><ol class="hr-steps"><li><a href="${url}/print">Print the form</a> and have it signed.</li><li>${added ? 'Scan attached.' : 'Scan it (all pages) and attach it under “Attached files” below.'}</li><li>File it here. Keep the paper too if you like.</li></ol><label>Date on the paper<input type="date" name="signedOn" required></label><label class="hr-check"><input type="checkbox" name="checked" value="yes" required> <span>I checked the scan: every page is there, it can be read, and it is signed.</span></label><div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit" formaction="${url}/filepaper"${added ? '' : ' disabled'}>File the signed copy</button><button class="tdc-btn" type="submit" formaction="${url}/onscreen" formnovalidate>Sign on screen instead</button></div></fieldset>` : '';
    const buttons = a && a !== 'paper' ? `<div class="tdc-btn-row hr-go">${signing ? `<button class="tdc-btn tdc-btn-primary" type="submit" formaction="${url}/sign">${a === 'draft' && doc.def.signers.length > 1 ? 'Sign and send' : a === 'manager' ? officeStep(doc)[2] : pk && pk.left.length > 1 ? 'Sign and go to the next' : 'Sign'}</button>` : `<button class="tdc-btn tdc-btn-primary" type="submit" formaction="${url}/send">${doc.def.signers[0] === 'person' ? 'Send to sign' : 'Send'}</button>`}${ph ? `<button class="tdc-btn" type="submit" formaction="${url}/save" formnovalidate>Save for later</button>` : ''}</div>` : '';
    const canAttach = doc.status !== 'void' && (manage || a === 'person') && doc.files.length < 10;
    const files = doc.files.length || canAttach ? `<section class="tdc-card"><h3>Attached files</h3>${doc.files.map((x) => `<p><a class="tdc-tap" href="${url}/file/${x.n}">File ${x.n} (${x.ext.toUpperCase()}, ${Math.max(1, Math.round(x.size / 1024))} KB)</a> <span class="tdc-hint">${esc(x.name)}, ${esc(short(x.at))}</span></p>`).join('') || '<p class="tdc-hint">None yet.</p>'}${canAttach ? `<label class="hr-attach"><span class="tdc-btn">Attach a photo, scan or PDF</span><input class="tdc-visually-hidden" type="file" data-hr-upload="${url}/file" accept="image/*,application/pdf"></label><p class="tdc-hint" data-hr-msg role="status">${ph ? 'Save what you’ve typed first: the page reloads after a file is added. Up to 10 MB each.' : ''}</p>` : ''}</section>` : '';
    const office = [];
    if (manage && doc.status === 'open' && doc.turn === 'person' && doc.def.decline && !F.isPerson(who, doc, store)) office.push(`<details><summary>They would not sign</summary><form class="tdc-form" method="post" action="${url}/decline"><label>What happened<textarea name="note" required maxlength="1000" rows="2"></textarea></label><button class="tdc-btn" type="submit">Record it</button></form></details>`);
    if (manage && doc.status === 'open' && doc.turn === 'person') office.push(`<details><summary>Sign on paper instead</summary><form method="post" action="${url}/onpaper"><p class="tdc-hint">Print it, have it signed, then attach the scan.</p><button class="tdc-btn" type="submit">Use paper</button></form></details>`);
    const takeBack = manage && doc.origin === 'manager' && doc.status === 'open' && ['person', 'paper'].includes(doc.turn) && !doc.sigs.length && !doc.files.length;
    if (takeBack) office.push(`<details><summary>Take it back</summary><form method="post" action="${url}/delete"><p class="tdc-hint">Nobody has signed it yet, so it can be removed as if it was never sent.</p><button class="tdc-btn tdc-btn-danger" type="submit">Take it back</button></form></details>`);
    if (manage && !takeBack && ['open', 'done'].includes(doc.status)) office.push(`<details><summary>Cancel this form</summary><form class="tdc-form" method="post" action="${url}/void"><p class="tdc-hint">It stays on file, marked cancelled. To correct a signed form, cancel it and start a new one.</p><label>Why<textarea name="note" required maxlength="500" rows="2"></textarea></label><button class="tdc-btn tdc-btn-danger" type="submit">Cancel this form</button></form></details>`);
    const mineUnsigned = doc.origin === 'person' && doc.createdBy === who.user && doc.status === 'open' && doc.turn === 'person' && !doc.sigs.length;
    if ((doc.status === 'draft' && manage) || mineUnsigned) office.push(`<details><summary>Delete this draft</summary><form method="post" action="${url}/delete"><button class="tdc-btn tdc-btn-danger" type="submit">Delete the draft</button></form></details>`);
    const history = `<details><summary>History</summary><ul class="hr-history">${doc.events.map((e) => `<li>${esc(stamp(e.at))}: ${esc(e.what)} (${esc(e.name)})${e.note ? `: ${esc(e.note)}` : ''}</li>`).join('')}</ul></details>`;
    const wait = !a && doc.status === 'open' ? callout('info', doc.turn === 'person' ? `Waiting for ${doc.personName} to sign.` : doc.turn === 'paper' ? 'You’re signing this one on paper. The office will add the signed copy here.' : 'The office is reviewing this. You’ll see the answer here.') : '';
    const own = a === 'manager' && F.isPerson(who, doc, store); const last = doc.sigs[doc.sigs.length - 1]; // the review is this page: say so, and lead there
    const yourTurn = a === 'manager' ? `<div class="tdc-callout hr-turn" data-status="warn" role="status"><div><strong>${officeStep(doc)[1]}.</strong> ${last ? `${own ? 'You' : esc(last.name)} signed ${esc(short(last.at))}. ` : ''}${own ? 'This is your own form, so you also sign it for the office. ' : ''}Then it’s finished.</div><a class="tdc-btn tdc-btn-primary" href="#office">Go to that part</a></div>` : '';
    const inner = `${paper(view, ph)}${signatures(doc)}`;
    return page(who, { title: doc.def.title, status: err ? 400 : 200, side: F.isPerson(who, doc, store) && a !== 'manager' ? 'me' : 'admin',
      head: `<header class="tdc-pagehead"><h2>${esc(doc.def.title)}</h2><span class="tdc-count">${esc(doc.personName)}</span></header>`,
      body: `<div class="hr-bar"><span class="tdc-sbadge" data-status="${st}">${words}</span>${tag(doc.def)}${doc.route ? `<span class="tdc-chip">For ${ROUTES[doc.route]}</span>` : ''}<span class="tdc-btn-row hr-right"><a class="tdc-btn" href="${url}/print">Print</a>${doc.status === 'done' ? `<a class="tdc-btn" href="${url}/pdf">PDF copy</a>` : ''}</span></div>
${pkLine}${err ? callout('alert', err) : yourTurn}${wait}${a ? `<form class="tdc-card tdc-form hr-paper" method="post" action="${url}/save"><input type="hidden" name="rev" value="${doc.rev}">${inner}${signBox}${paperBox}${buttons}</form>` : `<article class="tdc-card hr-paper">${inner}</article>`}
${sealLine(doc)}${files}<section class="tdc-card hr-office">${office.join('')}${history}</section>` });
  }
  function lockedPage(who, doc) {
    return page(who, { title: doc.def.title, body: '<div class="tdc-card"><p class="tdc-hint"><span data-icon="lock"></span> This form shows pay.</p><button type="button" class="tdc-btn" data-tdc-unlock>Show owner numbers</button></div>' });
  }
  function printPage(who, doc) {
    const b = who.b;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(doc.def.title)} · HR Portal</title>
<link rel="stylesheet" href="/shared/tdc.css"><link rel="stylesheet" href="${b}/static/hr.css?v=${VERSION}"><script src="${b}/static/hr.js?v=${VERSION}" defer></script></head>
<body class="hr-print" data-module="hr"><div class="hr-printbar tdc-noprint"><button class="tdc-btn tdc-btn-primary" type="button" data-print>Print or save as PDF</button> <a class="tdc-btn" href="${b}${doc.id ? `/doc/${doc.id}` : '/forms'}">Back</a></div>
<article class="hr-paper hr-sheet"><header><p class="hr-practice">${esc(doc.practice)}</p><h1>${esc(doc.def.title)}</h1><p>${doc.id ? `${esc(doc.personName)} · ${esc(day(ymd(doc.created)))}` : 'Name: ______________________________   Date: ______________'}${doc.def.file === 'confidential' ? ' · CONFIDENTIAL' : ''}${doc.status === 'void' ? ' · CANCELLED' : doc.id && doc.status !== 'done' ? ' · NOT FINISHED' : ''}</p></header>
${paper(doc, null, ['draft', 'open'].includes(doc.status))}${signatures(doc)}${['draft', 'open'].includes(doc.status) ? blankSigs(doc) : sealLine(doc)}<footer>${doc.id ? `Record ${doc.id}` : ''}</footer></article></body></html>`;
  }

  /** An empty form to print, with lines to write on. Nothing is saved. */
  const blankPage = (who, form) => printPage(who, { id: '', def: form, practice: office(), personId: null, personName: '____________________', created: new Date().toISOString(), values: {}, sigs: [], files: [], step: 0, status: 'draft' });

  // ---------- the permanent PDF ----------
  const plain = (text, doc) => fill(text, doc).replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));
  function pdfOf(doc) {
    const items = []; const text = doc.def.body.filter((x) => x.t === 'p').map((x) => x.text).join(' ');
    for (const x of doc.def.body) {
      if (x.t === 'h') items.push({ h: x.text }); else if (x.t === 'doc') items.push({ label: 'Document that was signed', value: `${x.name}. SHA-256 ${x.sha256}` }); else if (x.t === 'p') items.push({ p: plain(x.text, doc) }); else if (x.t === 'ul') x.items.forEach((i) => items.push({ li: plain(i, doc) }));
      else {
        const v = (doc.values[x.by] || {})[x.key];
        if (v === undefined && onPaper(doc) && x.by !== 'm') continue;
        if (x.by === 'm' && x.t === 'f' && v && text.includes(`{${x.key}}`)) continue;
        if (x.t === 'rows') items.push(v ? { table: { label: x.label, cols: x.cols, rows: v } } : { label: x.label, value: 'Not filled in' });
        else if (x.type === 'check') items.push({ p: `${v ? '☑' : '☐'} ${x.label}` }); else items.push({ label: x.label, value: v ? (x.type === 'date' ? day(v) : v) : 'Not filled in' });
      }
    }
    items.push({ h: 'Signatures' });
    for (const s of doc.sigs) {
      if (s.party === 'paper') items.push({ p: `Signed on paper ${day(s.signedOn)}. The signatures are on the attached scan. Checked and filed by ${s.by}, ${stamp(s.at)}.` });
      else if (s.declined) items.push({ p: `${s.name} did not sign. ${s.note} Recorded by ${s.by}, ${stamp(s.at)}.` });
      else items.push({ sign: { name: `${s.name}${s.party === 'manager' ? ` for ${doc.practice}` : ''}`, strokes: s.strokes, typed: s.strokes.length ? '' : s.name, notes: [`Signed electronically ${stamp(s.at)}, ${s.how === 'in person' ? `in person with ${s.witnessName}` : 'on their own login'}. Agreed to sign electronically.`] } });
    }
    items.push({ h: 'History' }, ...doc.events.map((e) => ({ li: `${stamp(e.at)}: ${e.what} (${e.name})${e.note ? `: ${e.note}` : ''}` })), { label: 'Seal (SHA-256 of the form, answers and signatures)', value: doc.sigs.length ? doc.sigs[doc.sigs.length - 1].hash : '' });
    for (const f of doc.files) items.push(f.type === 'image/jpeg' ? { jpeg: store.readFile(doc.id, f.n), caption: `Attached file ${f.n}` } : { label: `Attached file ${f.n}`, value: `Kept as a separate ${f.ext.toUpperCase()} file. SHA-256 ${f.sha256}` });
    return makePdf({ title: doc.def.title, practice: doc.practice, sub: `${doc.personName} · ${day(ymd(doc.created))}${doc.def.file === 'confidential' ? ' · CONFIDENTIAL' : ''}${doc.status === 'void' ? ' · CANCELLED' : ''}`, items, footer: `${doc.practice} · ${doc.def.title} · ${doc.personName} · Record ${doc.id}`, created: new Date(doc.doneAt || doc.created) });
  }
  // ---------- readable copies in the owner's folder ----------
  const shelf = (d) => (d.def.medical ? 'Medical' : d.def.pay ? 'Pay' : d.def.file === 'confidential' ? 'Confidential' : 'Personnel file');
  /** "Last, First (ab12)"; the short code keeps two people with one name apart. Under _Archived once they've left. */
  const lastFirst = (n) => { const w = String(n).trim().split(/\s+/); let k = w.length - 1; while (k > 1 && /^(jr|sr|ii|iii|iv)\.?$/i.test(w[k])) k -= 1; return k < 1 ? w.join(' ') : `${w.slice(k).join(' ')}, ${w.slice(0, k).join(' ')}`; };
  const folderOf = (d) => { const x = d.personId && store.person(d.personId); return [...(x && x.left ? ['_Archived'] : []), `${lastFirst(x ? x.name : d.personName)}${d.personId ? ` (${d.personId.slice(0, 4)})` : ''}`].map(clean); };
  /** Moves the folder when someone leaves, comes back or changes their name. */
  function tidy(id) {
    if (!archive.on() || !store.person(id)) return; const s = store.settings(); const was = (s.copies || {})[id]; const now = folderOf({ personId: id }).join('/'); if (was === now) return;
    try {
      if (was) archive.move(was, now); s.copies = { ...(s.copies || {}), [id]: now }; store.saveSettings(s);
      if (was) for (const d of store.docs().filter((q) => q.personId === id && q.archive)) { d.archive.files = d.archive.files.map((f) => (f.startsWith(`${was}/`) ? `${now}${f.slice(was.length)}` : f)); store.saveDoc(d); }
    } catch (e) { log({ time: new Date().toISOString(), event: 'archive_move_failed', code: e.code || 'error' }); }
  }
  function copiesOf(doc) {
    const base = `${ymd(doc.doneAt || doc.created)} ${doc.def.title.slice(0, 60)} ${doc.id.slice(0, 6)}`;
    return [{ name: `${base}${doc.status === 'void' ? ' CANCELLED' : ''}.pdf`, data: () => pdfOf(doc) }, ...doc.files.map((f) => ({ name: `${base} file ${f.n}.${f.ext}`, data: () => store.readFile(doc.id, f.n) }))];
  }
  /** Concerns and complaints are left out: the folder isn't sorted by who may see them. */
  const wantsArchive = (d) => d.sigs.length > 0 && !d.route && ['done', 'void'].includes(d.status);
  const archived = (d) => Boolean(d.archive && d.archive.status === d.status && d.archive.count === d.files.length && d.archive.files.every((f) => f.startsWith(`${folderOf(d).join('/')}/`) && archive.has(f)));
  function archiveDoc(id) {
    const doc = store.doc(id); if (!archive.on() || !doc || !wantsArchive(doc)) return false;
    try {
      if (doc.personId) tidy(doc.personId); const files = copiesOf(doc).map((f) => archive.save([...folderOf(doc), shelf(doc)], f.name, f.data()));
      for (const f of doc.archive ? doc.archive.files : []) if (!files.includes(f)) archive.drop(f);
      const latest = store.doc(id); latest.archive = { at: new Date().toISOString(), files, count: doc.files.length, status: doc.status }; store.saveDoc(latest); return true;
    } catch (e) { log({ time: new Date().toISOString(), event: 'archive_failed', code: e.code || 'error' }); return false; }
  }
  /** Catches up on copies that are missing, for example after the folder was unreachable. */
  function sweep() { if (!archive.on()) return 0; let n = 0; for (const x of store.people()) if ((store.settings().copies || {})[x.id]) tidy(x.id); for (const d of store.docs().filter((x) => wantsArchive(x) && !archived(x))) if (archiveDoc(d.id)) n += 1; return n; }
  const archiveState = () => { const all = store.docs().filter(wantsArchive); return { on: archive.on(), all: all.length, saved: archive.on() ? all.filter(archived).length : 0 }; };
  /** Everything finished in one person's file that this owner may open. */
  const wholeFile = (who, personId) => visible(who).filter((x) => x.a === 'full' && x.d.personId === personId && ['done', 'void'].includes(x.d.status) && x.d.sigs.length).flatMap(({ d }) => copiesOf(d).map((f) => ({ name: `${shelf(d)}/${f.name}`, data: f.data() })));

  // ---------- required forms ----------
  const conf = () => { const c = store.settings(); if (!c.since) { c.since = ymd(); store.saveSettings(c); } return c; };
  const AUTO = { user: 'hr-auto', name: 'HR (automatic)', roles: ['owner'], unlockedUntil: null };
  const checkup = (x) => (x ? R.check(x, { docs: store.docs(), settings: conf() }) : []);
  /** What this person may see of someone's list: pay items are the owner's. */
  const checkupFor = (who, x) => checkup(x).filter((c) => F.isOwner(who) || (who.me && who.me.id === x.id) || !R.ownerItem(c.item));
  const sendable = (c) => !c.item.outside && ['missing', 'renew'].includes(c.state) && R.readyToSend(c.item.form);
  /** Sends everything that's missing and needs nothing from a manager first. Returns how many went out. */
  function sendMissing(who, x) {
    if (x.user && x.user === who.user && !F.isOwner(who)) return 0;
    return checkupFor(who, x).filter(sendable).filter((c) => F.push({ store, who, formId: c.item.id, person: x, practice: office() })).length;
  }
  const autoSend = (id) => { const x = store.person(id); if (x && conf().autoSend) sendMissing(AUTO, x); };
  const STATE = { done: ['ok', 'Done'], declined: ['ok', 'Would not sign: recorded'], waiting: ['warn', 'Waiting for signature'], overdue: ['alert', 'Overdue'], review: ['info', 'Office to finish'], draft: ['info', 'Draft'], missing: ['alert', 'Missing'], renew: ['alert', 'Due again'] };
  const roster = (who) => store.people().map((x) => ({ x, c: checkupFor(who, x) })).filter((q) => q.c.length).sort((p, q) => p.x.name.localeCompare(q.x.name));
  function requiredPage(who, msg) {
    const b = who.b; const all = roster(who); const full = all.filter((q) => q.c.every(R.settled)); const go2 = all.reduce((n, q) => n + (q.x.user === who.user && !F.isOwner(who) ? 0 : q.c.filter(sendable).length), 0);
    const r = ({ x, c }) => { const n = c.filter(R.settled).length; const left = c.filter((q) => !R.settled(q)); const st = !left.length ? 'ok' : left.some((q) => ['missing', 'overdue', 'renew'].includes(q.state)) ? 'alert' : 'warn';
      return `<div class="tdc-row" data-status="${st}"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${b}/person/${x.id}">${esc(x.name)}</a></p><p class="tdc-row-sub">${left.length ? esc(left.slice(0, 4).map((q) => `${q.item.title} (${STATE[q.state][1].toLowerCase()})`).join(', ')) + (left.length > 4 ? ` and ${left.length - 4} more` : '') : 'Everything is on file'}</p></div><div class="tdc-row-side">${n} of ${c.length}${bar(n, c.length)}</div></div>`; };
    const out = store.people().filter((x) => x.exempt && !x.left);
    return page(who, { title: 'Required forms', current: '/required', help: 'Every active employee and what is still missing from their file.',
      body: `${msg ? callout('ok', msg) : ''}<div class="tdc-btn-row hr-bar">${go2 ? `<form method="post" action="${b}/required/send"><button class="tdc-btn tdc-btn-primary" type="submit">Send all missing forms (${go2})</button></form>` : ''}<a class="tdc-btn" href="${b}/send">Send forms to people</a><a class="tdc-btn" href="${b}/required/list">Change the list</a></div>
${group('Not complete', all.filter((q) => !full.includes(q)).map(r), { empty: 'Everyone’s forms are complete' })}${group('Complete', full.map(r), { empty: 'Nobody yet' })}${out.length ? `<p class="tdc-hint">Not tracked: ${esc(out.map((x) => x.name).join(', '))}. Change this on their page.</p>` : ''}` });
  }
  function requiredListPage(who, msg) {
    const b = who.b; const c = conf(); const cfg = c.required || R.DEFAULTS;
    const pick = (id, title, sub) => { const v = cfg[id] || {}; return `<div class="tdc-setrow"><div class="tdc-setrow-text"><span class="tdc-setrow-name">${esc(title)}</span><span class="tdc-setrow-help">${esc(sub)}</span></div><div class="tdc-setrow-ctl hr-picks"><select name="who.${id}" aria-label="Who needs ${esc(title)}"><option value="">Not required</option>${Object.entries(R.WHO).map(([k, t]) => `<option value="${k}"${v.who === k ? ' selected' : ''}>${t}</option>`).join('')}</select><select name="every.${id}" aria-label="How often for ${esc(title)}"><option value="0">Once</option><option value="12"${v.every === 12 ? ' selected' : ''}>Every year</option></select></div></div>`; };
    return page(who, { title: 'Required list', head: `<header class="tdc-pagehead"><h2>Required list</h2></header>`,
      body: `${msg ? callout('ok', msg) : ''}<form class="tdc-form hr-wide" method="post" action="${b}/required/list"><h3 class="tdc-gh">Sending</h3><section class="tdc-card"><div class="tdc-setrow"><div class="tdc-setrow-text"><span class="tdc-setrow-name">Send required forms automatically</span><span class="tdc-setrow-help">As soon as an employee is added, and to everyone now when you turn this on.</span></div><div class="tdc-setrow-ctl"><select name="autoSend" aria-label="Send automatically"><option value="off">Off</option><option value="on"${c.autoSend ? ' selected' : ''}>On</option></select></div></div><div class="tdc-setrow"><div class="tdc-setrow-text"><span class="tdc-setrow-name">Overdue after</span><span class="tdc-setrow-help">Days a form can wait for a signature.</span></div><div class="tdc-setrow-ctl"><input type="number" name="dueDays" min="1" max="90" value="${c.dueDays || 14}" aria-label="Overdue after days"><span class="tdc-setrow-unit">days</span></div></div></section>
<h3 class="tdc-gh">Kept outside HR</h3><section class="tdc-card">${R.OUTSIDE.filter((o) => F.isOwner(who) || !o.pay).map((o) => pick(o.id, o.title, `${o.where}. You tick it off here; no copy is stored.`)).join('')}</section>
${GROUPS.map((g) => { const f = FORMS.filter((x) => x.group === g && R.canRequire(x) && (F.isOwner(who) || !ownerOnly(x))); return f.length ? `<h3 class="tdc-gh">${g}</h3><section class="tdc-card">${f.map((x) => pick(x.id, x.title, x.about)).join('')}</section>` : ''; }).join('')}
<div class="tdc-btn-row hr-bar"><button class="tdc-btn tdc-btn-primary" type="submit">Save the list</button></div></form>` });
  }
  function checklist(who, x) {
    const b = who.b; const c = checkupFor(who, x); if (!c.length) return ''; const self = x.user === who.user && !F.isOwner(who); const n = c.filter(R.settled).length; const go2 = self ? 0 : c.filter(sendable).length;
    const rowOf = (q) => {
      const [st, words] = STATE[q.state]; let act = '';
      if (q.item.id === 'i9') act = self ? '' : `<a class="tdc-btn" href="${b}/person/${x.id}/i9">${q.state === 'done' ? 'Open' : 'Print or add the form'}</a>`;
      else if (q.item.outside) act = self ? '' : `<a class="tdc-btn" href="${esc(OFFICIAL.find((o) => o.id === q.item.id).print)}" target="_blank" rel="noopener noreferrer">Print the form</a><form class="tdc-form hr-inline" method="post" action="${b}/person/${x.id}/outside"><input type="hidden" name="item" value="${q.item.id}">${q.state === 'done' ? '<button class="tdc-btn" type="submit" name="undo" value="yes">Undo</button>' : `<input type="date" name="date" aria-label="Date ${esc(q.item.title)} was done" required><button class="tdc-btn" type="submit">Mark done</button>`}</form>`;
      else if (q.doc && !['missing', 'renew'].includes(q.state)) act = F.access(who, q.doc, store) === 'full' ? `<a class="tdc-btn${q.state === 'review' && F.canManage(who, q.doc, store) ? ' tdc-btn-primary' : ''}" href="${b}/doc/${q.doc.id}">${q.state === 'review' && F.canManage(who, q.doc, store) ? 'Review and sign' : 'Open'}</a>` : '';
      else if (!self) act = sendable(q) ? `<form method="post" action="${b}/person/${x.id}/send"><input type="hidden" name="form" value="${q.item.id}"><button class="tdc-btn" type="submit">Send</button> <button class="tdc-btn" type="submit" name="paper" value="yes">On paper</button></form>` : `<a class="tdc-btn" href="${b}/new?form=${q.item.id}&amp;person=${x.id}">Fill in and send</a>`;
      const sub = q.item.outside ? `${q.item.where}${q.rec ? `. Done ${day(q.rec.date)}, marked by ${q.rec.name}` : ''}` : q.doc && q.doc.doneAt ? `Completed ${short(q.doc.doneAt)}` : q.doc ? `Sent ${short(q.doc.created)}` : '';
      return `<div class="tdc-row" data-status="${st}"><div class="tdc-row-main"><p class="tdc-row-title">${esc(q.item.title)}</p><div class="tdc-row-chips"><span class="tdc-chip" data-status="${st}">${words}</span>${sub ? `<span class="tdc-row-sub">${esc(sub)}</span>` : ''}</div></div><div class="tdc-row-act">${act}</div></div>`;
    };
    return `<section><h3 class="tdc-gh">Required forms <span class="tdc-gcount">${n} of ${c.length}</span></h3><div class="tdc-list">${c.map(rowOf).join('')}</div></section>${go2 > 1 ? `<form class="hr-above" method="post" action="${b}/person/${x.id}/send"><button class="tdc-btn tdc-btn-primary" type="submit" name="all" value="yes">Send all missing (${go2})</button></form>` : ''}`;
  }

  // ---------- send to several people ----------
  function sendPage(who, form, msg, err) {
    const b = who.b; const people = store.people().filter((x) => !x.left && x.kind !== 'applicant' && (F.isOwner(who) || x.user !== who.user)).sort((p, q) => p.name.localeCompare(q.name));
    const forms = form ? `<input type="hidden" name="form" value="${form.id}"><h3>${esc(form.title)}</h3>${fieldsOf(form, 'm').length ? '<p class="tdc-hint">Filled in once, then sent to each person.</p>' : ''}${fieldsOf(form, 'm').map((x) => input(x)).join('')}`
      : `<fieldset><legend>Which forms?</legend>${FORMS.filter((x) => R.readyToSend(x) && (F.isOwner(who) || !ownerOnly(x))).map((x) => `<label class="hr-check"><input type="checkbox" name="form" value="${x.id}"> <span>${esc(x.title)}</span></label>`).join('')}<p class="tdc-hint">A form you need to fill in first? Find it under <a href="${b}/forms">Forms</a> and choose <strong>Send to several</strong>.</p></fieldset>`;
    return page(who, { title: 'Send forms', current: '/send', status: err ? 400 : 200, help: 'Send one or more forms to anyone on the team. Anyone who already has the form waiting is skipped.',
      body: `${err ? callout('alert', err) : ''}${msg ? callout('ok', msg) : ''}<form class="tdc-card tdc-form" method="post" action="${b}/send">${forms}<fieldset><legend>Who gets them?</legend><label class="hr-check"><input type="checkbox" data-hr-all> <span><strong>Everyone</strong></span></label>${people.map((x) => `<label class="hr-check"><input type="checkbox" name="person" value="${x.id}"> <span>${esc(x.name)}${x.kind === 'temp' ? ' (temp)' : ''}</span></label>`).join('') || '<p>Add people first.</p>'}</fieldset><div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Send</button></div></form>` });
  }

  const WHENS = { each: 'For each new employee', wall: 'On the wall, or handed out', need: 'Only when it comes up' };
  const officialPage = (who) => { const l = OFFICIAL.filter((o) => !o.state || !here() || o.state === here()); return page(who, { title: 'Official forms', current: '/official', help: 'Government forms and notices. These open the agency’s own page, so the copy is always the current one.', body: `${Object.entries(WHENS).map(([k, t]) => { const q = l.filter((o) => o.when === k); return q.length ? group(t, q.map((o) => `<div class="tdc-row"><div class="tdc-row-main"><p class="tdc-row-title"><a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${esc(o.title)}</a></p><p class="tdc-row-sub">${esc(o.by)}. ${esc(o.note)}</p></div>${o.print ? `<div class="tdc-row-act"><a class="tdc-btn" href="${esc(o.print)}" target="_blank" rel="noopener noreferrer">Print</a></div>` : ''}</div>`)) : ''; }).join('')}<p class="tdc-hint">A starting list, not legal advice. Law updates watches for changes.</p>` }); };
  // ---------- tiles (CONTRACT §5): counts and form names only, never a person ----------
  function tile(id, who) {
    if (id === 'required') {
      const n = roster(who).filter((q) => !q.c.every(R.settled)).length;
      return { title: 'Required HR forms', value: String(n), label: n === 1 ? 'person has forms missing' : 'people have forms missing', status: n ? 'warn' : 'ok', items: [], link: '/required', updated: new Date().toISOString() };
    }
    const list = id === 'mine' ? waitingOnMe(who) : forDesk(who); const own = id === 'mine' ? who.renewals || [] : []; const n = list.length + (id === 'mine' ? own.length : who.checks); // the suite shows this number on the HR button, on every page
    return { title: id === 'mine' ? 'My HR' : 'HR to review', value: String(n), label: id === 'mine' ? (n === 1 ? 'thing to do' : 'things to do') : (n === 1 ? 'thing to look at' : 'things to look at'), status: own.some((r) => r.late) ? 'alert' : n ? 'warn' : 'ok',
      items: [...own.map(({ text, href }) => ({ text, href })), ...list.map((x) => ({ text: (x.d.def.file === 'confidential' || ownerOnly(x.d.def) ? 'Confidential form' : x.d.def.title).slice(0, 60), href: `/doc/${x.d.id}` }))].slice(0, 8), link: id === 'mine' ? '/' : '/desk', updated: new Date().toISOString() };
  }


  // ---------- parts of other pages ----------
  /** On someone's record, for the office. */
  function personBlock(who, x) {
    const p = store.person(x.id); const all = visible(who).filter((q) => q.d.personId === x.id).sort(newest); const by = (t, f) => { const l = all.filter((q) => f(q.d.def)); return l.length ? group(t, l.map((q) => row(who, q, { showName: false }))) : ''; };
    return `${checklist(who, p)}${by('Forms', (d) => d.file === 'regular' && !ownerOnly(d))}${by('Confidential file', (d) => d.file === 'confidential' && !ownerOnly(d))}${by('Pay forms (owner only)', (d) => d.pay)}<div class="tdc-btn-row hr-above"><a class="tdc-btn" href="${who.b}/forms">Start a form</a></div>`;
  }
  const medicalBlock = (who, x) => { const l = visible(who).filter((q) => q.d.personId === x.id && q.d.def.medical).sort(newest); return group('Medical forms', l.map((q) => row(who, q, { showName: false })), { empty: 'None on file' }); };
  /** Papers only someone else may open: the record can't be deleted without them knowing. */
  const mustKeep = (who, id) => store.docs().some((d) => d.personId === id && !F.access(who, d, store));
  const removeAll = (id) => store.docs().filter((d) => d.personId === id).forEach((d) => store.deleteDoc(d.id));

  // ---------- history: the form's title and what happened, never its contents ----------
  function note(who, what, doc) {
    if (doc.route) return; // a concern's own page keeps its history; the office's list doesn't mention it
    who.record(what, doc.personId ? { id: doc.personId } : null, doc.def.title, null, ownerOnly(doc.def));
  }
  const DONE = { send: 'Sent', sign: 'Signed', filepaper: 'Filed paper copy', decline: 'Recorded: would not sign', void: 'Cancelled', delete: 'Took back' };

  /** Handles the forms pages. Returns false when the address isn't one of them. */
  async function handle({ p, get, post, url, body, who, send, json, go, deny, readFile }) {
    tz = who.tz; base = who.b; const mgr = F.isManager(who); const me = who.me;
    const t = p.match(/^\/tiles\/(mine|desk|required)$/);
    if (t && get) return t[1] !== 'mine' && !mgr ? json(403, { error: 'Not allowed' }) : json(200, tile(t[1], who));
    if (p === '/desk' && get) return mgr ? desk(who) : deny();
    if (p === '/forms' && get) return mgr || me ? library(who) : who.notSetUp();
    if (p === '/official' && get) return mgr ? officialPage(who) : deny();
    const bl = p.match(/^\/blank\/([a-z0-9-]+)$/);
    if (bl && get) { const form = getForm(bl[1]); return form && canStart(who, form) ? send(200, blankPage(who, store.formOf(form.id))) : deny(); }
    if (p === '/required' || p === '/required/send' || p === '/required/list') {
      if (!mgr) return deny();
      if (p === '/required' && get) return requiredPage(who);
      if (p === '/required/send' && post) { let n = 0; for (const x of store.people()) { const k = sendMissing(who, x); if (k) who.record('Sent', x, k === 1 ? 'a required form' : `${k} required forms`); n += k; } return requiredPage(who, `${n} ${n === 1 ? 'form' : 'forms'} sent.`); }
      if (p === '/required/list' && get) return requiredListPage(who);
      if (p === '/required/list' && post) {
        const c = conf(); const was = c.required || R.DEFAULTS; const required = {};
        for (const o of [...R.OUTSIDE.map((x) => ({ id: x.id, own: x.pay })), ...FORMS.filter(R.canRequire).map((x) => ({ id: x.id, own: ownerOnly(x) }))]) {
          if (o.own && !F.isOwner(who)) { if (was[o.id]) required[o.id] = was[o.id]; continue; } // not theirs to see or change
          const w = body.get(`who.${o.id}`); if (R.WHO[w]) required[o.id] = { who: w, every: body.get(`every.${o.id}`) === '12' ? 12 : 0 };
        }
        store.saveSettings({ ...c, required, autoSend: body.get('autoSend') === 'on', dueDays: Math.max(1, Math.min(90, Number(body.get('dueDays')) || 14)) });
        who.record('Changed', null, 'Required forms list'); store.people().forEach((x) => autoSend(x.id)); return requiredListPage(who, 'Saved.');
      }
      return deny();
    }
    if (p === '/send') {
      if (!mgr) return deny(); const may = (x) => x && R.canPush(x) && (F.isOwner(who) || !ownerOnly(x));
      if (get) { const id = url.searchParams.get('form'); const form = id ? getForm(id) : null; return id && !may(form) ? deny() : sendPage(who, form); }
      const forms = [...new Set(body.getAll('form'))].map(getForm).filter(may); const to = [...new Set(body.getAll('person'))].map((id) => store.person(id)).filter((x) => x && !x.left && (F.isOwner(who) || x.user !== who.user)); const one = forms.length === 1 && !R.readyToSend(forms[0]) ? forms[0] : null;
      if (!forms.length) return sendPage(who, null, '', 'Choose at least one form.'); if (!to.length) return sendPage(who, one, '', 'Choose at least one person.');
      let n = 0; let skipped = 0;
      try { for (const x of to) for (const form of forms) { const d = F.push({ store, who, formId: form.id, person: x, practice: office(), m: body }); if (d) { n++; note(who, 'Sent', d); } else skipped++; } } catch (e) { if (e instanceof F.Refused) return sendPage(who, one, '', `${n ? `${n} sent, then stopped. ` : ''}${e.message}`); throw e; }
      return sendPage(who, null, `${n} ${n === 1 ? 'form' : 'forms'} sent.${skipped ? ` ${skipped} skipped: already waiting.` : ''}`);
    }
    if (p === '/new') {
      const form = getForm(get ? url.searchParams.get('form') : body.get('form'));
      if (!form || !canStart(who, form)) return deny(); if (!mgr && !me) return who.notSetUp();
      if (get) return startPage(who, form, null, url.searchParams.get('person'));
      try {
        const doc = F.create({ store, who, formId: form.id, personId: form.noPerson ? null : (mgr ? body.get('person') : me.id), practice: office(), route: body.get('route') }); note(who, 'Started', doc);
        if (body.get('paper') && doc.status === 'open' && doc.turn === 'person' && mgr) F.toPaper({ store, who, doc: store.doc(doc.id) });
        return go(`/doc/${doc.id}`);
      } catch (e) { if (e instanceof F.Refused) return startPage(who, form, e.message, body.get('person')); throw e; }
    }
    const pm = p.match(/^\/person\/([a-f0-9]{20})\/(send|outside|zip)$/);
    if (pm) {
      const x = store.person(pm[1]); if (!x || !mgr) return deny();
      if (pm[2] === 'zip') return F.isOwner(who) ? wholeZip(who, x, { get, post, send, go }) : deny();
      if (!post) return deny(); if (x.user === who.user && !F.isOwner(who)) F.no('Someone else has to do this for you.');
      if (pm[2] === 'outside') {
        const item = R.OUTSIDE.find((o) => o.id === body.get('item') && (F.isOwner(who) || !o.pay)); const date = body.get('date') || ''; if (!item) return deny();
        const records = { ...(x.records || {}) }; if (body.get('undo')) delete records[item.id]; else if (isDay(date)) records[item.id] = { date, by: who.user, name: who.name, at: new Date().toISOString() }; else F.no('Give the date it was done.');
        who.savePerson(x.id, { records }); who.record(body.get('undo') ? 'Unmarked' : 'Marked done', x, item.title, null, item.pay); return go(`/person/${x.id}${item.id === 'i9' ? '/i9' : ''}`);
      }
      if (body.get('all')) { const n = sendMissing(who, x); if (n) who.record('Sent', x, n === 1 ? 'a required form' : `${n} required forms`); } else {
        const form = getForm(body.get('form')); if (!form || !R.readyToSend(form) || (ownerOnly(form) && !F.isOwner(who))) return deny();
        const doc = F.push({ store, who, formId: form.id, person: x, practice: office() }); if (doc) note(who, 'Sent', doc);
        if (doc && body.get('paper')) { F.toPaper({ store, who, doc: store.doc(doc.id) }); return go(`/doc/${doc.id}`); }
      }
      return go(`/person/${x.id}`);
    }
    const m = p.match(/^\/doc\/([a-f0-9]{20})(?:\/([a-z]+)(?:\/(\d{1,2}))?)?$/);
    if (!m) return false;
    const doc = store.doc(m[1]); const a = doc && F.access(who, doc, store); if (!a) return deny();
    if (a === 'locked') return lockedPage(who, doc);
    const act = m[2]; const mine = F.isPerson(who, doc, store);
    if (get) {
      if (!act) { if (!mine && !doc.route) who.viewed(doc.personId, doc.def.title, ownerOnly(doc.def)); return docPage(who, doc); }
      if (act === 'print') { note(who, 'Printed', doc); return send(200, printPage(who, doc)); }
      if (act === 'pdf' && doc.status === 'done') { note(who, 'Saved a PDF', doc); return send(200, pdfOf(doc), 'application/pdf', { 'Content-Disposition': `attachment; filename="hr-${doc.id.slice(0, 6)}.pdf"` }); }
      const f = act === 'file' && doc.files.find((x) => x.n === Number(m[3])); if (!f) return deny();
      return send(200, store.readFile(doc.id, f.n), f.type, { 'Content-Disposition': `attachment; filename="hr-${doc.id.slice(0, 6)}-${f.n}.${f.ext}"` });
    }
    if (act === 'file' && !m[3]) {
      try { const buf = await readFile(); F.attach({ store, who, doc: store.doc(doc.id), buf }); note(who, 'Attached a file', doc); archiveDoc(doc.id); return json(200, { ok: true }); } catch (e) { if (e instanceof F.Refused || e.refused) return json(400, { ok: false, message: e.message }); throw e; }
    }
    const said = body.get('note'); const signedAs = F.actor(who, doc, store); // their own part, or the office's
    const run = { save: () => F.save({ store, who, doc, body }), send: () => F.send({ store, who, doc, body }), sign: () => F.sign({ store, who, doc, body }), onpaper: () => F.toPaper({ store, who, doc }), onscreen: () => F.toPaper({ store, who, doc, off: true }), filepaper: () => F.filePaper({ store, who, doc, body }), decline: () => F.decline({ store, who, doc, note: said }), void: () => F.voidDoc({ store, who, doc, note: said }), delete: () => F.removeDraft({ store, who, doc }) }[act];
    if (!run) return deny();
    try { run(); } catch (e) {
      if (!(e instanceof F.Refused)) throw e;
      const fresh = store.doc(doc.id); const ph = F.phaseNow(fresh); // keep what they typed
      return docPage(who, fresh, e.message, ph && ['save', 'send', 'sign'].includes(act) ? echo(fresh, ph, body) : null);
    }
    /** After signing: the next form of the same packet, or back to where they came from. */
    const afterSign = () => {
      if (signedAs === 'person' || signedAs === 'in-person') { const k = doc.packet && K.progress(store.docs(), doc.personId).find((q) => q.run === doc.packet.run); if (k && k.next) return `/doc/${k.next.id}?packet=1`; if (signedAs === 'person') return k ? '/?packet=done' : '/?saved=1'; return k ? `/person/${doc.personId}?packet=done` : `/doc/${doc.id}`; }
      return ['/desk', '/admin'].includes(body.get('back')) ? body.get('back') : `/doc/${doc.id}`;
    };
    if (DONE[act]) note(who, DONE[act], doc); if (act !== 'delete') archiveDoc(doc.id);
    return go(act === 'delete' ? (mgr ? '/desk' : '/me') : act === 'sign' ? afterSign() : `/doc/${doc.id}`);
  }
  function echo(doc, ph, body) {
    const out = {};
    for (const x of fieldsOf(doc.def, ph)) {
      if (x.t === 'rows') { const t = Array.from({ length: x.n }, (_, r) => x.cols.map((_c, c) => String(body.get(`${ph}.${x.key}.${r}.${c}`) || ''))); if (t.some((r) => r.some(Boolean))) out[x.key] = t; } else { const v = body.get(`${ph}.${x.key}`); if (v) out[x.key] = v; }
    }
    return out;
  }
  /** One person's whole file as a zip: to this device, or into the owner's folder. Pay and medical are in it. */
  function wholeZip(who, x, { post, send, go }) {
    if (!F.unlocked(who)) return page(who, { title: 'Save the whole file', body: '<div class="tdc-card"><p class="tdc-hint"><span data-icon="lock"></span> The file has pay forms in it.</p><button type="button" class="tdc-btn" data-tdc-unlock>Show owner numbers</button></div>' });
    const zip = makeZip([...who.recordFiles(x.id), ...wholeFile(who, x.id)]); const name = `Whole file ${ymd()}.zip`; who.record(post ? 'Saved the whole file to the folder' : 'Downloaded the whole file', x, 'Employee record');
    if (!post) return send(200, zip, 'application/zip', { 'Content-Disposition': `attachment; filename="hr-${x.id.slice(0, 4)}-whole-file.zip"` });
    if (!archive.on()) F.no('The folder for copies can’t be reached right now. Download the zip instead.');
    try { tidy(x.id); archive.save(folderOf({ personId: x.id, personName: x.name }), name, zip); } catch (e) { log({ time: new Date().toISOString(), event: 'archive_failed', code: e.code || 'error' }); F.no('It couldn’t be saved in the folder. Download the zip instead.'); }
    return go(`/person/${x.id}?zip=1`);
  }
  /** The signed-in person's own forms: waiting for them, with the office, finished. */
  const mineLists = (who) => { const wait = waitingOnMe(who).map((x) => x.d); const m = visible(who).filter((x) => F.isPerson(who, x.d, store) && !wait.some((w) => w.id === x.d.id)).sort(newest).map((x) => x.d); return { wait, active: m.filter((d) => d.status === 'open'), past: m.filter((d) => !['open', 'draft'].includes(d.status)) }; };
  const docRow = (who, d) => row(who, { d, a: F.access(who, d, store) }, { showName: false });
  const incomplete = (who) => roster(who).filter((q) => !q.c.every(R.settled)).length;
  const rosterFor = (who) => roster(who).map(({ x, c }) => ({ x, c: c.map((q) => ({ item: q.item, words: `${STATE[q.state][1]}${q.doc && q.doc.doneAt ? `, ${short(q.doc.doneAt)}` : q.rec ? `, ${day(q.rec.date)}` : ''}` })) }));
  /** Every required form, blank, on its own page, to print as one packet. */
  function packet(who, k) {
    const name = k ? k.name : 'New-hire packet'; const mayPrint = (i) => F.isOwner(who) || !K.payOnly(i);
    const ids = k ? [...new Set(k.items.filter((i) => !K.GOV.has(i) && mayPrint(i)).flatMap((i) => (i === K.POLICIES ? ['policy-manual-ack', 'job-description-ack'] : [i])))] : R.list(conf()).filter((i) => !i.outside && (F.isOwner(who) || !R.ownerItem(i))).map((i) => i.id);
    const forms = ids.map((i) => store.formOf(i)); const gov = (k ? k.items : R.list(conf()).filter((i) => i.outside).map((i) => i.id)).map((i) => K.GOV.get(i)).filter(Boolean);
    const one = (f) => { const h = blankPage(who, f); return h.slice(h.indexOf('<article'), h.indexOf('</article>') + 10); }; const h = blankPage(who, forms[0] || getForm('confidentiality'));
    const cover = `<article class="hr-paper hr-sheet"><header><p class="hr-practice">${esc(office())}</p><h1>${esc(name)}</h1><p>Name: ______________________________   Start date: ______________</p></header><ul>${forms.map((f) => `<li>☐ ${esc(f.title)}</li>`).join('')}${gov.map((o) => `<li>☐ ${esc(o.title)}</li>`).join('')}</ul></article>`;
    const links = gov.length ? `<p>Print these with it: ${gov.map((o) => `<a class="tdc-btn" href="${esc(o.print)}" target="_blank" rel="noopener noreferrer">${esc(o.title.split(',')[0])}</a>`).join(' ')}</p>` : '';
    return h.slice(0, h.indexOf('<article')).replace(/\/forms">Back<\/a>/, `${k ? '/packets' : '/reports'}">Back</a>${links}`).replace(/<title>[^<]*/, () => `<title>${esc(name)}`) + cover + forms.map(one).join('') + h.slice(h.indexOf('</article>') + 10);
  }
  /** A request with nothing but yes or no left: approved from the list with one tap. */
  const quickYes = (d) => { const l = fieldsOf(d.def, 'd'); const x = l.find((q) => q.key === 'decision'); return Boolean(x && (x.opts || []).includes('Approved') && !l.some((q) => q !== x && q.req) && !d.def.pay && !d.def.medical); };
  const deskRows = (who, back) => forDesk(who).map(({ d, a }) => { const e = d.values.e || {}; const span = D.isDay(e.from) ? `${day(e.from)}${D.isDay(e.to) && e.to !== e.from ? ` to ${day(e.to)}` : ''}` : e.when || ''; const say = a === 'locked' ? 'Locked: show owner numbers to open it' : [e.kind, span].filter(Boolean).join(', ') || officeStep(d)[0];
    return `<div class="tdc-row" data-status="warn"><div class="tdc-row-main"><p class="tdc-row-title"><a class="hr-rowlink" href="${who.b}/doc/${d.id}">${esc(d.personName)}: ${esc(d.def.title)}</a></p><p class="tdc-row-sub">${esc(say)}</p></div><div class="tdc-row-act">${a === 'full' && quickYes(d) ? `<form method="post" action="${who.b}/doc/${d.id}/sign"><input type="hidden" name="rev" value="${d.rev}"><input type="hidden" name="tap" value="yes"><input type="hidden" name="back" value="${back}"><input type="hidden" name="d.decision" value="Approved"><button class="tdc-btn tdc-btn-primary" type="submit">Approve</button></form><a class="tdc-btn" href="${who.b}/doc/${d.id}">Answer</a>` : `<a class="tdc-btn tdc-btn-primary" href="${who.b}/doc/${d.id}">Open</a>`}</div></div>`; });
  /** What one person still owes, as far as the asker may see: to sign, late, never sent, and waiting for the office. */
  function owes(who) {
    const out = new Map(); const at = (id) => { if (!out.has(id)) out.set(id, { sign: 0, late: 0, missing: 0, office: 0 }); return out.get(id); }; const late = (conf().dueDays || 14) * 864e5;
    for (const { d } of visible(who)) if (d.personId && d.status === 'open') { const q = at(d.personId); if (d.turn === 'manager') q.office += 1; else { q.sign += 1; if (Date.now() - new Date(d.created) > late) q.late += 1; } }
    for (const { x, c } of roster(who)) at(x.id).missing += c.filter((q) => ['missing', 'renew'].includes(q.state)).length; return (id) => out.get(id) || { sign: 0, late: 0, missing: 0, office: 0 };
  }
  const reviewList = (who) => forDesk(who).map((x) => ({ id: x.d.id, title: x.d.def.title, name: x.d.personName, words: x.a === 'locked' ? 'Locked' : officeStep(x.d)[0] }));
  return { deskRows, owes, ownForms: (who) => library(who, true), reviewList, mineLists, docRow, incomplete, rosterFor, packet, archiveDoc, handle, personBlock, medicalBlock, mustKeep, removeAll, autoSend, sweep, tidy, archiveState, waiting: (who) => waitingOnMe(who).length, reviewCount: (who) => forDesk(who).length };
}
module.exports = { createForms };
