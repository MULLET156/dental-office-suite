'use strict';
// HR (Dental Office Suite module): employee records, licenses, reminders, and forms (formpages.js). CONTRACT.md version 1.
// Plain HTML forms, so every page works on any device; public/hr.js adds search, tiles and picture uploads.
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path');
const { verifyTdcRequest, hasRole, officeFromHeaders } = require('./tdc-verify');
const D = require('./dates'); const L = require('./licenses'); const { goodKey } = require('./vault'); const { createForms } = require('./formpages'); const { createPolicies } = require('./policies'); const { createDesk, fileSignup } = require('./deskpages'); const { createSignup } = require('./signup'); const { createManual } = require('./manual'); const { createLaws, HOME } = require('./laws'); const { STATES, stateName } = require('./states'); const { makePdf } = require('./pdf');

const VERSION = require('../package.json').version;
const ALL = ['owner', 'admin', 'doctor', 'hygienist', 'assistant', 'front']; const DESK = ['owner', 'admin'];
const MANIFEST = {
  contract: 1, id: 'hr', name: 'HR Portal', version: VERSION, description: 'Employee records, licenses, and forms to sign, kept on the office server',
  icon: 'badge',
  roles: ALL, nav: [{ label: 'My HR', path: '/' }, { label: 'My papers', path: '/me/papers' }, { label: 'Policies', path: '/me/policies' }],
  tiles: [{ id: 'expiring', title: 'Expiring soon', path: '/tiles/expiring', roles: DESK, refreshSeconds: 900 },
    { id: 'mine', title: 'My HR', path: '/tiles/mine', roles: ALL, refreshSeconds: 300 }, { id: 'desk', title: 'HR to review', path: '/tiles/desk', roles: DESK, refreshSeconds: 300 }, { id: 'required', title: 'Required HR forms', path: '/tiles/required', roles: DESK, refreshSeconds: 900 },
    { id: 'laws', title: 'HR law updates', path: '/tiles/laws', roles: ['owner'], refreshSeconds: 3600 }],
  uses: ['ai'], // law updates (laws.js): the state, the headcount and blank forms, never a person
  opendental: 'none', settings: { path: '/settings', description: 'Licenses, required forms and signed copies', roles: DESK },
};
const MAX_FILE = 10 * 1024 * 1024;
const STATUS = { active: 'Active', leave: 'On leave', applicant: 'Applicant', former: 'Former' }; const working = (x) => x.status === 'active' || x.status === 'leave';
const KINDS_OF_FILE = [['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff], ['image/png', (b) => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'], ['application/pdf', (b) => b.subarray(0, 5).toString('latin1') === '%PDF-']];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { Refused, no } = require('./flow');

/**
 * store: () => the open store, or null while there is no key yet; problem: () => 'no-key' | 'wrong-key' | null
 */
