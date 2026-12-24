'use strict';
// Office Tasks (TDC Office module): the HTTP side. Pages, the data calls the page makes, the
// Dashboard tiles and the manifest. CONTRACT.md (dental-office-suite/plan) version 1.
//
// The page (public/tasks.js) is the Hostinger app's page, moved here: it reads and writes the same
// collections (tasks, log, settings) through POST /api, with the same operations as the Hostinger
// app's api.php (get, query, multi, set, add, update, delete, batch, rev). Who is asking comes from
// the Dashboard's signed headers (CONTRACT §3); there is no login of its own.
//
// Who may do what (Ryan, 2026-12-13): everyone logs tasks (and ticks subtasks, and removes their own
// log entries); owners and admins also add, edit and delete tasks, change settings, import, reset,
// and remove anyone's log entries.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { verifyTdcRequest, hasRole, officeFromHeaders } = require('./tdc-verify');
const { Refused, isObj } = require('./store');
const Sched = require('../public/sched');

const VERSION = require('../package.json').version;
const ALL_ROLES = ['owner', 'admin', 'doctor', 'hygienist', 'assistant', 'front'];
const EDIT_ROLES = ['owner', 'admin'];

// CONTRACT §4.
const MANIFEST = {
  contract: 1,
  id: 'tasks',
  name: 'Office Tasks',
  version: VERSION,
  description: 'The office checklist: daily, weekly, monthly, quarterly and yearly tasks, downtime chores and the completion log',
  icon: 'checklist',
  roles: ALL_ROLES,
  nav: [
    { label: 'Today', path: '/' },
    { label: 'All tasks', path: '/#all' },
    { label: 'Log', path: '/#history' },
  ],
  tiles: [
    { id: 'overdue', title: 'Overdue tasks', path: '/tiles/overdue', roles: ALL_ROLES, refreshSeconds: 300 },
    { id: 'due-week', title: 'Due this week', path: '/tiles/due-week', roles: ALL_ROLES, refreshSeconds: 300 },
  ],
  opendental: 'none',
  settings: { path: '/settings', description: 'Schedule rules, import a backup, export, reset', roles: EDIT_ROLES },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Letters after a name that aren't part of it ("Ryan Millet DDS" is RM, not RD).
const SUFFIX = /^(dds|dmd|md|rdh|rda|cda|efda|edda|lda|rn|np|pa|phd|ms|mba|bs|ba|jr|sr|ii|iii|iv)$/i;

/** Initials for the log, from the Dashboard's display name ("Jane Smith" → "JS"). */
function initialsOf(who) {
  const words = String(who.name || '').split(',')[0].normalize('NFKD').replace(/[^\p{L}\s'-]/gu, '').split(/[\s-]+/).filter(Boolean);
  while (words.length > 1 && SUFFIX.test(words[words.length - 1])) words.pop();
  if (words.length > 2 && /^(dr|mr|mrs|ms|miss)$/i.test(words[0])) words.shift();
  let s = words.length >= 2 ? words[0][0] + words[words.length - 1][0] : words.length ? words[0].slice(0, 2) : String(who.user || '').replace(/[^A-Za-z]/g, '').slice(0, 2);
  s = s.toUpperCase().slice(0, 4);
  return s || '?';
}
const canEdit = (who) => hasRole(who, EDIT_ROLES);

// ---------- the page ----------
const STATIC = {
  'tasks.js': 'text/javascript; charset=utf-8',
  'sched.js': 'text/javascript; charset=utf-8',
  'tasks.css': 'text/css; charset=utf-8',
};

function actions(b, edit) {
  // DESIGN.md §2 header buttons: lists navy, new = accent, log olive, tool cyan. tasks.js keeps aria-current.
  return `<nav class="tdc-actions" aria-label="Page actions">
<a class="tdc-hbtn" data-kind="list" data-icon="list" data-pagekey="all" href="${b}/#all">All tasks</a>
${edit ? `<a class="tdc-hbtn" data-kind="new" data-icon="plus" data-pagekey="new" href="${b}/#all/edit">New task</a>\n` : ''}<a class="tdc-hbtn" data-kind="log" data-icon="history" data-pagekey="history" href="${b}/#history">Log</a>
</nav>`;
}

function page(who, { settings = false } = {}) {
  const b = esc(who.base);
  const edit = canEdit(who);
  const stats = settings ? '' : `<nav class="tdc-stats" role="tablist" aria-label="Show">
<button class="tdc-stat" role="tab" id="pt-today" data-tab="today" data-status="accent" aria-selected="true"><span class="tdc-stat-count">–</span> <span data-icon="bell"></span><span class="tdc-stat-label">Today</span></button>
<button class="tdc-stat" role="tab" id="pt-over" data-tab="over" data-status="alert" aria-selected="false"><span class="tdc-stat-count">–</span> <span data-icon="alert"></span><span class="tdc-stat-label">Overdue</span></button>
<button class="tdc-stat" role="tab" id="pt-soon" data-tab="soon" data-status="warn" aria-selected="false"><span class="tdc-stat-count">–</span> <span data-icon="clock"></span><span class="tdc-stat-label" data-short="Soon">Due soon</span></button>
<button class="tdc-stat" role="tab" id="pt-new" data-tab="new" data-status="new" aria-selected="false"><span class="tdc-stat-count">–</span> <span data-icon="pending"></span><span class="tdc-stat-label" data-short="New">Not started</span></button>
<button class="tdc-stat" role="tab" id="pt-ok" data-tab="ok" data-status="ok" aria-selected="false"><span class="tdc-stat-count">–</span> <span data-icon="check"></span><span class="tdc-stat-label" data-short="Done">Completed</span></button>
</nav>`;
  const find = settings ? '' : `<div class="tdc-find" id="findBar"><input id="tq" type="search" placeholder="Search tasks and subtasks…" aria-label="Search tasks" autocomplete="off" enterkeyhint="search"><select id="tfreq" aria-label="Show frequency"><option value="">All frequencies</option></select></div>`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${settings ? 'Settings › Office Tasks' : 'Today · Office Tasks'}</title>
<link rel="stylesheet" href="/shared/tdc.css">
<link rel="stylesheet" href="${b}/static/tasks.css?v=${esc(VERSION)}">
<script src="/shared/shell.js" defer></script>
<script src="${b}/static/sched.js?v=${esc(VERSION)}" defer></script>
<script src="${b}/static/tasks.js?v=${esc(VERSION)}" defer></script>
</head>
<body data-module="tasks" data-base="${b}" data-view-mode="${settings ? 'settings' : 'main'}">
<main class="tdc-main">
<h1 class="tdc-visually-hidden">${settings ? 'Office Tasks settings' : 'Office Tasks'}</h1>
${actions(b, edit)}
${stats}
<header class="tdc-pagehead" id="pageHead"><h2>${settings ? '<a class="tdc-back" href="/settings">‹ Settings</a><span data-icon="settings"></span><span class="tdc-settings-title">Settings</span><span class="tdc-settings-here" id="phTitle">Office Tasks</span>' : '<span id="phIcon" aria-hidden="true"></span><span id="phTitle">Office Tasks</span>'}</h2><span class="tdc-count" id="phN"></span><p class="tdc-help" id="phSub">${settings ? 'Clinic days, schedule rules, tasks, import and export, and resets. Owners and admins only.' : 'Everything that needs attention today.'}</p></header>
${find}
<div id="view"><div class="tdc-empty"><p>Loading the checklist…</p>Tasks, statuses and the completion log appear here in a moment.</div></div>
</main>
</body></html>`;
}

function notAllowedPage(who) {
  const b = esc(who.base);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Not allowed · Office Tasks</title>
<link rel="stylesheet" href="/shared/tdc.css">
<script src="/shared/shell.js" defer></script>
</head>
<body data-module="tasks">
<main class="tdc-main">
<div class="tdc-empty"><p>Only owners and admins can change these settings</p><a href="${b}/">Back to Office Tasks</a></div>
</main>
</body></html>`;
}

// ---------- tiles (CONTRACT §5) ----------
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function fmtDay(s, weekday) {
  const [y, m, d] = s.split('-').map(Number);
  const x = new Date(y, m - 1, d);
  return weekday ? DOW[x.getDay()] : `${MON[m - 1]} ${d}`;
}
/** One short line (CONTRACT §5: at most 60 characters shown): the name is cut, the date stays. */
function line(name, tail) {
  const room = 60 - tail.length - 3;
  const n = name.length > room ? `${name.slice(0, Math.max(8, room - 1)).trimEnd()}…` : name;
  return `${n} · ${tail}`;
}

function createApp({ secret, store, log = () => {}, now = () => new Date() }) {
  const getSecret = typeof secret === 'function' ? secret : () => secret;
  if (typeof secret !== 'function' && (!secret || secret.length < 64)) throw new Error('MODULE_SECRET must be at least 64 hex characters (32 random bytes).');

  /** Clinic days: the Dashboard's office days (CONTRACT §3), else this module's own setting, else every day. */
  function clinicDays(office) {
    if (office && Array.isArray(office.days) && office.days.length) return office.days;
    const c = store.get('settings', 'clinic');
    return c && Array.isArray(c.days) && c.days.length ? c.days : null;
  }

  function schedule(office) {
    const resets = store.get('settings', 'resets') || {};
    const C = {
      tasks: store.all('tasks'),
      log: store.query('log', { orderBy: ['at', 'desc'], limit: 1000 }).map((d) => ({ id: d.id, ...d.data })),
      resets: isObj(resets) ? resets : {},
      clinic: clinicDays(office),
      RULE: Sched.rulesFrom(store.get('settings', 'rules')),
      now,
    };
    return Sched.make(C);
  }

  let tileCache = null; // { key, at, value }: tiles are the same for everyone, cached for 30 s
  function tiles(office) {
    const key = `${store.rev()}|${JSON.stringify(clinicDays(office))}|${isoDay(now())}`;
    if (tileCache && tileCache.key === key && Date.now() - tileCache.at < 30000) return tileCache.value;
    const k = schedule(office);
    const today = isoDay(now());
    const w = now(); w.setDate(w.getDate() + 6);
    const week = isoDay(w);
    const over = []; const soon = [];
    for (const t of k.overdueDates()) {
      if (t.over <= today) over.push(t);
      else if (t.due <= week) soon.push(t);
    }
    const byDue = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
    over.sort(byDue); soon.sort(byDue);
    const value = { over, soon, today, updated: now().toISOString() };
    tileCache = { key, at: Date.now(), value };
    return value;
  }

  function tileJson(id, office) {
    const { over, soon, today, updated } = tiles(office);
    if (id === 'overdue') {
      const n = over.length;
      return {
        title: 'Overdue tasks',
        value: String(n),
        label: n === 1 ? 'task overdue' : 'tasks overdue',
        status: n ? 'alert' : 'ok',
        items: over.slice(0, 8).map((t) => ({ text: line(t.n, `was due ${fmtDay(t.due, false)}`), href: '/#over' })),
        link: '/#over',
        updated,
      };
    }
    const n = soon.length;
    const dueToday = soon.filter((t) => t.due <= today).length;
    return {
      title: 'Due this week',
      value: String(n),
      label: 'due this week',
      status: dueToday ? 'warn' : 'ok',
      items: soon.slice(0, 8).map((t) => ({ text: line(t.n, `due ${t.due <= today ? 'today' : fmtDay(t.due, true)}`), href: '/#soon' })),
      link: '/#soon',
      updated,
    };
  }

  // ---------- data calls (POST /api) ----------
  const CK = /^ck_[A-Za-z0-9_-]{1,40}$/;

  /** A log entry as saved: who logged it always comes from the Dashboard, never from the page. */
  function stampLog(who, data) {
    return { ...data, initials: initialsOf(who), by: who.user };
  }
  /** Subtask ticks: who ticked comes from the Dashboard. */
  function stampTicks(who, data) {
    const out = { ...data };
    for (const k of Object.keys(out)) if (CK.test(k) && isObj(out[k])) out[k] = { ...out[k], by: initialsOf(who) };
    return out;
  }

  const refuse = (msg) => { throw new Refused(msg); };
  /** Everyone may log: a log entry, the task's lastDone, and subtask ticks. Nothing else. */
  function checkStaffWrite(who, w) {
    if (w.op === 'add' && w.col === 'log') return;
    if (w.op === 'update' && w.col === 'tasks' && isObj(w.data)) {
      const keys = Object.keys(w.data);
      if (keys.length && keys.every((k) => k === 'lastDone' || CK.test(k))) return;
    }
    if (w.op === 'delete' && w.col === 'log') {
      const e = store.get('log', String(w.id));
      if (!e || e.by === who.user) return;
      refuse('Only owners and admins can remove someone else’s log entry.');
    }
    refuse('Only owners and admins can change tasks and settings.');
  }

  function readGet(r) {
    const d = store.get(r.col, r.id);
    return { exists: d !== null, data: d };
  }
  const readQuery = (r) => ({ docs: store.query(r.col, { where: r.where || [], orderBy: r.orderBy || null, limit: r.limit }) });

  function api(who, req, office) {
    const op = req.op;
    const edit = canEdit(who);
    switch (op) {
      case 'me':
        return {
          user: who.user, name: who.name, initials: initialsOf(who), canEdit: edit,
          office: { days: office && Array.isArray(office.days) && office.days.length ? office.days : null },
          rev: store.rev(), version: VERSION,
        };
      case 'rev': return { rev: store.rev() };
      case 'get': return { ...readGet(req), rev: store.rev() };
      case 'query': return { ...readQuery(req), rev: store.rev() };
      case 'multi': {
        if (!Array.isArray(req.reads) || req.reads.length > 20) refuse('Bad read list.');
        return { results: req.reads.map((r) => (isObj(r) && r.kind === 'get' ? readGet(r) : readQuery(r || {}))), rev: store.rev() };
      }
      case 'add': {
        if (!edit) checkStaffWrite(who, { op, col: req.col });
        const data = req.col === 'log' && isObj(req.data) ? stampLog(who, req.data) : req.data;
        const r = store.add(req.col, data);
        return { id: r.id, rev: r.rev };
      }
      case 'set': {
        if (!edit) refuse('Only owners and admins can change tasks and settings.');
        return { rev: store.set(req.col, req.id, req.data) };
      }
      case 'update': {
        if (!edit) checkStaffWrite(who, { op, col: req.col, data: req.data });
        const data = req.col === 'tasks' && isObj(req.data) ? stampTicks(who, req.data) : req.data;
        const rev = store.update(req.col, req.id, data);
        if (rev === null) refuse('That item no longer exists.');
        return { rev };
      }
      case 'delete': {
        if (!edit) checkStaffWrite(who, { op, col: req.col, id: req.id });
        return { rev: store.delete(req.col, req.id) };
      }
      case 'batch': {
        // Import, reset all, reorder, delete all: owners and admins only.
        if (!edit) refuse('Only owners and admins can change tasks and settings.');
        if (!Array.isArray(req.writes) || !req.writes.length || req.writes.length > 200) refuse('Bad write list.');
        const r = store.apply(req.writes);
        return { count: req.writes.length, rev: r.rev };
      }
      default:
        throw Object.assign(new Error('Unknown operation.'), { code: 'bad_request' });
    }
  }

  // ---------- HTTP ----------
  function send(res, status, body, type = 'text/html; charset=utf-8', extra = {}) {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(body);
  }
  const json = (res, status, obj) => send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8');

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0;
      req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { code: 'too_large' })); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  async function handle(req, res, who) {
    const url = new URL(req.url, 'http://module');
    const p = url.pathname;
    const office = officeFromHeaders(req);
    if (office && office.tz && office.tz !== process.env.TZ) {
      // Today's date follows the office time zone from the Dashboard (CONTRACT §3).
      try { Intl.DateTimeFormat('en-US', { timeZone: office.tz }); process.env.TZ = office.tz; } catch { /* not a time zone */ }
    }

    if (p === '/manifest.json' && req.method === 'GET') return json(res, 200, MANIFEST);
    if ((p === '/tiles/overdue' || p === '/tiles/due-week') && req.method === 'GET') {
      if (!hasRole(who, ALL_ROLES)) return json(res, 403, { error: 'Not allowed' });
      return json(res, 200, tileJson(p.slice(7), office));
    }
    const st = p.match(/^\/static\/([a-z]+\.(?:js|css))$/);
    if (st && STATIC[st[1]] && req.method === 'GET') {
      return send(res, 200, fs.readFileSync(path.join(__dirname, '..', 'public', st[1])), STATIC[st[1]], { 'Cache-Control': 'public, max-age=300' });
    }
    if (!hasRole(who, ALL_ROLES)) return send(res, 403, notAllowedPage(who));
    if (p === '/' && req.method === 'GET') return send(res, 200, page(who));
    if (p === '/settings' && req.method === 'GET') {
      if (!canEdit(who)) return send(res, 403, notAllowedPage(who));
      return send(res, 200, page(who, { settings: true }));
    }
    if (p === '/api' && req.method === 'POST') {
      let body;
      try { body = JSON.parse((await readBody(req, 8 * 1024 * 1024)).toString('utf8')); } catch (err) {
        return json(res, err.code === 'too_large' ? 413 : 400, { ok: false, error: 'invalid_argument', message: err.code === 'too_large' ? 'That is too much at once.' : 'Bad request.' });
      }
      if (!isObj(body) || typeof body.op !== 'string') return json(res, 400, { ok: false, error: 'bad_request', message: 'Unknown operation.' });
      try {
        return json(res, 200, { ok: true, ...api(who, body, office) });
      } catch (err) {
        if (err instanceof Refused) return json(res, 400, { ok: false, error: 'invalid_argument', message: err.message });
        if (err.code === 'bad_request') return json(res, 400, { ok: false, error: 'bad_request', message: err.message });
        log({ time: new Date().toISOString(), event: 'error', message: err.message });
        return json(res, 503, { ok: false, error: 'unavailable', message: 'The server had a problem saving or loading. Try again.' });
      }
    }
    return send(res, 404, '<!doctype html><title>Not found</title><p>Not found</p>');
  }

  const server = http.createServer((req, res) => {
    const start = Date.now();
    let user = '-';
    res.on('finish', () => {
      // CONTRACT §8: one JSON line per request; no query strings, no bodies.
      log({ time: new Date().toISOString(), user, method: req.method, path: req.url.split('?')[0], status: res.statusCode, ms: Date.now() - start });
    });
    if (req.url === '/health' && req.method === 'GET') return json(res, 200, { ok: true, version: VERSION, contract: 1 });
    const s = getSecret();
    const who = s && s.length >= 64 ? verifyTdcRequest(s, req) : null;
    if (!who) { req.resume(); return send(res, 401, 'Unauthorized', 'text/plain'); }
    user = who.user;
    handle(req, res, who).catch((err) => {
      if (!res.headersSent) send(res, 500, 'Error', 'text/plain'); else res.destroy();
      log({ time: new Date().toISOString(), event: 'error', message: err.message });
    });
    return undefined;
  });
  return { server, listen: (...a) => server.listen(...a), close: (cb) => { server.close(cb); if (server.closeAllConnections) server.closeAllConnections(); }, tileJson, api };
}

module.exports = { createApp, MANIFEST, VERSION, initialsOf };
