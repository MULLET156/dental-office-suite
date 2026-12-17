'use strict';
// The Daysheet module's web server (CONTRACT.md version 1).
//   GET /health            no signature (§8)
//   everything else        signed by the Dashboard (§3), else 401
//   /manifest.json         §4
//   /tiles/today, /tiles/lab-due   §5 (JSON only, under 3 seconds)
//   /, /day, /unscheduled, /patient   pages (§6 shared look)

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { verifyTdcRequest, hasRole } = require('./tdc-verify');
const { officeToday, parseDate, compact, shortDate, clock, daysBetween, addDays } = require('./dates');
const { clockText } = require('./huddle');
const { ROLES: TODO_ROLES, defaultRole, buildTodo, createTicks } = require('./todo');
const { labState, shortName, mineOf } = require('./data');
const { officeFromHeaders, isClinicDay } = require('./office');
const R = require('./render');

const VERSION = require('../package.json').version;
const ALL_ROLES = ['owner', 'admin', 'doctor', 'hygienist', 'assistant', 'front'];
const PAGE_ROLES = ALL_ROLES; // SITE-OUTLINE.md: every role sees the Daysheet
const TILE_MS = 2500; // answer tiles in under 3 s (§5), even if the gateway is slow

const MANIFEST = {
  contract: 1,
  id: 'daysheet',
  name: 'Dental Daysheet',
  version: VERSION,
  description: "Today's patients with unscheduled treatment, x-ray status and lab cases",
  icon: 'calendar',
  roles: PAGE_ROLES,
  nav: [
    { label: 'Today', path: '/' },
    { label: 'This week', path: '/week' },
    { label: 'Appointment book', path: '/book' },
    { label: 'Unscheduled treatment', path: '/unscheduled' },
    { label: 'Morning huddle', path: '/huddle' },
    { label: 'To do', path: '/todo' },
  ],
  // Lists and opens patients: gets the practice's Flex address for Open in Flex (CONTRACT §4/§8, #335).
  uses: ['flex'],
  tiles: [
    // headline (CONTRACT §4/§5): the home's one-line start, "Monday: 4 patients · $3,110".
    { id: 'today', title: "Today's schedule", path: '/tiles/today', roles: ALL_ROLES, refreshSeconds: 120, headline: true },
    { id: 'lab-due', title: 'Lab cases due before seat', path: '/tiles/lab-due', roles: ALL_ROLES, refreshSeconds: 300 },
    // Morning huddle at a glance (Ryan, 2026-12-05): today's clinic day until 2 pm, then the next one.
    { id: 'huddle', title: 'Morning huddle', path: '/tiles/huddle', roles: ALL_ROLES, refreshSeconds: 300 },
    // The month's goal and projection: production numbers, so not for every role.
    { id: 'month', title: 'Month goal', path: '/tiles/month', roles: ['owner', 'admin', 'doctor', 'front'], refreshSeconds: 600 },
  ],
  opendental: 'write', // CONTRACT §4 (#285): reads Open Dental; its one write is Plan BWX/FMX on the day's appointment
};

const STATIC = { '/static/daysheet.js': ['daysheet.js', 'text/javascript; charset=utf-8'] };