function createApp({ secret, store: getStore, problem = () => null, practice = () => '', suite = () => null, archive = { on: () => false }, claude = { ready: () => false }, model = () => '', log = () => {}, clock = () => new Date(), signup = {} }) {
  const getSecret = typeof secret === 'function' ? secret : () => secret;
  const isOwner = (w) => w.roles.includes('owner'); const isDesk = (w) => hasRole(w, DESK);
  const seenViews = new Map(); let refsDone = null;
  let formsFor = null; let formsNow = null; let lawsNow = null; let deskNow = null; let signNow = null;
  /** The forms side, tied to the open store. */
  const forms = () => { const s = getStore(); if (s && s !== formsFor) { formsFor = s; const P = createPolicies({ store: s.forms, clock }); lawsNow = createLaws({ store: s.forms, policies: P, claude, model, log, clock }); const L2 = lawsNow; s.forms.formOf = (id) => (String(id).startsWith('doc-') ? P.formOf(id) : L2.formOf(id)); formsNow = createForms({ store: s.forms, archive, practice, log }); signNow = createSignup({ store: s, practice, clock, log, local: signup.local || '', apply: (pid, a) => fileSignup({ S: s, pid, a, clock, practice, logins: (suite() || { people: [] }).people.map((x) => x.login) }) }); if (signup.dir && fs.existsSync(signup.dir)) { try { fs.writeFileSync(path.join(signup.dir, 'hr-public-key.txt'), signNow.publicKey()); } catch (e) { log({ time: new Date().toISOString(), event: 'signup_key_not_written', code: e.code }); } } deskNow = createDesk({ base: s, store: s.forms, P, A: formsNow, W: lawsNow, G: signNow, H: createManual({ store: s.forms, policies: P, laws: lawsNow, stateName, log, clock }), practice, log, clock }); } return s ? formsNow : null; };

  async function handle(req, res, who) {
    const url = new URL(req.url, 'http://module'); const p = url.pathname; const get = req.method === 'GET'; const post = req.method === 'POST'; const b = esc(who.base);
    const tz = officeFromHeaders(req).tz || process.env.TZ || 'America/Los_Angeles'; const now = D.today(tz, clock());
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body); };
    const json = (status, o) => send(status, JSON.stringify(o), 'application/json; charset=utf-8'); const go = (to) => send(303, '', 'text/plain', { Location: to });
    if (p === '/manifest.json' && get) return json(200, MANIFEST);
    if (!hasRole(who, ALL)) return send(403, 'Not allowed', 'text/plain');
    const st = p.match(/^\/static\/(hr\.js|hr\.css)$/);
    if (st && get) return send(200, fs.readFileSync(path.join(__dirname, '..', 'public', st[1])), st[1].endsWith('js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8', { 'Cache-Control': 'public, max-age=300' });
    if (!get && !post) return send(405, 'Not allowed', 'text/plain');
    const desk = isDesk(who); const owner = isOwner(who); const S = getStore(); const A = forms(); const W = lawsNow; const K = deskNow; let mine = null; let me = null;

    // ---------- shell ----------
    /** Where a page that answers a sent form really lives. hr.js puts this in the browser's history, so Back and
     *  reload open it normally instead of "Confirm Form Resubmission". */
    let sent = null;
    function home4post() {
      if (!post) return ''; const m = p.match(/^(\/doc\/[a-f0-9]{20}|\/laws|\/manual(?=\/write)|\/import|\/packets(?=\/[a-z0-9]+\/send$)|\/required(?=\/send$)|\/settings(?=\/law$)|\/policies\/[a-f0-9]{20}(?=\/(?:version|ask|edit|retire)$)|\/license\/[a-f0-9]{20}|\/person\/[a-f0-9]{20}(?=\/(?:send|outside|forms|record|zip|delete)$))(?:\/|$)/); const q = p === '/new' && sent && /^[a-z0-9-]{1,40}$/.test(sent.get('form') || '') ? `?form=${sent.get('form')}` : p === '/new' ? null : '';
      return ` data-hr-here="${b}${q === null ? '/forms' : (m ? m[1] : p) + q}"`;
    }
    function page({ title, head, help, body, status = 200, current, msg, err, side }) {
      const btn = (href, icon, label, kind) => `<a class="tdc-hbtn" data-kind="${kind}" data-icon="${icon}" href="${b}${href}"${(current === href) ? ' aria-current="page"' : ''}>${label}</a>`;
      const n = desk && S ? expiringNow().length : 0; const laws = owner && S ? W.newCount() : 0; const todo = desk && S ? A.reviewCount(me) + toCheck().length : 0;
      // Two sides (Ryan, 2026-12-23): everyone's own HR, and HR Admin behind its own button for the owner and office manager.
      const own = /^\/(?:me(?:\/.*)?|welcome)?$/.test(p) || Boolean(mine && p.startsWith(`/person/${mine.id}/license`)); const admin = desk && (side ? side === 'admin' : !own);
      const actions = !S ? '' : admin ? btn('/admin', 'home', 'Overview', 'list') + btn('/people', 'user', 'People', 'list') + btn('/desk', 'bell', todo ? `To review (${todo})` : 'To review', 'list') + btn('/forms', 'clipboard', 'Forms', 'new') + btn('/policies', 'shield', 'Policies', 'list') + btn('/timeoff', 'calendar', 'Time off', 'list') + btn('/more', 'grid', n || laws ? `More (${n + laws})` : 'More', 'tool') + (mine ? btn('/', 'user', 'My HR', 'setup') : '')
        : (mine ? btn('/', 'home', 'Home', 'list') + btn('/me/papers', 'clipboard', 'Papers', 'list') + btn('/me/info', 'user', 'My info', 'list') + btn('/me/policies', 'shield', 'Policies', 'list') : '') + (desk ? btn('/admin', 'grid', todo ? `HR Admin (${todo})` : 'HR Admin', 'tool') : '');
      return send(status, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${esc(title)} · HR Portal</title>
<link rel="stylesheet" href="/shared/tdc.css"><link rel="stylesheet" href="${b}/static/hr.css?v=${VERSION}">
<script src="/shared/shell.js" defer></script><script src="${b}/static/hr.js?v=${VERSION}" defer></script></head>
<body data-module="hr"${home4post()}${admin ? ' data-hr-side="admin"' : ''}><main class="tdc-main"><h1 class="tdc-visually-hidden">HR Portal</h1>${actions ? `<nav class="tdc-actions" aria-label="Page actions">${actions}</nav>` : ''}
${head || `<header class="tdc-pagehead"><h2>${esc(title)}</h2>${help ? `<p class="tdc-help">${esc(help)}</p>` : ''}</header>`}
${err ? note('alert', err, 'hr-err') : ''}${msg ? note('ok', msg) : ''}${body}</main></body></html>`);
    }
    const note = (s, t, cls = '') => `<div class="tdc-callout ${cls}" data-status="${s}" role="status"><div>${esc(t)}</div></div>`;
    const empty = (a, t = '') => `<div class="tdc-empty"><p>${esc(a)}</p>${t ? `<p>${esc(t)}</p>` : ''}</div>`;
    const deny = () => page({ title: 'Not found', status: 404, body: empty('Nothing to see here', 'That page isn’t here, or it isn’t yours to open.') });

    if (!S) {
      const wrong = problem() === 'wrong-key';
      const tile = MANIFEST.tiles.find((t) => t.path === p); if (tile) return json(200, { title: tile.title, value: '', label: 'HR isn’t ready yet', status: 'warn', items: [], link: '/', updated: clock().toISOString() });
      return page({ title: 'HR', status: 503, body: wrong ? empty('HR is locked', 'The storage key doesn’t match the records on this server, so nothing was opened or changed. Restore the Dashboard’s settings backup that goes with these records.') : empty('HR isn’t ready yet', 'It’s waiting for its storage key from the Dashboard. Nothing can be saved until then.') });
    }

    // ---------- data helpers ----------
    const kindOf = (id) => S.kind(id); mine = S.people.all().find((x) => x.login === who.user) || null;
    const toCheck = () => S.licenses.all().filter((c) => !c.confirmed && !c.returned && S.people.get(c.person) && (owner || !(mine && mine.id === c.person)));
    /** The signed-in person's own licenses to renew. Quiet once the new one is waiting to be checked. */
    const mineRenewals = () => (mine ? L.expiring({ people: [S.people.get(mine.id)].filter(Boolean), licenses: S.licenses.all(), kindOf, now }).filter((q) => !q.renewal) : []);
    const expiringNow = () => L.expiring({ people: S.people.all(), licenses: S.licenses.all(), kindOf, now });
    /** What the pages in deskpages.js work with. */
    const kit = () => ({ p, get, post, url, body, me, S, b, esc, now, tz, day: (iso) => D.today(tz, new Date(iso)), desk, owner, mine, page, row, group, chip, empty, field, select, send, json, go, deny, record, kindOf, working, version: VERSION, toCheck, expiringNow, unlinked, licensesOf, recordBody, notSetUp: me.notSetUp, readBody: (n) => readBody(req, n), team, renewals: () => mineRenewals(), asksLogin: (x) => Boolean(x.want && !x.login && working(x) && !(x.accounts || {}).login) });
    const record = (what, x, label, fields, medical) => S.log({ at: clock().toISOString(), user: who.user, name: who.name, what, person: x ? x.id : null, label, ...(fields && fields.length ? { fields } : {}), ...(medical ? { medical: true } : {}) });
    /** Opening someone's record is written down, once per ten minutes for the same page. */
    function viewed(x, label, medical) {
      if (mine && mine.id === x.id && !medical) return; const k = `${who.user} ${x.id} ${label}`; const t = clock().getTime();
      if (t - (seenViews.get(k) || 0) < 6e5) return; if (seenViews.size > 5000) seenViews.clear(); seenViews.set(k, t); record('Viewed', x, label, null, medical);
    }
    // Someone who made their login from an invite (#580): link it to the record the invite was for.
    const team = suite();
    if (team && refsDone !== team.at) {
      refsDone = team.at; const all = S.people.all();
      for (const t of team.people) { const x = t.ref && t.on && all.find((q) => q.id === t.ref); if (!x || x.login || all.some((q) => q.login === t.login)) continue; x.login = t.login; S.people.save(x); S.log({ at: clock().toISOString(), user: 'dashboard', name: 'Dashboard', what: 'Linked the login', person: x.id, label: 'Employee record' }); }
      mine = S.people.all().find((x) => x.login === who.user) || null;
    }
    if (!mine && !(S.settings().seen || {})[who.user]) { const s = S.settings(); s.seen = { ...(s.seen || {}), [who.user]: who.name }; S.saveSettings(s); }
    const nameOf = (id) => { const x = S.people.get(id); return x ? x.name : 'Deleted record'; };

    // The signed-in person, the way the forms side sees them (flow.js, formpages.js).
    me = { ...who, b, tz, me: mine ? S.forms.person(mine.id) : null, page, record, checks: desk ? toCheck().length : 0, renewals: mineRenewals().map((q) => ({ text: `Renew your ${q.kind.name}: ${L.words(q.days).toLowerCase()}`.slice(0, 60), href: `/person/${mine.id}/license?kind=${q.c.kind}`, late: q.step === 'lapsed' })), notSetUp: () => page({ title: 'My record', body: empty('Your record isn’t set up yet', 'The office will add it. Nothing else is needed from you.') }),
      viewed: (id, label, own) => { const x = id && S.people.get(id); if (x) viewed(x, label, own); }, toCheck: () => checkGroup(), recordFiles: (id) => recordFiles(S.people.get(id)),
      savePerson: (id, o) => S.people.save({ ...S.people.get(id), ...o }) };

    // ---------- pieces ----------
    const chip = (t, s) => `<span class="tdc-chip"${s ? ` data-status="${s}"` : ''}>${esc(t)}</span>`;
    const row = ({ href, title, chips = '', side = '', s = '', data = '' }) => `<div class="tdc-row" ${s ? `data-status="${s}"` : ''} ${data}><div class="tdc-row-main"><p class="tdc-row-title">${href ? `<a class="hr-rowlink" href="${b}${href}">${esc(title)}</a>` : esc(title)}</p><div class="tdc-row-chips">${chips}</div></div><div class="tdc-row-side">${side}</div></div>`;
    const group = (t, rows, { none, right = '' } = {}) => `<section class="hr-group"><h3 class="tdc-gh">${esc(t)} <span class="tdc-gcount">${rows.length}</span></h3>${rows.length ? `<div class="tdc-list">${rows.join('')}</div>` : empty(none || 'Nothing here')}</section>${right}`;
    const field = (name, label, v, { type = 'text', hint = '', req = false, max = 120, extra = '' } = {}) => `<label>${esc(label)}${req ? '' : ' <span class="tdc-hint">(optional)</span>'}${hint ? `<span class="tdc-hint">${esc(hint)}</span>` : ''}<input type="${type}" name="${name}" value="${esc(v || '')}" maxlength="${max}" autocomplete="off"${req ? ' required' : ''}${extra}></label>`;
    const select = (name, label, v, opts, hint = '') => `<label>${esc(label)}${hint ? `<span class="tdc-hint">${esc(hint)}</span>` : ''}<select name="${name}">${opts.map(([k, t]) => `<option value="${esc(k)}"${String(v ?? '') === String(k) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    const details = (list) => `<dl class="tdc-details">${list.filter((x) => x[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

    function licenseChips(c) {
      const k = kindOf(c.kind) || { name: '?' }; const out = [];
      if (c.returned) out.push(chip('Sent back', 'alert')); else if (!c.confirmed) out.push(chip('Waiting for the office to check', 'info'));
      if (k.hours) { if (c.hours) out.push(chip(`${c.hours} hours`)); } else if (c.replaced) out.push(chip('Replaced by a newer one')); else if (c.expires) { const q = L.stage(c.expires, now); out.push(chip(L.words(q.days), L.status(q.step))); } else out.push(chip('No end date'));
      if (!c.files.length) out.push(chip('No picture yet')); return { html: out.join(''), s: c.returned ? 'alert' : !c.confirmed ? 'info' : c.replaced || k.hours ? 'new' : L.status(L.stage(c.expires, now).step) };
    }
    /** One person's licenses, the ones that count first, older ones marked as replaced. */
    function licensesOf(x) {
      const all = S.licenses.all().filter((c) => c.person === x.id); const live = new Set(L.current(all, kindOf).map((c) => c.id));
      return all.map((c) => ({ ...c, replaced: Boolean(c.confirmed && !live.has(c.id)) })).sort((p1, q) => (p1.replaced - q.replaced) || (p1.expires || '9999').localeCompare(q.expires || '9999'));
    }
    const licenseRow = (c, title) => { const q = licenseChips(c); return row({ href: `/license/${c.id}`, title, chips: q.html, s: q.s, side: c.expires ? esc(D.show(c.expires)) : '' }); };
    function recordBody(x, self) {
      const ls = licensesOf(x); const em = (x.emergency || []).map((e) => esc([e.name, e.relation, e.phone].filter(Boolean).join(' · '))).join('<br>');
      const bd = x.birthday ? `${D.MONTHS[x.birthday.m - 1]} ${x.birthday.d}` : '';
      return `<section class="tdc-card"><div class="tdc-card-head"><h3>Details</h3>${desk ? `<a class="tdc-btn" href="${b}/person/${x.id}/edit">Edit</a>` : self ? `<a class="tdc-btn" href="${b}/me/edit">Edit my contact details</a>` : ''}</div>${details([['Job title', esc(x.title)], ['Status', chip(STATUS[x.status], x.status === 'active' ? 'ok' : x.status === 'leave' ? 'warn' : x.status === 'applicant' ? 'info' : 'new') + (x.temp ? ` ${chip('Temp')}` : '')], ['Started', x.start ? esc(D.show(x.start)) : ''], ['On leave', x.status === 'leave' && (x.away || x.back) ? `${x.away ? `From ${esc(D.show(x.away))}. ` : ''}${x.back ? `Expected back ${esc(D.show(x.back))}` : ''}` : ''], ['Birthday', esc(bd)], ['Phone', esc(x.phone)], ['Email', esc(x.email)], ['Address', esc(x.address)], ['Emergency contact', em], ['Dashboard login', desk ? esc(x.login || 'None') : '']])}${self && !desk ? '<p class="tdc-hint">Something else wrong or out of date? Tell the office.</p>' : ''}</section>
${group('Licenses and certificates', ls.map((c) => licenseRow(c, (kindOf(c.kind) || {}).name || 'License')), { none: 'None on file yet', right: `<div class="tdc-btn-row hr-above"><a class="tdc-btn tdc-btn-primary" href="${b}/person/${x.id}/license">Add a license or certificate</a></div>` })}`;
    }

    // ---------- home, my record ----------
    /** People in the suite's Settings → People who have no record here yet. */
    const unlinked = () => { if (!team) return []; const taken = new Set(S.people.all().map((x) => x.login)); return team.people.filter((t) => t.on && !taken.has(t.login)); };
    const sameName = (t) => { const l = S.people.all().filter((x) => !x.login && x.status !== 'former' && x.name.toLowerCase() === t.name.toLowerCase()); return l.length === 1 ? l[0] : null; };
    function teamBlock() {
      const l = unlinked(); if (!l.length) return '';
      return group('In the suite, no record yet', l.map((t) => { const x = sameName(t); return `<div class="tdc-row" data-status="info"><div class="tdc-row-main"><p class="tdc-row-title">${esc(t.name)}</p><div class="tdc-row-chips">${t.title ? chip(t.title) : ''}${t.temp ? chip('Temp') : ''}${chip(t.login)}</div></div><div class="tdc-row-act"><form method="post" action="${b}/team"><input type="hidden" name="login" value="${esc(t.login)}"><button class="tdc-btn" type="submit">${x ? 'Link to the record with this name' : 'Add a record'}</button></form></div></div>`; }), { right: l.length > 1 ? `<form class="hr-above" method="post" action="${b}/team"><button class="tdc-btn tdc-btn-primary" type="submit" name="all" value="yes">Add all ${l.length}</button></form>` : '' });
    }
    function addTeam(list) {
      for (const t of list) {
        const old = sameName(t); const x = old ? { ...old, login: t.login } : { id: S.newId(), added: clock().toISOString(), name: t.name, title: t.title, status: 'active', temp: t.temp, exempt: false, start: '', birthday: null, phone: '', email: '', address: '', emergency: [], login: t.login };
        S.people.save(x); record(old ? 'Linked the login' : 'Added', x, 'Employee record'); K.askFor(x.id); if (!old) A.autoSend(x.id);
      }
    }
    /** The new-hire or leaving checklist, offered when it fits. */
    function checkNote(x) {
      const start = (k, t) => `<form method="post" action="${b}/person/${x.id}/checklist"><button class="tdc-btn" type="submit" name="as" value="${k}">${t}</button></form>`; const c = x.checklist;
      if (c) { const n = c.items.filter((i) => !c.done[i.id]).length; return `<section class="tdc-card"><div class="tdc-card-head"><h3>${c.kind === 'leave' ? 'Leaving checklist' : 'New employee checklist'}</h3><a class="tdc-btn" href="${b}/person/${x.id}/checklist">Open</a></div><p class="tdc-hint">${n ? `${n} of ${c.items.length} left` : 'All done. You can close it.'}</p></section>`; }
      if (x.status === 'former') return ''; const fresh2 = x.start && D.daysBetween(x.start, now) < 60; return `<div class="tdc-btn-row hr-gap">${fresh2 || !x.start ? start('start', 'Start the new employee checklist') : ''}${x.status === 'applicant' ? '' : start('leave', 'They’re leaving: start that checklist')}</div>`;
    }
    /** What the office should know about this person's login. */
    function loginNotes(x) {
      if (!team) return ''; const t = x.login && team.people.find((q) => q.login === x.login); const set = '<a href="/settings/people">Settings → People</a>'; const box = (s, h) => `<div class="tdc-callout" data-status="${s}" role="status"><div>${h}</div></div>`;
      if (x.status === 'former') return t && t.on ? box('alert', `Their login still works. Archive it in ${set}.`) : '';
      if (t && !t.on) return box('warn', `Their login is turned off in ${set}.`); if (t && !t.hr) return box('warn', `They can’t open HR Portal yet. Turn it on for them in ${set}.`);
      if (x.login) return ''; const asks = team.people.find((q) => q.asking && q.ref === x.id); if (asks) return box('warn', `They made a login (${esc(asks.login)}) and it waits for your OK. Switch it on in ${set}.`);
      const form = (to, label, first) => (to ? `<form method="post" action="${to}"><input type="hidden" name="name" value="${esc(x.name)}"><input type="hidden" name="ref" value="${x.id}">${to === team.add ? `<input type="hidden" name="login" value="${esc(x.want || '')}">` : ''}<button class="tdc-btn${first ? ' tdc-btn-primary' : ''}" type="submit">${label}</button></form>` : '');
      if (team.invite || team.add) return `<section class="tdc-card"><div class="tdc-card-head"><h3>${x.want ? `Asked for the login “${esc(x.want)}”` : 'No login yet'}</h3>${x.want ? form(team.add, 'Make their login', true) : form(team.invite, 'Invite', true) + form(team.add, 'Make their login', !team.invite)}</div><p class="tdc-hint">${x.want && team.add ? 'Opens Settings with this filled in. Pick what they can use, then Save.' : `Invite makes a link for ${esc(x.name)} to create their own login; you switch it on. It opens only on the office network.`}</p></section>`;
      return '';
    }
    function employees() { // everyone, one record each
      const by = url.searchParams.get('group') === 'title' ? 'title' : 'status'; const people = S.people.all().sort((p1, q) => p1.name.localeCompare(q.name)); const exp = expiringNow();
      const count = { all: people.length, active: 0, leave: 0, temp: 0, applicant: 0, former: 0 }; for (const x of people) { count[x.status]++; if (x.temp && working(x)) count.temp++; }
      const rowOf = (x) => { const mineExp = exp.filter((e) => e.person.id === x.id); const worst = mineExp[0]; const waiting = S.licenses.all().filter((c) => c.person === x.id && !c.confirmed && !c.returned).length;
        return row({ href: `/person/${x.id}`, title: x.name, chips: (x.title ? chip(x.title) : '') + (x.temp ? chip('Temp') : '') + (worst ? chip(`${worst.kind.name}: ${L.words(worst.days).toLowerCase()}`, L.status(worst.step)) : '') + (waiting ? chip(`${waiting} to check`, 'info') : ''), s: worst ? L.status(worst.step) : x.status === 'former' ? 'new' : x.status === 'applicant' ? 'info' : 'ok', side: x.start ? `Since ${esc(D.show(x.start, { month: 'short', year: 'numeric' }))}` : '', data: `data-hr-row="${x.status}${x.temp && working(x) ? ' temp' : ''}" data-hr-find="${esc(`${x.name} ${x.title}`.toLowerCase())}"` }); };
      const groups = by === 'title' ? [...new Set(people.map((x) => x.title || 'No job title'))].sort().map((t) => [t, people.filter((x) => (x.title || 'No job title') === t)]) : Object.entries(STATUS).map(([k, t]) => [t, people.filter((x) => x.status === k)]);
      const tiles = [['all', 'All', 'info'], ['active', 'Active', 'ok'], ['leave', 'On leave', 'warn'], ['temp', 'Temps', 'new'], ['applicant', 'Applicants', 'info'], ['former', 'Former', 'new']].filter(([k]) => k === 'all' || count[k]).map(([k, t, s]) => `<button type="button" class="tdc-stat" data-status="${s}" data-hr-tile="${k}" aria-pressed="${k === 'all'}"><span class="tdc-stat-count">${count[k]}</span> <span class="tdc-stat-label">${t}</span></button>`).join('');
      const seg = [['status', 'Status'], ['title', 'Job title']].map(([k, t]) => `<a href="${b}/people?group=${k}" data-hr-group="${k}"${by === k ? ' aria-current="page"' : ''}>${t}</a>`).join('');
      return page({ title: 'People', current: '/people', help: 'One record for each person. Former employees stay on file.', body: people.length ? `<div class="tdc-btn-row hr-gap"><a class="tdc-btn tdc-btn-primary" href="${b}/person/new">New employee</a></div><div class="tdc-stats tdc-stats-compact">${tiles}</div><div class="tdc-find"><input type="search" id="hr-find" placeholder="Search employees…" aria-label="Search employees" autocomplete="off"></div><p class="hr-by"><span class="tdc-seg-label" id="hr-by">Group by</span> <span class="tdc-seg" role="group" aria-labelledby="hr-by">${seg}</span></p>${groups.filter((g) => g[1].length).map(([t, l]) => group(t, l.map(rowOf))).join('')}<div id="hr-none" hidden>${empty('No one matches', 'Try another name or tile.')}</div>${teamBlock()}` : `${empty('No employees yet', 'Add the first one to begin.')}<div class="tdc-btn-row hr-above"><a class="tdc-btn tdc-btn-primary" href="${b}/person/new">New employee</a></div>${teamBlock()}` });
    }

    // ---------- one person ----------
    const contactFields = (q) => { const e = q.emergency || []; return `${field('phone', 'Phone', q.phone, { type: 'tel', max: 40 })}${field('address', 'Address', q.address, { max: 200 })}
${[0, 1].map((i) => `<fieldset class="hr-three"><legend>Emergency contact ${i + 1}</legend>${field(`en${i}`, 'Name', (e[i] || {}).name, { max: 80 })}${field(`er${i}`, 'Relationship', (e[i] || {}).relation, { max: 40 })}${field(`ep${i}`, 'Phone', (e[i] || {}).phone, { type: 'tel', max: 40 })}</fieldset>`).join('')}`; };
    /** Staff keep their own phone, address and emergency contacts up to date (Ryan, 2026-12-23). */
    const myDetails = (err, v) => page({ title: 'My contact details', status: err ? 400 : 200, err, body: `<form class="tdc-card tdc-form" method="post" action="${b}/me/edit"><input type="hidden" name="rev" value="${mine.rev}">${((q) => (['welcome', 'home'].includes(q) ? `<input type="hidden" name="next" value="${q}">` : ''))(url.searchParams.get('next') || (body && body.get('next')))}${contactFields(v || mine)}<p class="tdc-hint">The office can see that you changed them.</p><div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Save</button><a class="tdc-btn" href="${b}/me/info">Cancel</a></div></form>` });
    const seenLogins = (x) => { const taken = new Set(S.people.all().filter((q) => q.id !== (x && x.id)).map((q) => q.login)); return (team ? team.people.filter((t) => t.on).map((t) => [t.login, t.name]) : Object.entries(S.settings().seen || {})).filter(([u]) => !taken.has(u)); };
    function personForm(x, err, v) {
      const q = v || x || { status: 'active' }; const logins = seenLogins(x); if (q.login && !logins.some(([u]) => u === q.login)) logins.push([q.login, q.login]);
      return page({ title: x ? 'Edit record' : 'New employee', status: err ? 400 : 200, err, current: x ? null : '/person/new', body: `<form class="tdc-card tdc-form" method="post" action="${b}${x ? `/person/${x.id}/edit` : '/person/new'}">${x ? `<input type="hidden" name="rev" value="${x.rev}">` : ''}
${field('name', 'Full name', q.name, { req: true, max: 80 })}${field('title', 'Job title', q.title, { max: 80 })}${select('status', 'Status', q.status, Object.entries(STATUS))}<label class="tdc-toggle"><input type="checkbox" name="temp" value="yes" role="switch"${q.temp ? ' checked' : ''}><span></span> <span>Temp</span></label>${field('start', 'Start date', q.start, { type: 'date' })}<fieldset class="hr-two"><legend>If on leave (dates only, never the reason)</legend>${field('away', 'Leave started', q.away, { type: 'date' })}${field('back', 'Expected back', q.back, { type: 'date' })}</fieldset><label class="tdc-toggle"><input type="checkbox" name="exempt" value="yes" role="switch"${q.exempt ? ' checked' : ''}><span></span> <span>Don’t track required forms (for example, an owner)</span></label>
<fieldset class="hr-two"><legend>Birthday (never the year)</legend>${select('bm', 'Month', q.birthday ? q.birthday.m : '', [['', '—'], ...D.MONTHS.map((t, i) => [i + 1, t])])}${select('bd', 'Day', q.birthday ? q.birthday.d : '', [['', '—'], ...Array.from({ length: 31 }, (_, i) => [i + 1, i + 1])])}</fieldset>
${field('email', 'Email', q.email, { max: 120 })}${contactFields(q)}
${select('login', 'Dashboard login', q.login || '', [['', 'None'], ...logins.map(([u, n]) => [u, `${n} (${u})`])], team ? 'Logins are made in Settings → People.' : 'People appear here after they open HR once.')}
<p class="tdc-hint">No Social Security numbers, birth years, pay or health details here.</p><div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Save</button><a class="tdc-btn" href="${b}${x ? `/person/${x.id}` : '/'}">Cancel</a></div></form>` });
    }
    const SSN = /(^|\D)\d{3}-\d{2}-\d{4}(\D|$)/;
    const readContact = (f) => { const t = (k, n = 80) => String(f.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, n); return { phone: t('phone', 40), address: t('address', 200), emergency: [0, 1].map((i) => ({ name: t(`en${i}`), relation: t(`er${i}`, 40), phone: t(`ep${i}`, 40) })).filter((e) => e.name || e.phone) }; };
    function readPerson(f, x) {
      const t = (k, n = 80) => String(f.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, n); const m = Number(f.get('bm')); const d = Number(f.get('bd'));
      const y = { ...(x || { id: S.newId(), added: clock().toISOString() }), name: t('name'), title: t('title'), status: STATUS[f.get('status')] ? f.get('status') : 'active', temp: Boolean(f.get('temp')), exempt: Boolean(f.get('exempt')), start: t('start'), away: t('away'), back: t('back'), birthday: m && d ? { m, d } : null, email: t('email', 120), login: t('login', 80) || null, ...readContact(f) };
      const bad = y.name.length < 2 ? 'Type the person’s full name.' : y.start && !D.isDay(y.start) ? 'The start date isn’t a real date.' : [y.away, y.back].some((q) => q && !D.isDay(q)) ? 'A leave date isn’t a real date.' : (m || d) && !(m && d) ? 'Choose both the month and the day of the birthday.' : y.birthday && !D.isDay(`2024-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`) ? 'That birthday isn’t a real day.' : SSN.test(JSON.stringify(y)) ? 'That looks like a Social Security number. Please take it out.' : y.login && S.people.all().some((q) => q.login === y.login && q.id !== y.id) ? 'That login already belongs to another record.' : null;
      return { y, bad };
    }
    const LABELS = { name: 'name', title: 'job title', status: 'status', temp: 'temp', exempt: 'required forms', start: 'start date', away: 'leave dates', back: 'leave dates', birthday: 'birthday', phone: 'phone', email: 'email', address: 'address', emergency: 'emergency contact', login: 'login', kind: 'kind', number: 'number', issued: 'issued', expires: 'expires', hours: 'hours', note: 'note' };
    const changed = (p1, q) => Object.keys(LABELS).filter((k) => JSON.stringify(p1[k] ?? null) !== JSON.stringify(q[k] ?? null)).map((k) => LABELS[k]);
    function personPage(x, msg) {
      viewed(x, 'Employee record');
      return page({ title: 'Employee record', msg, head: `<header class="tdc-pagehead"><h2>${esc(x.name)}</h2><span class="tdc-count">${esc(x.title || STATUS[x.status])}</span></header>`,
        body: `${loginNotes(x)}${K.startNote(kit(), x)}${checkNote(x)}${recordBody(x)}${A.personBlock(me, x)}${owner ? `<section class="tdc-card"><div class="tdc-card-head"><h3>Medical part</h3><a class="tdc-btn" href="${b}/person/${x.id}/medical">Open</a></div><p class="tdc-hint">Hepatitis B, accident reports, leave and other health papers. Only the owner can open it, and each time is written in the history.</p></section>` : ''}<div class="tdc-btn-row hr-above"><a class="tdc-btn" href="${b}/history?person=${x.id}">History of this record</a>${owner ? `<a class="tdc-btn" href="${b}/person/${x.id}/zip">Download the whole file (zip)</a>${archive.on() ? `<form method="post" action="${b}/person/${x.id}/zip"><button class="tdc-btn" type="submit">Save the zip to the folder</button></form>` : ''}<a class="tdc-btn" href="${b}/person/${x.id}/delete">Delete this record…</a>` : ''}</div>` });
    }
    function medicalPage(x) {
      viewed(x, 'Medical part', true); const l = S.medical.all().filter((c) => c.person === x.id);
      return page({ title: 'Medical part', head: `<header class="tdc-pagehead"><h2>${esc(x.name)}: medical part</h2><p class="tdc-help">Kept apart from the rest of the file. Only the owner can open this page.</p></header>`, body: group('Medical papers', l.map((c) => row({ href: `/license/${c.id}`, title: (kindOf(c.kind) || {}).name || 'Paper', chips: (c.note ? chip(c.note) : '') + (c.files.length ? '' : chip('No picture yet')), side: c.issued ? esc(D.show(c.issued)) : '' })), { none: 'None on file', right: `<div class="tdc-btn-row hr-above"><a class="tdc-btn tdc-btn-primary" href="${b}/person/${x.id}/license?medical=1">Add a paper</a></div>` }) + A.medicalBlock(me, x) });
    }

    // ---------- one license ----------
    const findLicense = (id) => { const c = S.licenses.get(id); if (c) return { c, medical: false, part: S.licenses }; const m = S.medical.get(id); return m ? { c: m, medical: true, part: S.medical } : null; };
    const mayOpen = ({ c, medical }) => (medical ? owner : desk || Boolean(mine && mine.id === c.person));
    /** Who can vouch for an entry: the owner, or an office manager for anyone but themself. */
    const maySign = (personId) => owner || (desk && !(mine && mine.id === personId));
    function licenseForm(x, c, medical, err, v) {
      const q = v || c || {}; const kinds = S.settings().kinds.filter((k) => Boolean(k.medical) === medical && (k.on || k.id === q.kind));
      const post2 = c ? `/license/${c.id}/edit` : `/person/${x.id}/license`;
      return page({ title: c ? 'Edit entry' : medical ? 'Add a medical paper' : 'Add a license or certificate', status: err ? 400 : 200, err, body: `<form class="tdc-card tdc-form" method="post" action="${b}${post2}"${c ? '' : ' data-hr-withfile'}>${c ? `<input type="hidden" name="rev" value="${c.rev}">` : ''}${medical ? '<input type="hidden" name="medical" value="1">' : ''}<p>For <strong>${esc(x.name)}</strong></p>${select('kind', 'What is it?', q.kind || url.searchParams.get('kind'), [['', 'Choose…'], ...kinds.map((k) => [k.id, k.name])])}${medical ? '' : field('number', 'Number on it', q.number, { max: 60 })}${field('issued', medical ? 'Date' : 'Date issued', q.issued, { type: 'date' })}${medical ? '' : field('expires', 'Expires', q.expires, { type: 'date', hint: 'Leave empty if it never runs out.' }) + field('hours', 'Hours', q.hours, { max: 6, hint: 'For continuing education.', extra: ' inputmode="decimal"' })}${field('note', 'Note', q.note, { max: 200 })}${c ? '' : '<div data-hr-pick hidden><span class="hr-label">The certificate itself</span><label class="hr-attach"><span class="tdc-btn">Choose a PDF or picture</span><input class="tdc-visually-hidden" type="file" multiple accept="application/pdf,image/*"></label><p class="tdc-hint" data-hr-msg role="status">A PDF, or a photo of the card. Up to 4 files, 10 MB each. You can also add it later.</p></div>'}<div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="submit">Save</button><a class="tdc-btn" href="${b}${c ? `/license/${c.id}` : medical ? `/person/${x.id}/medical` : desk ? `/person/${x.id}` : '/me/info'}">Cancel</a></div></form>` });
    }
    function readLicense(f, old, medical) {
      const t = (k, n) => String(f.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, n); const k = kindOf(f.get('kind'));
      const y = { kind: k ? k.id : '', number: medical ? '' : t('number', 60), issued: t('issued', 10), expires: medical ? '' : t('expires', 10), hours: medical ? '' : t('hours', 6), note: t('note', 200) };
      const bad = !k || Boolean(k.medical) !== medical ? 'Choose what it is.' : y.issued && !D.isDay(y.issued) ? 'The date isn’t a real date.' : y.expires && !D.isDay(y.expires) ? 'The expiration date isn’t a real date.' : y.issued && y.expires && y.expires < y.issued ? 'It can’t expire before it was issued.' : y.hours && !/^\d{1,3}(\.\d{1,2})?$/.test(y.hours) ? 'Hours should be a number, like 4 or 1.5.' : /^\D*\d{3}-\d{2}-\d{4}\D*$/.test(y.number) ? 'That looks like a Social Security number. Please take it out.' : null;
      return { y: { ...(old || {}), ...y }, bad };
    }
    function licensePage(hit, msg, err) {
      const { c, medical } = hit; const x = S.people.get(c.person); const k = kindOf(c.kind) || { name: 'License' }; const u = `${b}/license/${c.id}`; viewed(x, k.name, medical);
      const edit = desk || !c.confirmed; const live = medical ? c : licensesOf(x).find((q) => q.id === c.id);
      const pics = c.files.map((fl, i) => (fl.type === 'application/pdf' ? `<p><a class="tdc-tap" href="${u}/file/${i}">Open the PDF (${Math.max(1, Math.round(fl.size / 1024))} KB)</a></p>` : `<a href="${u}/file/${i}"><img class="hr-pic" src="${u}/file/${i}" alt="Picture ${i + 1} of the certificate"></a>`)).join('');
      const check = maySign(c.person) && !medical && !c.confirmed && !c.returned ? `<section class="tdc-card"><h3>Check it</h3><p>Compare the picture with the number and dates above.</p><div class="tdc-btn-row"><form method="post" action="${u}/confirm"><input type="hidden" name="rev" value="${c.rev}"><button class="tdc-btn tdc-btn-primary" type="submit">Confirm</button></form></div><form class="tdc-form hr-above" method="post" action="${u}/return"><input type="hidden" name="rev" value="${c.rev}">${field('why', 'Or send it back: what’s wrong?', '', { req: true, max: 200 })}<div class="tdc-btn-row"><button class="tdc-btn" type="submit">Send it back</button></div></form></section>` : '';
      return page({ title: 'License or certificate', msg, err, status: err ? 400 : 200, head: `<header class="tdc-pagehead"><h2>${medical ? '' : '<span data-icon="certificate"></span> '}${esc(k.name)}</h2><span class="tdc-count">${esc(x.name)}</span></header>`,
        body: `${c.returned ? note('alert', `Sent back by ${c.returned.name}: ${c.returned.why}`) : ''}<section class="tdc-card"><div class="tdc-card-head"><h3>Details</h3>${edit ? `<a class="tdc-btn" href="${u}/edit">Edit</a>` : ''}</div>${medical ? '' : `<div class="tdc-row-chips hr-gap">${licenseChips(live).html}</div>`}${details([['Number', c.number ? `<span class="hr-mono">${esc(c.number)}</span>` : ''], [medical ? 'Date' : 'Issued', c.issued ? esc(D.show(c.issued)) : ''], ['Expires', c.expires ? esc(D.show(c.expires)) : ''], ['Hours', esc(c.hours)], ['Note', esc(c.note)], ['Checked by', c.confirmed ? `${esc(c.confirmed.name)}, ${esc(D.stamp(c.confirmed.at, tz))}` : '']])}</section>
<section class="tdc-card"><h3>Picture or PDF</h3>${pics || '<p class="tdc-hint">None yet.</p>'}${edit && c.files.length < 4 ? `<label class="hr-attach"><span class="tdc-btn tdc-btn-primary">Add a picture or PDF</span><input class="tdc-visually-hidden" type="file" accept="image/*,application/pdf" data-hr-upload="${u}/file"></label><p class="tdc-hint" data-hr-msg role="status">On a phone you can use the camera. Get all four corners in.</p>` : ''}</section>${check}${owner ? `<div class="tdc-btn-row hr-above"><a class="tdc-btn" href="${u}/delete">Delete this entry…</a></div>` : ''}` });
    }
    const deletePage = (title, what, action, needName, err) => page({ title, err, status: err ? 400 : 200, body: `<form class="tdc-card tdc-form" method="post" action="${b}${action}"><p><strong>This can’t be undone.</strong> ${esc(what)}</p>${needName ? field('typed', `Type ${needName} to confirm`, '', { req: true, max: 80 }) : ''}<div class="tdc-btn-row"><button class="tdc-btn tdc-btn-danger" type="submit" name="sure" value="yes">Delete for good</button><a class="tdc-btn" href="${b}${action.replace(/\/delete$/, '')}">Keep it</a></div></form>` });

    // ---------- expiring, history, settings ----------
    const checkGroup = () => { const w = toCheck(); return w.length ? group('Certificates to check', w.map((c) => row({ href: `/license/${c.id}`, title: nameOf(c.person), chips: chip((kindOf(c.kind) || {}).name || 'License'), s: 'info', side: c.expires ? esc(D.show(c.expires)) : '' }))) : ''; };
    /** The record itself for the whole-file zip: a page of details, then each license's pictures. */
    function recordFiles(x) {
      const list = [...licensesOf(x).map((c) => ({ c, dir: 'Licenses and certificates' })), ...S.medical.all().filter((c) => c.person === x.id).map((c) => ({ c, dir: 'Medical' }))]; const nm = (c) => (kindOf(c.kind) || {}).name || 'Paper'; const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
      const items = [{ h: 'Details' }, ...[['Job title', x.title], ['Status', STATUS[x.status] + (x.temp ? ', temp' : '')], ['Started', x.start && D.show(x.start)], ['Birthday', x.birthday && `${D.MONTHS[x.birthday.m - 1]} ${x.birthday.d}`], ['Phone', x.phone], ['Email', x.email], ['Address', x.address], ['Emergency contacts', (x.emergency || []).map((e) => [e.name, e.relation, e.phone].filter(Boolean).join(', ')).join('\n')]].filter((q) => q[1]).map(([label, value]) => ({ label, value }))];
      const table = (t, l) => (l.length ? [{ h: t }, { table: { cols: ['What', 'Number', 'Issued', 'Expires', 'Note'], rows: l.map(({ c }) => [nm(c), c.number || (c.hours ? `${c.hours} hours` : ''), c.issued ? D.show(c.issued) : '', c.expires ? D.show(c.expires) : '', c.note || '']) } }] : []);
      items.push(...table('Licenses and certificates', list.filter((q) => q.dir !== 'Medical')));
      const pdf = (title, i) => makePdf({ title, practice: practice() || 'HR', sub: x.name, items: i, footer: `${title} · ${x.name}`, created: clock() }); const med = table('Medical papers', list.filter((q) => q.dir === 'Medical'));
      return [{ name: 'Employee record.pdf', data: pdf('Employee record', items) }, ...(med.length ? [{ name: 'Medical/Medical papers.pdf', data: pdf('Medical papers', med) }] : []), ...list.flatMap(({ c, dir }) => c.files.map((f, i) => ({ name: `${dir}/${nm(c).replace(/[^\p{L}\p{N} ()-]/gu, ' ').replace(/\s+/g, ' ')} ${c.expires || c.issued || ''} ${c.id.slice(0, 4)}-${i + 1}.${ext[f.type]}`.replace(/  +/g, ' '), data: S.readFile(f.id) })))];
    }
    function expiringPage() {
      const e = expiringNow(); const sets = [['lapsed', 'Lapsed', 'alert'], [30, 'Within 30 days', 'warn'], [60, '31 to 60 days', 'warn'], [90, '61 to 90 days', 'warn']];
      // Opens the office's own text or mail app with the words ready. HR sends nothing by itself.
      const remind = (q) => { const t = `Hi ${q.person.name.split(' ')[0]}, your ${q.kind.name} ${q.days < 0 ? 'ran out on' : 'runs out on'} ${D.show(q.c.expires)}. When you have the new one, add it in HR. Thank you!`; const e2 = (v) => esc(encodeURIComponent(v)); return [q.person.phone && `<a class="tdc-tap hr-remind" href="sms:${esc(q.person.phone.replace(/[^\d+]/g, ''))}?&amp;body=${e2(t)}">Text a reminder</a>`, q.person.email && `<a class="tdc-tap hr-remind" href="mailto:${e2(q.person.email)}?subject=${e2(`Time to renew your ${q.kind.name}`)}&amp;body=${e2(t)}">Email a reminder</a>`].filter(Boolean).join(' '); };
      const rows = (s) => e.filter((q) => q.step === s).map((q) => row({ href: `/license/${q.c.id}`, title: q.person.name, chips: chip(q.kind.name) + chip(L.words(q.days), L.status(q.step)) + (q.renewal ? chip('New one sent in', 'info') : remind(q)), s: L.status(q.step), side: esc(D.show(q.c.expires)) }));
      return page({ title: 'Expiring soon', current: '/expiring', help: 'Licenses and certificates that ran out or will within 90 days. Former employees aren’t counted.', body: checkGroup() + (e.length ? sets.map(([s, t]) => [t, rows(s)]).filter((q) => q[1].length).map(([t, r]) => group(t, r)).join('') : empty('All current', 'Nothing runs out in the next 90 days.')) });
    }
    function historyPage() {
      const only = url.searchParams.get('person'); const l = S.history().filter((h) => (owner || !h.medical) && (!only || h.person === only)).slice(-300).reverse();
      return page({ title: 'History', current: only ? null : '/history', help: 'Who added, changed or opened a record, and when. It names the fields, never what was in them.', body: l.length ? `<div class="tdc-list">${l.map((h) => row({ title: `${h.what}: ${h.label}`, chips: (h.person ? chip(nameOf(h.person)) : '') + (h.fields ? `<span class="tdc-row-sub">${esc(h.fields.join(', '))}</span>` : ''), side: `${esc(h.name)}<br>${esc(D.stamp(h.at, tz))}` })).join('')}</div>${l.length === 300 ? '<p class="tdc-hint">Showing the latest 300.</p>' : ''}` : empty('No history yet') });
    }
    function settingsPage(msg, err) {
      const kinds = S.settings().kinds.filter((k) => owner || !k.medical); const q = A.archiveState();
      const setrow = (n, h, c) => `<div class="tdc-setrow"><div class="tdc-setrow-text"><span class="tdc-setrow-name">${esc(n)}</span><span class="tdc-setrow-help">${esc(h)}</span></div><div class="tdc-setrow-ctl">${c}</div></div>`;
      const law = W.conf(); const lawcard = owner ? `<h3 class="tdc-gh">State and law updates</h3><section class="tdc-card"><form class="tdc-form hr-wide" method="post" action="${b}/settings/law"><div class="tdc-setrows">${setrow('State', 'Where the office is. Law updates and the wording of your forms go by it.', `<select name="state" aria-label="State"><option value="">Choose…</option>${STATES.map(([k, t]) => `<option value="${k}"${law.state === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`)}${setrow('Check for law changes', 'Uses the office’s own Claude key. It sends the state, how many people work here, and your blank forms, never a name or a record.', `<select name="auto" aria-label="Check for law changes"><option value="on">Every month</option><option value="off"${law.auto ? '' : ' selected'}>Only when I ask</option></select>`)}${setrow('Look at your policies too', 'Also sends the policies written in HR (not PDFs) to Claude. Leave it off if a policy names a person, or if someone else owns the wording.', `<label class="tdc-toggle"><input type="checkbox" name="policies" value="on" role="switch" aria-label="Look at your policies too"${law.policies ? ' checked' : ''}><span></span></label>`)}</div><div class="tdc-setsave"><a class="tdc-btn" href="${b}/laws">Open law updates</a><button class="tdc-btn tdc-btn-primary" type="submit">Save</button></div></form></section>` : '';
      const top = `${lawcard}<h3 class="tdc-gh">Forms</h3><section class="tdc-card"><div class="tdc-setrows">${setrow('Required forms', 'Which forms everyone needs, how often, and whether they go out by themselves.', `<a class="tdc-btn" href="${b}/required/list">Change the list</a>`)}${setrow('Checklists and reviews', 'Steps for someone new or leaving, and reminders to do reviews.', `<a class="tdc-btn" href="${b}/settings/lists">Change</a>`)}${owner ? setrow('Sign-up from home', 'A link for someone new to fill in their details on their own phone. Off until the page for it is set up.', `<a class="tdc-btn" href="${b}/settings/signup">Open</a>`) : ''}</div></section>`;
      const copies = owner ? `<h3 class="tdc-gh">Signed copies in your own folder</h3><section class="tdc-card"><div class="tdc-setrows">${q.on ? setrow(`${q.saved} of ${q.all} finished forms saved`, 'Each finished form is saved there as a PDF by itself, by person. These copies aren’t locked the way HR is: anyone who can open the folder can read them, medical and pay forms too. Concerns and complaints are never copied.', q.saved < q.all ? `<form method="post" action="${b}/settings/copies"><button class="tdc-btn" type="submit">Save the missing ones</button></form>` : chip('Up to date', 'ok')) : setrow('Off', 'The folder isn’t connected yet. That’s set up in the office install. Signed forms are safe inside HR either way.', chip('Not connected', 'new'))}</div></section>` : '';
      return page({ title: 'Settings', msg, err, status: err ? 400 : 200, head: '<header class="tdc-pagehead"><h2><a class="tdc-back" href="/settings">‹ Settings</a><span data-icon="settings"></span><span class="tdc-settings-title">Settings</span><span class="tdc-settings-here">HR Portal</span></h2><p class="tdc-help">Required forms, signed copies, and the kinds of licenses the office keeps. License reminders come at 90, 60 and 30 days, and when one lapses.</p></header>',
        body: `${top}<h3 class="tdc-gh">Licenses and certificates</h3><section class="tdc-card"><div class="tdc-setrows">${kinds.map((k) => `<div class="tdc-setrow${k.on ? '' : ' is-off'}"><div class="tdc-setrow-text"><span class="tdc-setrow-name">${esc(k.name)}</span>${k.medical ? '<span class="tdc-setrow-help">Medical: owner only</span>' : ''}</div><div class="tdc-setrow-ctl"><form method="post" action="${b}/settings"><input type="hidden" name="kind" value="${k.id}"><button class="tdc-switch" type="submit" name="on" value="${k.on ? 'no' : 'yes'}" role="switch" aria-checked="${k.on}" aria-label="${k.on ? 'Turn off' : 'Turn on'} ${esc(k.name)}"><span></span></button></form></div></div>`).join('')}</div></section>
${copies}<h3 class="tdc-gh">Add another kind</h3><section class="tdc-card"><form class="tdc-form" method="post" action="${b}/settings">${field('name', 'Name', '', { req: true, max: 60 })}${owner ? '<label class="tdc-toggle"><input type="checkbox" name="medical" value="yes" role="switch"><span></span> <span>Medical (owner only)</span></label>' : ''}<div class="tdc-setsave"><button class="tdc-btn tdc-btn-primary" type="submit">Add</button></div></form></section>` });
    }

    // ---------- law updates (owner) ----------
    function lawsPage(msg, err) {
      const d = W.get(); const c = W.conf(); const act = (u, l, k = '', name = 'as', v = '') => `<button class="tdc-btn${k}" type="submit" formaction="${b}${u}" name="${name}" value="${v}">${l}</button>`; const fresh2 = d.items.filter((x) => x.status === 'new'); const words = d.changes.filter((x) => x.status === 'new'); const old = d.items.filter((x) => x.status !== 'new').slice(-40).reverse(); const own = Object.keys(d.edits || {});
      const links = (ids) => ids.map((id) => { const f = W.formOf(id); return f ? `<a href="${b}${f.own ? `/policies/${f.own}` : `/blank/${id}`}">${esc(f.title)}</a>` : ''; }).filter(Boolean).join(', ');
      const card = (x) => `<section class="tdc-card"><h3>${esc(x.title)}</h3><p class="tdc-row-chips hr-gap">${chip(x.effective ? `${x.effective < now ? 'Since' : 'Starts'} ${D.show(x.effective)}` : 'Start date not known', x.effective && x.effective >= now ? 'warn' : 'info')}${x.official ? chip('Government source', 'ok') : chip('Not confirmed on a government page', 'warn')}${x.adviser ? chip('Ask an adviser first', 'warn') : ''}</p><p>${esc(x.changed)}</p><p><strong>Does it apply?</strong> ${esc(x.applies)}</p><p><strong>What to do:</strong> ${esc(x.todo)}</p>${x.forms.length ? `<p><strong>Forms it touches:</strong> ${links(x.forms)}</p>` : ''}${x.url ? `<p><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Read the source</a></p>` : ''}<form method="post" class="tdc-btn-row">${act(`/laws/item/${x.id}`, 'Done', ' tdc-btn-primary', 'as', 'done')}${act(`/laws/item/${x.id}`, 'Not for us', '', 'as', 'skipped')}</form></section>`;
      const word = (x) => { const f = W.formOf(x.form); return `<form class="tdc-card tdc-form hr-wide" method="post"><h3>${esc(f ? f.title : x.form)}</h3><p>${esc(x.why)}</p><div><span class="hr-label">Now</span><p>${esc(x.was)}</p></div><label>Suggested (you can change it)<textarea name="text" rows="4" maxlength="2000">${esc(x.text)}</textarea></label><div class="tdc-btn-row">${act(`/laws/word/${x.id}`, 'Use this wording', ' tdc-btn-primary', 'as', 'use')}${act(`/laws/word/${x.id}`, 'Leave it as it is', '', 'as', 'leave')}</div></form>`; };
      const state = W.running() ? '<div class="tdc-callout" data-status="info" role="status" data-hr-running><div>Checking now. It can take several minutes. You can leave this page.</div></div>' : '';
      const top = !c.state ? `<section class="tdc-card"><p><strong>Choose the office’s state first.</strong></p><a class="tdc-btn tdc-btn-primary" href="${b}/settings">Open HR Portal settings</a></section>`
        : `<section class="tdc-card"><p><strong>${esc(stateName(c.state))}.</strong> ${d.at && d.state === c.state ? `Last checked ${esc(D.stamp(d.at, tz))}.` : 'Not checked yet.'} ${c.auto ? 'Checked every month.' : 'Checked only when you ask.'}</p>${d.notReached && d.state === c.state ? `<p class="tdc-hint">Couldn’t check: ${esc(d.notReached)}</p>` : ''}${d.missed && d.state === c.state ? `<p class="tdc-hint">${d.missed} forms weren’t looked at. Check again to finish.</p>` : ''}<p class="tdc-hint">Found by AI on the web. It can miss things or get them wrong, and it isn’t legal advice. Read the source, and ask an HR adviser before changing anything important.</p>${W.running() ? '' : W.ready() ? `<form method="post" action="${b}/laws/check"><button class="tdc-btn tdc-btn-primary" type="submit">Check now</button></form>` : '<p>Add the office’s Claude key in <a href="/settings/connections">Dashboard → Settings → Connections</a> to use this.</p>'}</section>`;
      return page({ title: 'Law updates', current: '/laws', help: 'Changes in employment law for your state, and wording to match. Nothing changes until you say so.', msg, err, status: err ? 400 : 200, body: `${d.error && !W.running() ? note('alert', d.error) : ''}${state}${top}${fresh2.length ? `<h3 class="tdc-gh">New <span class="tdc-gcount">${fresh2.length}</span></h3>${fresh2.map(card).join('')}` : d.at && d.state === c.state && !words.length ? empty('Nothing waiting for you') : ''}${words.length ? `<h3 class="tdc-gh">Suggested wording <span class="tdc-gcount">${words.length}</span></h3>${words.map(word).join('')}` : ''}${own.length ? group('Forms with your own wording', own.map((id) => { const f = W.formOf(id); return `<div class="tdc-row"><div class="tdc-row-main"><p class="tdc-row-title">${esc(f ? f.title : id)}</p></div><div class="tdc-row-act"><a class="tdc-btn" href="${b}/blank/${id}">See it</a><form method="post" action="${b}/laws/undo"><input type="hidden" name="form" value="${esc(id)}"><button class="tdc-btn" type="submit">Go back to the original</button></form></div></div>`; })) : ''}${old.length ? group('Earlier', old.map((x) => row({ title: x.title, chips: chip(x.status === 'done' ? 'Done' : 'Not for us', x.status === 'done' ? 'ok' : 'new'), side: x.effective ? esc(D.show(x.effective)) : '' }))) : ''}` });
    }
    function lawsRoute() {
      if (p === '/laws' && get) return lawsPage(url.searchParams.get('saved') ? 'Saved.' : ''); if (!post) return deny();
      if (p === '/laws/check') { if (!W.ready()) return lawsPage('', 'There’s no Claude key yet.'); if (W.start()) record('Started', null, 'Law check'); return go('/laws'); }
      if (p === '/laws/undo') { const f = W.formOf(body.get('form')); if (!f || !W.undo(f.id)) return deny(); record('Back to the original wording', null, f.title, null, true); return go('/laws?saved=1'); }
      const q = p.match(/^\/laws\/(item|word)\/([a-f0-9]{20})$/); if (!q) return deny();
      if (q[1] === 'item') { const x = W.decide(q[2], body.get('as') === 'done' ? 'done' : 'skipped'); if (!x) return deny(); return go('/laws?saved=1'); }
      const use = body.get('as') === 'use'; const r = W.answer(q[2], use, body.get('text'), who); if (typeof r === 'string') return lawsPage('', r); const own2 = use && W.formOf(r.form); if (use) record('Changed the wording', null, own2.title, null, !own2.own); return go(own2 && own2.own ? `/policies/${own2.own}?saved=1` : '/laws?saved=1');
    }

    // ---------- routes ----------
    if (p === '/tiles/expiring' && get) {
      if (!desk) return json(403, { error: 'Not allowed' }); const e = expiringNow(); const lapsed = e.filter((q) => q.step === 'lapsed').length;
      // Home screens can face patients: the kind of license and the days, never the person.
      return json(200, { title: 'Expiring soon', value: String(e.length), label: lapsed ? `${lapsed} lapsed` : e.length === 1 ? 'license or certificate' : 'licenses and certificates', status: lapsed ? 'alert' : e.length ? 'warn' : 'ok', items: e.slice(0, 8).map((q) => ({ text: `${q.kind.name}: ${L.words(q.days).toLowerCase()}`.slice(0, 60), href: '/expiring' })), link: '/expiring', updated: clock().toISOString() });
    }
    const upload = p.match(/^\/license\/([a-f0-9]{20})\/file$/);
    const attach = /^\/doc\/[a-f0-9]{20}\/file$/.test(p) || p === '/import/add' || /^\/person\/[a-f0-9]{20}\/i9\/add$/.test(p);
    const body = post && !upload && !attach ? new URLSearchParams((await readBody(req, 1024 * 1024)).toString('utf8')) : null; sent = body;
    const fresh = (x) => { if (String(body.get('rev')) !== String(x.rev)) no('Someone else changed this since you opened it. Please look again.'); };

    if (p === '/people' && get) return desk ? employees() : deny();
    if (p === '/team' && post) { if (!desk) return deny(); const l = unlinked().filter((t) => body.get('all') || t.login === body.get('login')); if (!l.length) return deny(); addTeam(l); return go('/people'); }
    if (p === '/me/edit') {
      if (!mine) return deny(); if (get) return myDetails(); const y = { ...mine, ...readContact(body) };
      try { fresh(mine); } catch (e) { return myDetails(e.message); } if (SSN.test(JSON.stringify(y))) return myDetails('That looks like a Social Security number. Please take it out.', y);
      const f = changed(mine, y); if (f.length) { S.people.save(y); record('Changed their own', y, 'Contact details', f); } return go({ welcome: '/welcome?saved=1', home: '/?saved=1' }[body.get('next')] || '/me/info?saved=1');
    }
    if (p === '/settings/copies' && post) { if (!owner) return deny(); A.sweep(); return go('/settings'); }
    if (p === '/tiles/laws' && get) { if (!owner) return json(403, { error: 'Not allowed' }); const n = W.newCount(); const c = W.conf(); return json(200, { title: 'HR law updates', value: c.state ? String(n) : '', label: !c.state ? 'Choose your state' : n === 1 ? 'thing to look at' : 'things to look at', status: n || !c.state ? 'warn' : 'ok', items: [], link: '/laws', updated: clock().toISOString() }); }
    if (p === '/settings/law' && post) {
      if (!owner) return deny(); const st = body.get('state') || ''; if (st && !stateName(st)) return settingsPage('', 'Choose a state from the list.'); const s = S.settings(); const was = (s.law || {}).state || HOME; s.law = { state: st, auto: body.get('auto') !== 'off', policies: body.get('policies') === 'on' };
      if (st) for (const k of s.kinds) for (const what of ['dental license', 'dental hygiene license']) if (k.name === `${stateName(was)} ${what}`) k.name = `${stateName(st)} ${what}`; // the starting names follow the state
      S.saveSettings(s); record('Changed', null, 'State and law updates'); return go('/settings?saved=1');
    }
    if (p === '/laws' || p.startsWith('/laws/')) return owner ? lawsRoute() : deny();
    const own = await K.handle(kit()); if (own !== false) return own;
    const done = await A.handle({ p, get, post, url, body, who: me, send, json, go, deny, readFile: () => readBody(req, MAX_FILE) }); if (done !== false) return done;
    if (p === '/expiring' && get) return desk ? expiringPage() : deny();
    if (p === '/history' && get) return desk ? historyPage() : deny();
    if (p === '/settings') {
      if (!desk) return deny(); if (get) return settingsPage(url.searchParams.get('saved') ? 'Saved.' : ''); const s = S.settings(); const k = s.kinds.find((q) => q.id === body.get('kind'));
      if (body.get('kind')) { if (!k || (k.medical && !owner)) return deny(); k.on = body.get('on') === 'yes'; record(k.on ? 'Turned on' : 'Turned off', null, k.name, null, k.medical); } else {
        const name = String(body.get('name') || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (name.length < 2) return settingsPage('', 'Type a name.'); if (s.kinds.some((q) => q.name.toLowerCase() === name.toLowerCase() && (owner || !q.medical))) return settingsPage('', 'That’s already on the list.');
        const medical = owner && Boolean(body.get('medical')); s.kinds.push({ id: S.newId(), name, on: true, ...(medical ? { medical } : {}) }); record('Added kind', null, name, null, medical);
      }
      S.saveSettings(s); return go('/settings?saved=1');
    }
    if (p === '/person/new') {
      if (!desk) return deny(); if (get) return personForm(null); const { y, bad } = readPerson(body, null); if (bad) return personForm(null, bad, y);
      S.people.save(y); record('Added', y, 'Employee record'); K.askFor(y.id); A.autoSend(y.id); return go(`/person/${y.id}`);
    }
    const m = p.match(/^\/person\/([a-f0-9]{20})(?:\/(edit|license|medical|delete))?$/);
    if (m) {
      const x = S.people.get(m[1]); const act = m[2]; if (!x || !(desk || (mine && mine.id === x.id))) return deny();
      if (!act && get) return desk ? personPage(x, url.searchParams.get('saved') ? 'Saved.' : url.searchParams.get('zip') ? 'The zip is in your folder.' : url.searchParams.get('packet') ? 'All signed.' : /^\d{1,3}$/.test(url.searchParams.get('sent') || '') ? `${url.searchParams.get('sent')} ${url.searchParams.get('sent') === '1' ? 'form' : 'forms'} sent. ${x.login ? 'They’ll see them on their HR page.' : 'They have no login yet: open each one here to sign together on this device.'}` : '') : go('/me/info');
      if (act === 'edit') {
        if (!desk) return deny(); if (get) return personForm(x); const { y, bad } = readPerson(body, x);
        try { fresh(x); } catch (e) { return personForm(x, e.message); } if (bad) return personForm(x, bad, y);
        const f = changed(x, y); if (f.length) { S.people.save(y); record('Changed', y, 'Employee record', f); if (x.title !== y.title || x.status !== y.status) K.askFor(y.id); A.autoSend(y.id); A.tidy(y.id); } return go(`/person/${x.id}?saved=1`);
      }
      if (act === 'medical') return owner && get ? medicalPage(x) : deny();
      if (act === 'license') {
        const medical = (get ? url.searchParams : body).get('medical') === '1'; if (medical && !owner) return deny(); if (get) return licenseForm(x, null, medical);
        const { y, bad } = readLicense(body, null, medical); const quiet = body.get('reply') === 'json'; if (bad) return quiet ? json(400, { ok: false, message: bad }) : licenseForm(x, null, medical, bad, y); const at = clock().toISOString();
        const c = { ...y, id: S.newId(), person: x.id, files: [], added: at, addedBy: who.user, confirmed: medical || maySign(x.id) ? { user: who.user, name: who.name, at } : null };
        (medical ? S.medical : S.licenses).save(c); record('Added', x, kindOf(c.kind).name, null, medical); return quiet ? json(200, { ok: true, url: `${who.base}/license/${c.id}` }) : go(`/license/${c.id}`);
      }
      if (act === 'delete') {
        if (!owner) return deny(); if (A.mustKeep(me, x.id)) return page({ title: 'Delete this record?', body: empty('This record can’t be deleted', 'It holds papers that have to be kept. Set the status to Former instead.') });
        const what = 'The record, its licenses, forms, medical part and pictures are removed. Copies already in your own folder stay there. The history keeps a line saying it was deleted. For someone who left, set the status to Former instead.';
        if (get) return deletePage('Delete this record?', what, `/person/${x.id}/delete`, x.name); if (String(body.get('typed') || '').trim().toLowerCase() !== x.name.toLowerCase()) return deletePage('Delete this record?', what, `/person/${x.id}/delete`, x.name, 'The name doesn’t match.');
        for (const f of x.i9 || []) S.removeFile(f.id);
        for (const part of [S.licenses, S.medical]) for (const c of part.all().filter((q) => q.person === x.id)) { c.files.forEach((f) => S.removeFile(f.id)); part.remove(c.id); } A.removeAll(x.id); S.people.remove(x.id); record('Deleted', x, 'Employee record'); return go('/people');
      }
    }
    const lm = p.match(/^\/license\/([a-f0-9]{20})(?:\/(edit|confirm|return|delete|file))?(?:\/(\d))?$/);
    if (lm) {
      const hit = findLicense(lm[1]); if (!hit || !mayOpen(hit)) return deny(); const { c, medical, part } = hit; const x = S.people.get(c.person); const act = lm[2]; const label = (kindOf(c.kind) || {}).name || 'License'; const canEdit = desk || !c.confirmed;
      if (!act && get) return licensePage(hit, url.searchParams.get('saved') ? 'Saved.' : '');
      if (act === 'file' && lm[3] && get) { const f = c.files[Number(lm[3])]; if (!f) return deny(); viewed(x, `${label} (picture)`, medical); return send(200, S.readFile(f.id), f.type, { 'Content-Disposition': f.type === 'application/pdf' ? 'attachment; filename="certificate.pdf"' : 'inline' }); }
      if (act === 'file' && !lm[3] && post) {
        try {
          if (!canEdit) no('This one was already checked. Add a new entry instead.'); const buf = await readBody(req, MAX_FILE); const kind = KINDS_OF_FILE.find((k) => k[1](buf)); if (!kind) no('Use a photo (JPG or PNG) or a PDF.');
          const now2 = part.get(c.id); if (now2 && now2.confirmed && !desk) no('This one was already checked. Add a new entry instead.'); if (!now2 || now2.files.length >= 4) no('This entry already has 4 files.'); const id = S.saveFile(buf); now2.files.push({ id, type: kind[0], size: buf.length }); if (now2.returned) now2.returned = null; if (!medical && now2.confirmed && !maySign(x.id)) now2.confirmed = null; part.save(now2); record('Added picture', x, label, null, medical); return json(200, { ok: true });
        } catch (e) { if (e instanceof Refused) return json(400, { ok: false, message: e.message }); throw e; }
      }
      if (act === 'edit') {
        if (!canEdit) return deny(); if (get) return licenseForm(x, c, medical); const { y, bad } = readLicense(body, c, medical);
        try { fresh(c); } catch (e) { return licenseForm(x, c, medical, e.message); } if (bad) return licenseForm(x, c, medical, bad, y); if (y.returned) y.returned = null;
        if (!medical && y.confirmed && !maySign(x.id) && changed(c, y).length) y.confirmed = null;
        const f = changed(c, y); part.save(y); if (f.length) record('Changed', x, label, f, medical); return go(`/license/${c.id}?saved=1`);
      }
      if ((act === 'confirm' || act === 'return') && post) {
        if (!desk || medical || c.confirmed) return deny(); if (!maySign(c.person)) return licensePage(hit, '', 'Someone else has to check your own.');
        try { fresh(c); } catch (e) { return licensePage(hit, '', e.message); }
        if (act === 'confirm') { c.confirmed = { user: who.user, name: who.name, at: clock().toISOString() }; c.returned = null; } else { const why = String(body.get('why') || '').trim().slice(0, 200); if (!why) return licensePage(hit, '', 'Say what’s wrong.'); c.returned = { name: who.name, why, at: clock().toISOString() }; }
        part.save(c); record(act === 'confirm' ? 'Confirmed' : 'Sent back', x, label); return go(`/license/${c.id}?saved=1`);
      }
      if (act === 'delete') {
        if (!owner) return deny(); if (get) return deletePage('Delete this entry?', 'The entry and its pictures are removed. An old license can simply stay: it is marked as replaced.', `/license/${c.id}/delete`); if (body.get('sure') !== 'yes') return deny();
        c.files.forEach((f) => S.removeFile(f.id)); part.remove(c.id); record('Deleted', x, label, null, medical); return go(`/person/${x.id}${medical ? '/medical' : ''}`);
      }
    }
    return deny();
  }
  const readBody = (req, limit) => new Promise((resolve, reject) => { const c = []; let n = 0; let over = false; req.on('data', (x) => { n += x.length; if (n > limit) { over = true; c.length = 0; } else if (!over) c.push(x); }); req.on('end', () => (over ? reject(new Refused(`That file is too large (the limit is ${Math.round(limit / 1048576) || 1} MB).`)) : resolve(Buffer.concat(c)))); req.on('error', reject); });

  const server = http.createServer((req, res) => {
    const t0 = Date.now(); let user = '-';
    // CONTRACT §8: path only. No query strings, bodies, names, or record ids.
    res.on('finish', () => log({ time: new Date().toISOString(), user, method: req.method, path: req.url.split('?')[0].replace(/[a-f0-9]{20}/g, ':id'), status: res.statusCode, ms: Date.now() - t0 }));
    const plain = (status, t) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(t); };
    if (req.url === '/health' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, version: VERSION, contract: 1 })); return; }
    const s = getSecret(); const who = goodKey(s) ? verifyTdcRequest(s, req, Date.now(), { withUnlock: true }) : null; if (!who || !who.user) { req.resume(); plain(401, 'Unauthorized'); return; }
    user = who.user;
    handle(req, res, who).catch((err) => { if (!(err instanceof Refused)) log({ time: new Date().toISOString(), event: 'error', code: err.code || err.name }); if (res.headersSent) res.destroy(); else plain(err instanceof Refused ? 400 : 500, err instanceof Refused ? err.message : 'Something went wrong. Nothing was saved. Please go back and try again.'); });
  });
  return { server, signups: () => (forms() ? signNow.poll() : Promise.resolve(0)), laws: () => { forms(); return lawsNow; }, sweep: () => { const f = forms(); if (!f) return 0; if (lawsNow.due()) lawsNow.start(); return f.sweep(); }, listen: (...a) => server.listen(...a), close: (cb) => { server.close(cb); server.closeAllConnections(); } };
}
module.exports = { createApp, MANIFEST, VERSION };