function send(res, status, body, type = 'text/html; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
/** Who may open the Treatment Finder: everyone but assistants (SITE-OUTLINE.md). */
const canOpenFinder = (roles) => (roles || []).some((r) => r && r !== 'assistant');
/** Treatment Finder sits next to us under the Dashboard: /m/daysheet → /m/finder. */
const finderBase = (base) => (base && /\/[^/]+$/.test(base) ? base.replace(/\/[^/]+$/, '/finder') : '/m/finder');
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8');

function createApp({ secret, data, log = (o) => console.log(JSON.stringify(o)), today: todayIn = (tz) => officeToday(new Date(), tz), tileMs = TILE_MS, hour: hourIn = null, tickFile = null, flexUrl = () => '' }) {
  const ticks = createTicks({ file: tickFile, log }); // To do ticks (lib/todo.js): saved to tickFile in the suite, else memory
  const today = todayIn;
  // secret: a string (laptops, tests), or a function when the Dashboard manages it
  // (/config/shared/module.env, CONTRACT §8). Until a function returns a good one, signed
  // pages answer "waiting for settings" instead of the app refusing to start.
  const goodSecret = (s) => typeof s === 'string' && s.length >= 64;
  if (typeof secret !== 'function' && !goodSecret(secret)) throw new Error('MODULE_SECRET must be at least 64 hex characters (32 random bytes).');
  const secretNow = typeof secret === 'function' ? () => { const s = secret(); return goodSecret(s) ? s : null; } : () => secret;
  const lastTile = new Map(); // tile id -> last good answer (counts and short labels only)

  // ---------- Tiles ----------

  // Calm home (Ryan, 2026-12-12; CONTRACT §5, issue #13): a short value (a number) and a label,
  // items most important first (Home shows 3), one fact per tile, no patient names unless the
  // office turned names on (names=1), items under 60 characters.
  const cut = (t, n = 60) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
  const plural = (n, one, many) => `${n === 1 ? one : many}`;
  const who = (office, a) => (office.names ? shortName(a) : '');

  async function tileToday(office) {
    const now = today(office.tz);
    const t = data.clinicDay(now, office);
    const d = await data.day(t);
    const live = d.rows.filter((r) => !r.broken);
    const upcoming = live.filter((r) => !r.complete);
    const items = (upcoming.length ? upcoming : live).slice(0, 8).map((r) => {
      const c = clock(r.appt.Time || r.appt.AptDateTime) || { text: '', ap: '' };
      const procs = String(r.appt.Procedures || '').split(/,\s*/).filter(Boolean);
      const what = procs.slice(0, 3).join(', ') + (procs.length > 3 ? '…' : '');
      const name = who(office, r.appt);
      return { text: cut(`${c.text} ${c.ap}${name ? ' ' + name : ''}${what ? ' · ' + what : ''}`), href: `/?apt=${r.appt.AptNum}` };
    });
    const isToday = t === now;
    const label = `${plural(d.counts.all, 'patient', 'patients')}${d.production !== null ? ' · ' + R.money(d.production) : ''}`;
    const day = isToday ? 'Today' : new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(t + 'T12:00:00Z'));
    return {
      title: isToday ? "Today's schedule" : `Next clinic day · ${shortDate(t, now)}`,
      value: String(d.counts.all),
      label,
      headline: cut(`${day}: ${d.counts.all} ${label}`),
      // Information, never a call to act: lab cases are the lab tile's, x-rays the huddle's.
      status: 'ok',
      items,
      link: '/',
      updated: new Date().toISOString(),
    };
  }

  async function tileLabDue(office) {
    const t = today(office.tz);
    const cases = await data.labsBeforeSeat(t, 7);
    // Red only when a case is late for a seat today or tomorrow; the rest is a heads-up.
    const shaped = cases.map((l) => ({ l, s: labState(l, t) })).map((x) => ({ ...x, late: x.s.status === 'alert' && daysBetween(t, x.l.seat) <= 1 }));
    shaped.sort((x, y) => (y.late - x.late) || String(x.l.seat).localeCompare(String(y.l.seat)));
    return {
      title: 'Lab cases due before seat',
      value: String(cases.length),
      label: `${plural(cases.length, 'case', 'cases')} due before seat`,
      status: !cases.length ? 'ok' : shaped.some((x) => x.late) ? 'alert' : 'warn',
      items: shaped.slice(0, 8).map(({ l, s }) => {
        const name = who(office, l);
        return {
          text: cut(`Seat ${shortDate(l.seat, t)}${name ? ' · ' + name : ''} · ${s.label.toLowerCase()}${l.due ? ', due ' + shortDate(l.due, t) : ''}`),
          // Compact date in tile links: the Dashboard's checker warns on ISO dates in tiles (#21).
          href: `/day?date=${compact(l.seat)}&apt=${l.aptNum}`,
        };
      }),
      link: '/',
      updated: new Date().toISOString(),
    };
  }

  /** Hour of the day (0-23) at the office. */
  const officeHour = (tz) => (hourIn ? hourIn(tz) : Number(new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(new Date())));

  /** Morning huddle tile: today's clinic day until 2 pm, then the next clinic day's. Lab cases are the lab tile's. */
  async function tileHuddle(office) {
    const t = today();
    let date = data.clinicDay(t, office);
    if (date === t && officeHour(office.tz) >= 14) date = data.clinicDay(addDays(t, 1), office);
    const d = await data.day(date);
    const s = await data.summary(d, { today: t, office });
    const live = d.rows.filter((r) => !r.broken);
    const xr = live.filter((r) => r.xrayAdd).length;
    const tight = s.tight.filter((x) => x.kind !== 'lab');
    const href = `/huddle?date=${compact(date)}`;
    const order = { alert: 0, warn: 1, info: 2 };
    const items = [...tight].sort((x, y) => order[x.status] - order[y.status]).map((x) => ({ text: cut(x.title), href }));
    if (xr) items.push({ text: `${xr} ${xr === 1 ? 'patient needs' : 'patients need'} x-rays`, href });
    for (const o of s.openToday.slice(0, 2)) {
      const fit = o.fits && o.fits[0];
      const name = fit ? who(office, fit.r.appt) || fit.codes[0] : '';
      items.push({ text: cut(`Open ${o.kind} block ${clockText(o.start)} (${o.minutes} min)${name ? ' · could fit ' + name : ''}`), href });
    }
    if (s.planned && s.planned.total) items.push({ text: cut(`${R.money(s.planned.total)} planned, not scheduled`), href });
    const n = tight.filter((x) => x.status !== 'info').length;
    return {
      title: `Morning huddle · ${date === t ? 'today' : shortDate(date, t)}`,
      value: String(n),
      label: plural(n, 'tight spot', 'tight spots'),
      // Red only for something wrong today (a double-booked chair); otherwise worth a look.
      status: tight.some((x) => x.status === 'alert') && date === t ? 'alert' : n || xr ? 'warn' : 'ok',
      items: items.slice(0, 8),
      link: href,
      updated: new Date().toISOString(),
    };
  }

  /** Month goal tile: the daily provider goals added up, and produced so far + scheduled. Never red. */
  async function tileMonth(office) {
    const t = today();
    const d = await data.day(t);
    const s = await data.summary(d, { today: t, office });
    const m = s.month;
    if (!m || !m.goal) return { title: 'Month goal', value: '–', label: 'no goals on file', status: 'warn', items: [{ text: 'Set provider goals in Open Dental', href: '/' }], link: '/', updated: new Date().toISOString() };
    return {
      title: `${m.label} goal`,
      value: `${m.pct}%`,
      label: `of ${R.money(m.goal)} projected`,
      status: m.pct >= 100 ? 'ok' : 'warn',
      items: [
        ...(m.perDay ? [{ text: cut(`${R.money(m.perDay)} a clinic day to reach goal (${m.daysLeft} ${m.daysLeft === 1 ? 'day' : 'days'} left)`), href: '/' }] : []),
        ...(m.projected < m.goal ? [{ text: `${R.money(m.goal - m.projected)} still to schedule`, href: '/' }] : []),
        ...(m.produced !== null ? [{ text: `Produced so far ${R.money(m.produced)}`, href: '/' }] : []),
        { text: `Scheduled from today ${R.money(m.scheduled)}`, href: '/' },
      ],
      link: '/',
      updated: new Date().toISOString(),
    };
  }

  async function tile(res, id, build) {
    if (data.isOff && data.isOff()) {
      lastTile.clear();
      return json(res, 200, { title: MANIFEST.tiles.find((x) => x.id === id).title, value: 'Switched off', status: 'warn', items: [], link: '/', updated: new Date().toISOString() });
    }
    const g = await data.ready();
    if (!g.ok) return json(res, 200, { title: MANIFEST.tiles.find((x) => x.id === id).title, value: 'Paused', status: 'warn', items: [{ text: 'Open Dental gateway not available', href: '/' }], link: '/', updated: new Date().toISOString() });
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), tileMs); });
    // A slow gateway answers after the tile has said "Loading…": keep that answer for the next
    // poll instead of throwing it away (seen at TDC, 2026-12-03: every poll took > 2.5 s).
    const building = build();
    building.then((o) => { if (o) lastTile.set(id, o); }, () => {});
    try {
      const out = await Promise.race([building, timeout]);
      if (out) { lastTile.set(id, out); return json(res, 200, out); }
      const prev = lastTile.get(id);
      return json(res, 200, prev || { title: MANIFEST.tiles.find((x) => x.id === id).title, value: 'Loading…', status: 'new', items: [], link: '/', updated: new Date().toISOString() });
    } catch (e) {
      log({ time: new Date().toISOString(), event: 'tile_error', tile: id, code: e.code || 'error' });
      return json(res, 200, lastTile.get(id) || { title: MANIFEST.tiles.find((x) => x.id === id).title, value: 'Not available', status: 'warn', items: [], link: '/', updated: new Date().toISOString() });
    } finally { clearTimeout(timer); }
  }

  // ---------- Pages ----------

  const offPage = (who, current) => R.problemPage({ base: who.base, title: 'Switched off', current, heading: 'This module is switched off in the Dashboard', text: ' To use the Daysheet, switch it on in Dashboard → Settings → Modules.', status: 'info', icon: 'settings', more: 'Once it is switched on, this page works within a minute. No restart needed.' });

  async function guarded(res, who, current, fn) {
    if (data.isOff && data.isOff()) return send(res, 200, offPage(who, current));
    const g = await data.ready();
    if (!g.ok) {
      return send(res, 503, R.problemPage({ base: who.base, title: 'Paused', current, heading: 'Open Dental is not available here right now', text: ' ' + g.reason }));
    }
    try { return await fn(); } catch (e) {
      log({ time: new Date().toISOString(), event: 'page_error', code: e.code || 'error', status: e.status || 0 });
      const msg = e.status === 403 ? ' This module\'s gateway key isn\'t allowed to read that. Ask the Connector agent to check the daysheet key.' : e.code === 'unreachable' ? ' The gateway did not answer.' : ' The gateway returned an error.';
      return send(res, 502, R.problemPage({ base: who.base, title: 'Error', current, heading: 'Could not load from Open Dental', text: msg }));
    }
  }

  /** Read a small form body (Plan x-rays only). */
  function readForm(req, max = 4096) {
    return new Promise((resolve, reject) => {
      let size = 0; const parts = [];
      req.on('data', (c) => { size += c.length; if (size > max) { reject(Object.assign(new Error('too big'), { code: 'bad_input' })); req.destroy(); } else parts.push(c); });
      req.on('end', () => resolve(new URLSearchParams(Buffer.concat(parts).toString('utf8'))));
      req.on('error', reject);
    });
  }

  /**
   * POST /plan-xray (CONTRACT §4, #285): patient, apt, date, code, back, confirm=yes.
   * Without confirm=yes it shows the confirm step. The gateway's plan_xray action checks
   * the rest. Back to the page it came from with ?planned= or ?plan_error=.
   */
  async function planXrayRoute(req, res, who, today) {
    let f;
    try { f = await readForm(req); } catch { return send(res, 400, 'Bad request', 'text/plain; charset=utf-8'); }
    const patNum = Number(f.get('patient'));
    const aptNum = Number(f.get('apt'));
    const code = String(f.get('code') || '');
    const date = parseDate(f.get('date'));
    let back = String(f.get('back') || '/');
    if (!/^\/(?!\/)[A-Za-z0-9/?=&_.%-]*$/.test(back)) back = '/';
    const t = today();
    const go = (k, v) => {
      const sep = back.includes('?') ? '&' : '?';
      res.writeHead(303, { Location: `${who.base}${back}${sep}${k}=${encodeURIComponent(v)}`, 'Cache-Control': 'no-store' });
      return res.end();
    };
    if (!Number.isSafeInteger(patNum) || patNum <= 0 || !Number.isSafeInteger(aptNum) || aptNum <= 0 || !/^D\d{4}$/.test(code) || !date) return go('plan_error', 'bad_input');
    if (f.get('confirm') !== 'yes') {
      return guarded(res, who, '', async () => {
        const d = await data.day(date);
        const row = d.rows.find((r) => r.appt.AptNum === aptNum && r.appt.PatNum === patNum);
        return send(res, 200, R.confirmPlanPage({ base: who.base, today: t, appt: row ? row.appt : null, code, date, back }));
      });
    }
    try {
      await data.planXray({ patNum, aptNum, code });
      log({ time: new Date().toISOString(), event: 'plan_xray', ok: true, code });
      return go('planned', code);
    } catch (e) {
      const why = ['not_available', 'paused', 'test_only'].includes(e.code) ? e.code : e.status === 403 ? 'forbidden' : e.status === 409 ? 'conflict' : e.status === 400 ? 'bad_input' : 'failed';
      log({ time: new Date().toISOString(), event: 'plan_xray', ok: false, code, why });
      return go('plan_error', why);
    }
  }

  async function handle(req, res, who) {
    const url = new URL(req.url, 'http://module');
    const p = url.pathname;
    const q = url.searchParams;
    const office = officeFromHeaders(req, data.fallbackOffice());
    const today = () => todayIn(office.tz);
    // One write (CONTRACT §4, #285): POST /plan-xray. Everything else is read only for Open Dental.
    // POST /todo/tick only changes the Daysheet's own memory (To do ticks, lib/todo.js).
    const isPlan = req.method === 'POST' && p === '/plan-xray';
    const isTick = req.method === 'POST' && p === '/todo/tick';
    if (req.method !== 'GET' && req.method !== 'HEAD' && !isPlan && !isTick) return send(res, 405, 'Only Plan x-rays writes to Open Dental here.', 'text/plain; charset=utf-8');

    if (p === '/manifest.json') return json(res, 200, MANIFEST);

    if (STATIC[p]) {
      const [file, type] = STATIC[p];
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
      return res.end(fs.readFileSync(path.join(__dirname, '..', 'public', file)));
    }

    if (!hasRole(who, PAGE_ROLES)) {
      if (p.startsWith('/tiles/')) return json(res, 403, { error: 'Not allowed' });
      return send(res, 403, R.page({ base: who.base, title: 'Not allowed', current: '', body: '<div class="tdc-empty"><p>Not allowed</p>Your role can\'t open the Daysheet. Ask the office manager.</div>' }));
    }

    if (p === '/tiles/today') return tile(res, 'today', () => tileToday(office));
    if (p === '/tiles/lab-due') return tile(res, 'lab-due', () => tileLabDue(office));
    if (p === '/tiles/huddle') return tile(res, 'huddle', () => tileHuddle(office));
    if (p === '/tiles/month') return tile(res, 'month', () => tileMonth(office));

    // flexUrl (CONTRACT §8, #335): read on each request, so a new Flex address shows within 30 s.
    const settings = { ...data.settings, flexUrl: flexUrl() };
    // The summary cards never take the page down: if a report fails, the cards are left out.
    const summaryOf = (d, t) => data.summary(d, { today: t, office }).catch(() => null);
    // Plan BWX/FMX: shown when the gateway client has actions and this patient may be written to.
    const planTest = () => (data.canPlan() ? (patNum) => data.mayWrite(patNum) : false);
    const closedNote = (date) => (isClinicDay(office, date) ? '' : office.closed.has(date) ? 'closed' : 'noclinic');
    if (p === '/' || p === '/day') {
      const t = today();
      const isHome = p === '/';
      const date = isHome ? data.clinicDay(t, office) : parseDate(q.get('date')) || t;
      const current = isHome ? 'today' : 'day';
      return guarded(res, who, current, async () => {
        const showBroken = q.get('broken') === '1';
        const full = await data.day(date, { includeBroken: showBroken });
        // My day (Ryan, 2026-12-16): a provider sees their own patients and goal first; Everyone is one tap.
        // A provider with nobody that day sees everyone, with the switch showing Mine 0.
        const mine = who.prov ? mineOf(full, who.prov) : null;
        const useMine = !!(mine && q.get('all') !== '1' && mine.rows.length);
        const d = useMine ? mine : full;
        const summary = await summaryOf(d, t);
        const mySwitch = mine ? { mine: useMine, n: mine.counts.all, all: full.counts.all } : null;
        return send(res, 200, R.dayPage(d, { base: who.base, today: t, current, showBroken, settings, isHome, closed: closedNote(date), prov: office.prov, summary, canPlan: planTest(), notice: R.planNotice(q), mySwitch }));
      });
    }

    if (p === '/book') {
      const t = today();
      const date = parseDate(q.get('date')) || data.clinicDay(t, office);
      return guarded(res, who, 'book', async () => {
        const [d, ops] = await Promise.all([data.day(date), data.operatories()]);
        const summary = await summaryOf(d, t); // who could fit each open box (optional)
        return send(res, 200, R.bookPage(d, ops, { base: who.base, today: t, prov: office.prov, summary }));
      });
    }

    if (p === '/week') {
      const t = today();
      const date = parseDate(q.get('date')) || data.clinicDay(t, office);
      return guarded(res, who, 'week', async () => send(res, 200, R.weekPage(await data.week(date, office), { base: who.base, today: t, settings })));
    }

    if (p === '/huddle') {
      // Morning huddle (#22): the day Today shows (next clinic day when closed), or ?date=.
      const t = today();
      const date = parseDate(q.get('date')) || data.clinicDay(t, office);
      return guarded(res, who, 'huddle', async () => {
        const d = await data.day(date);
        const summary = await summaryOf(d, t);
        return send(res, 200, R.huddlePage(d, { base: who.base, today: t, closed: closedNote(date), summary, prov: office.prov, canPlan: planTest(), notice: R.planNotice(q) }));
      });
    }

    if (isPlan) return planXrayRoute(req, res, who, today);

    if (p === '/todo') {
      // To do (Ryan, 2026-12-11, idea D): the list for this person's role first.
      const t = today();
      const date = parseDate(q.get('date')) || data.clinicDay(t, office);
      const role = ['front', 'hygiene', 'doctor', 'all'].includes(q.get('role')) ? q.get('role') : defaultRole(who.roles);
      return guarded(res, who, 'todo', async () => {
        const d = await data.day(date);
        const summary = await summaryOf(d, t);
        const items = buildTodo(d, summary, { needsVerify: (r) => R.needsVerify(r, t) });
        return send(res, 200, R.todoPage(d, items, ticks.get(date), { base: who.base, today: t, role, roles: TODO_ROLES, closed: closedNote(date) }));
      });
    }

    if (isTick) {
      let f;
      try { f = await readForm(req); } catch { return send(res, 400, 'Bad request', 'text/plain; charset=utf-8'); }
      const date = parseDate(f.get('date'));
      const id = String(f.get('id') || '');
      const role = ['front', 'hygiene', 'doctor', 'all'].includes(f.get('role')) ? f.get('role') : '';
      if (!date || !/^[a-z]+:\d{1,10}(:[A-Z]{2,4})?$/.test(id)) return send(res, 400, 'Bad request', 'text/plain; charset=utf-8');
      ticks.set(date, id, f.get('done') === '1', who.name || who.user, today());
      res.writeHead(303, { Location: `${who.base}/todo?date=${date}${role ? '&role=' + role : ''}`, 'Cache-Control': 'no-store' });
      return res.end();
    }

    if (p === '/unscheduled' && !canOpenFinder(who.roles)) {
      return send(res, 200, R.page({ base: who.base, title: 'Unscheduled treatment', current: 'unscheduled', body: '<div class="tdc-empty"><p>Ask the front desk</p>The full unscheduled-treatment list is in the Treatment Finder, which is for the front desk, hygienists, doctors and the owner.</div>' }));
    }
    if (p === '/unscheduled') {
      // PLAN.md Decisions (Ryan, 2026-12-01; #30): the full unscheduled list lives in Treatment Finder.
      res.writeHead(302, { Location: `${finderBase(who.base)}/?p=planned`, 'Cache-Control': 'no-store' });
      return res.end();
    }

    if (p === '/patient') {
      const patNum = Number(q.get('patient'));
      if (!Number.isSafeInteger(patNum) || patNum <= 0) return send(res, 400, R.page({ base: who.base, title: 'Not found', current: '', body: '<div class="tdc-empty"><p>No patient chosen</p>Open a patient from Today or Unscheduled.</div>' }));
      const aptNum = Number(q.get('apt')) || null;
      const date = parseDate(q.get('date'));
      return guarded(res, who, '', async () => {
        const t = today();
        let panel = null;
        if (aptNum && date) {
          const d = await data.day(date);
          const row = d.rows.find((r) => r.appt.AptNum === aptNum && r.appt.PatNum === patNum);
          panel = row ? row.panel : null;
        }
        if (!panel) panel = await data.patient(patNum, { today: t, aptNum });
        const self = `/patient?${[...q].filter(([k]) => !['planned', 'plan_error', 'fragment'].includes(k)).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
        const plan = { can: planTest(), base: who.base, today: t, back: self };
        if (q.get('fragment') === '1') return send(res, 200, R.renderPanel(panel, { today: t, settings, showFinder: true, plan }));
        const from = q.get('from');
        const back = `${who.base}${from === 'unscheduled' ? '/unscheduled' : from === 'week' ? '/week' : date && date !== t ? `/day?date=${date}` : '/'}`;
        return send(res, 200, R.patientPage(panel, { base: who.base, today: t, back, settings, canPlan: planTest(), self, notice: R.planNotice(q) }));
      });
    }

    return send(res, 404, R.page({ base: who.base, title: 'Not found', current: '', body: '<div class="tdc-empty"><p>Page not found</p>Use the buttons above.</div>' }));
  }

  return http.createServer((req, res) => {
    const start = Date.now();
    let user = '-';
    res.on('finish', () => {
      // CONTRACT §8: one JSON line per request. Path only: no query string (it can hold a PatNum), no bodies.
      log({ time: new Date().toISOString(), user, method: req.method, path: req.url.split('?')[0], status: res.statusCode, ms: Date.now() - start });
    });

    if (req.method === 'GET' && req.url === '/health') {
      return json(res, 200, { ok: true, version: VERSION, contract: 1 });
    }
    const key = secretNow();
    if (!key) { req.resume(); return send(res, 503, 'The Daysheet is waiting for its settings from the Dashboard (Settings → Modules).', 'text/plain; charset=utf-8'); }
    // withProv: the login's own Open Dental provider, only when X-TDC-Sig2 checks out (CONTRACT §3, #210).
    const who = verifyTdcRequest(key, req, Date.now(), { withProv: true });
    if (!who) { req.resume(); return send(res, 401, 'Unauthorized', 'text/plain; charset=utf-8'); }
    user = who.user;
    req.resume(); // read only: ignore any body
    if (!canOpenFinder(who.roles)) {
      // The Treatment Finder is for everyone but assistants (SITE-OUTLINE.md): don't show
      // links they can't open (Unscheduled, Open the Treatment Finder).
      const end = res.end.bind(res);
      res.end = (body, ...rest) => end(typeof body === 'string' ? R.withoutFinder(body) : body, ...rest);
    }
    handle(req, res, who).catch((err) => {
      if (!res.headersSent) send(res, 500, 'Error', 'text/plain; charset=utf-8'); else res.destroy();
      log({ time: new Date().toISOString(), event: 'error', code: (err && err.code) || 'error' });
    });
    return undefined;
  });
}

module.exports = { createApp, MANIFEST, VERSION };
