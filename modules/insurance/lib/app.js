'use strict';
// All routes for the Insurance module (CONTRACT.md v1).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { FREQ_CATEGORIES } = require('../vendor/opendental-core/reports');
const { verifyTdcRequest, hasRole, officeFromHeaders } = require('./tdc-verify');
const pages = require('./pages');
const claimPages = require('./claims-pages');
const { CLAIM, draftClaimHelp, followup } = require('./claims');
const CARRIER_FILLER = new Set(['dental', 'of', 'the', 'and', 'insurance', 'ins', 'inc', 'co', 'company', 'plan', 'plans', 'benefits', 'services', 'health', 'corp', 'corporation', 'llc', 'group', 'network']);
const { fromOpenDental } = require('./breakdown');
const { compareBooklet, compareCard } = require('./compare');
const { readDocument, CARD, BOOKLET, EOB, KINDS } = require('./drafting');
const { confirmDraft, writeAllowed, ConfirmError, CONFIRM_ROLES, VERIFY } = require('./writer');
const { openDentalKind, shortName } = require('./od');
const { RELATIONSHIP } = require('../vendor/opendental-core/insurance-tools');
/** What a coverage held when the person looked, as the write tool's expect. */
const coverageExpect = (p) => ({ subscriber_id: p.subscriberId || '', relationship: RELATIONSHIP[p.relationshipCode] || '' });

const VERSION = require('../package.json').version;
const VIEW_ROLES = ['owner', 'admin', 'doctor', 'hygienist', 'front'];
const SETTINGS_ROLES = ['owner', 'admin'];
const STAGE_EVERY_MS = 5 * 60 * 1000;
// After a failed gateway check (e.g. the whole suite restarting at once): try again every 5 s for
// 2 minutes, and only log it if the gateway is still down after that (TDC-Insurance#21).
const RETRY_MS = 5 * 1000;
const RETRY_WINDOW_MS = 2 * 60 * 1000;
// How long a verification counts (#433: the office's re-verify window, 6 months at TDC, the same
// as Flex's). Owners can change it in Settings (1-24 months).
const REVERIFY_MONTHS = 6;
const READY_DAYS = 3; // ready for the visit: the next 3 clinic days (roadmap #487)
const MAX_UPLOAD = 25 * 1024 * 1024; // CONTRACT §2 pass-through limit

const MANIFEST = {
  contract: 1,
  id: 'insurance',
  name: 'Insurance',
  version: VERSION,
  description: 'Read insurance cards, explain benefit booklets and EOBs in plain words, show benefit breakdowns, save to Open Dental after Confirm, and print a sheet for the patient',
  icon: 'shield', // CONTRACT §4 (TDC-Office-Plan #206)
  opendental: 'write', // CONTRACT §4
  // One Settings door (CONTRACT §4, Ryan 2026-12-12): Dashboard → Settings → Apps opens it.
  settings: { path: '/settings', description: 'Flex, insurers to call and prepay plans', roles: ['owner', 'admin'] },
  uses: ['ai', 'flex'], // CONTRACT §4 (#273, #335): the Dashboard sends the AI keys (BAA-ticked only) and FLEX_URL
  // CONTRACT §4 patients (Ryan, 2026-12-22): the shared patient menu and Go to's patient search.
  patients: { open: '/patient/{patnum}', label: 'Check insurance', search: '/patient-search' },
  roles: VIEW_ROLES,
  nav: [
    { label: 'Patients', path: '/' },
    { label: 'Claims', path: '/claims' },
    { label: 'History', path: '/history' },
  ],
  tiles: [
    { id: 'verify', title: 'Insurance to verify', path: '/tiles/verify', roles: VIEW_ROLES, refreshSeconds: 300 },
  ],
};

const STATIC = {
  '/static/insurance.js': ['insurance.js', 'text/javascript; charset=utf-8'],
  '/static/insurance.css': ['insurance.css', 'text/css; charset=utf-8'],
};

const officeToday = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: pages.getTimeZone() });

/** The next clinic day after `today` (yyyy-MM-dd), from X-TDC-Office days/closed; default Mon–Fri. */
function nextClinicDay(today, office = {}) {
  const days = office.days && office.days.length ? office.days : [1, 2, 3, 4, 5];
  const closed = new Set(office.closed || []);
  const d = new Date(`${today}T12:00:00Z`);
  for (let i = 0; i < 21; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    const ymd = d.toISOString().slice(0, 10);
    if (days.includes(d.getUTCDay()) && !closed.has(ymd)) return ymd;
  }
  return null;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms).unref())]);
}

/**
 * @param {object} o
 * @param {Function} [o.getSecret]  current MODULE_SECRET (module.env can change it)
 * @param {boolean}  [o.demoOnly]   TDC_DEMO_ONLY=on: only ever the demo Open Dental
 * @param {object} o.od, o.claude, o.store
 * @param {number[]|'all'} o.writePatNums  the only patients Confirm may write to on real data
 */
function createApp({ secret, getSecret = () => secret, demoOnly = false, od, claude, store, writePatNums = 'all', settings = null, log = (l) => console.log(l), now = () => Date.now(), today = () => officeToday(), retryMs = RETRY_MS, retryWindowMs = RETRY_WINDOW_MS }) {
  demoOnly = demoOnly === true;
  const currentSecret = () => { const s = String(getSecret() || ''); return /^[0-9a-fA-F]{64,}$/.test(s) ? s : ''; };

  // ------------------------------------------------------------ demo or real (CONTRACT §1)
  const state = { paused: 'Checking the Open Dental gateway…', openDental: null, lastCheck: 0, checking: null, demoOnly, downSince: 0, logged: '' };
  let retryTimer = null;
  async function checkStage() {
    if (state.checking) return state.checking;
    state.checking = (async () => {
      let why = ''; let unreachable = false;
      try {
        const kind = openDentalKind(await od.health());
        if (state.openDental && state.openDental !== kind && od.reset) od.reset();
        if (demoOnly && kind !== 'demo') {
          why = kind === 'real'
            ? 'This is a test setup (TDC_DEMO_ONLY=on), but the gateway is connected to a real Open Dental. Patient pages are off so a test setup can never touch real patients.'
            : 'This is a test setup (TDC_DEMO_ONLY=on), and the gateway isn\'t connected to the demo Open Dental.';
        } else if (kind === 'not-set') {
          why = 'Open Dental isn\'t connected yet. Choose the demo database or your Open Dental in Dashboard → Settings → Connections.';
        }
        state.openDental = why ? null : kind;
      } catch (e) {
        why = e.code === 'not_configured' ? e.message
          : e.code === 'unreachable' ? 'The Open Dental gateway can\'t be reached.'
            : `The Open Dental gateway didn't answer properly (${e.message}).`;
        unreachable = e.code !== 'not_configured';
        state.openDental = null;
      } finally {
        const t = now();
        if (why) {
          // A gateway that can't be reached is usually just starting: retry quickly, log only if it lasts.
          if (unreachable && !state.downSince) state.downSince = t;
          const lasting = !unreachable || t - state.downSince >= retryWindowMs;
          if (lasting && state.logged !== why) {
            log(JSON.stringify({ time: new Date(t).toISOString(), event: 'paused', reason: why.slice(0, 60) }));
            state.logged = why;
          }
          if (od.reset) od.reset();
          tileCache.clear();
          clearTimeout(retryTimer);
          if (unreachable && t - state.downSince < retryWindowMs) { retryTimer = setTimeout(checkStage, retryMs); retryTimer.unref(); }
        } else {
          if (state.logged) log(JSON.stringify({ time: new Date(t).toISOString(), event: 'resumed' }));
          state.downSince = 0; state.logged = '';
          clearTimeout(retryTimer);
        }
        state.paused = why;
        state.lastCheck = now();
        state.checking = null;
      }
    })();
    return state.checking;
  }
  async function ensureStage() {
    if (state.paused && now() - state.lastCheck > retryMs) await checkStage();
    return !state.paused;
  }
  const policy = () => ({ openDental: state.openDental, writePatNums });
  // The Claude model (CONTRACT §8 TDC_AI_MODEL, Ryan 2026-12-15): set once in Dashboard → Settings →
  // Connections. Until it's there, what was saved here before (or the default).
  const aiModel = () => String((settings && typeof settings.get === 'function' && settings.get('TDC_AI_MODEL')) || store.getSettings().model || '') || undefined;

  // ------------------------------------------------------------ memory-only bits
  const flashes = new Map();
  const results = new Map(); // read-back results, 10 minutes
  const writing = new Set();
  const tileCache = new Map();
  function sweep() {
    for (const [k, v] of results) if (now() - v.at > 10 * 60 * 1000) results.delete(k);
    for (const [k, v] of tileCache) if (now() - v.at > 10 * 60 * 1000) tileCache.delete(k);
  }

  const nameOf = (patNum) => od.cachedName(patNum) || `Patient #${patNum}`;
  async function warmNames(patNums) {
    const missing = [...new Set(patNums)].filter((n) => !od.cachedName(n)).slice(0, 20);
    await Promise.all(missing.map((n) => od.getPatient(n).catch(() => null)));
  }

  // ------------------------------------------------------------ helpers
  function send(res, status, body, type = 'text/html; charset=utf-8') {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  }
  const json = (res, status, obj) => send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8');
  function redirect(res, location) { res.writeHead(303, { Location: location, 'Cache-Control': 'no-store' }); res.end(); }
  const pageOpts = (who) => ({ canSettings: hasRole(who, SETTINGS_ROLES) });

  // Working with Flex (Ryan, 2026-12-15): Flex verifies insurance and sets Open Dental's verified
  // dates; Insurance shows who is still left and why. Carriers Flex can't check online ("call") and
  // prepay plans (patient pays, then is reimbursed, e.g. Devoted) come from Settings, one per line.
  const carrierList = (text) => String(text || '').split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 100);
  function planKind(carriers) {
    const s = store.getSettings();
    const hit = (list) => carriers.length && carriers.every((c) => list.some((x) => c.toLowerCase().includes(x)));
    if (hit(carrierList(s.prepayCarriers))) return 'prepay';
    if (hit(carrierList(s.callCarriers))) return 'call';
    return 'verify';
  }
  // Flex address (CONTRACT §8 FLEX_URL, #359; Ryan 2026-12-16 "I want it in connections"): set in Dashboard →
  // Settings → Connections. The address saved here before that is used until the Dashboard sends one.
  const flexBase = () => {
    const u = String((settings && typeof settings.get === 'function' && settings.get('FLEX_URL')) || store.getSettings().flexUrl || '').trim().replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9-]{1,63}\.myflex\.app(:\d{2,5})?$/i.test(u) ? u : '';
  };
  // Imaging (#361): a short, plain reason when the card pictures can't be read.
  function imagingError(e) {
    const st = Number(e && e.status);
    if (st === 503 || (e && e.code === 'not_configured')) return 'Imaging isn\'t connected yet; take a photo instead.';
    if (st === 404) return 'That picture is listed in Open Dental but its file isn\'t in the images folder. Take a photo instead.';
    if (st === 413) return 'That picture is too large to read (over 8 MB). Take a photo instead.';
    if (st === 403 || st === 400) return 'That file can\'t be read here. Pick another, or take a photo.';
    if (e && e.code === 'timeout') return 'Imaging is slow to answer. Try again, or take a photo.';
    return 'Couldn\'t open Imaging right now. Take a photo instead.';
  }
  async function imagingCards(patNum) {
    try {
      const r = await withTimeout(od.cardPictures(patNum), 8000);
      return r.filesReadable ? { pictures: r.pictures, error: '' } : { pictures: [], error: 'Imaging isn\'t connected yet; take a photo instead.' };
    } catch (e) {
      // An older gateway has no documents action: say nothing, the photo still works.
      if (Number(e && e.status) === 404 && !/images folder/i.test(String(e.message || ''))) return null;
      return { pictures: [], error: imagingError(e) };
    }
  }
  // Which frequency category a scheduled code falls in (the shared core's list, #157).
  const CODE_CATEGORY = new Map(Object.entries(FREQ_CATEGORIES).flatMap(([cat, codes]) => codes.map((c) => [c, cat])));
  const CATEGORY_NAMES = { BWX: 'bitewings', FMX: 'full-mouth X-rays', PANO: 'pano', PROPHY: 'cleaning', EXAM: 'exam', FLUORIDE: 'fluoride', SRP: 'SRP', CBCT: 'CBCT' };
  function notCoveredYet(freq, visits, date) {
    if (!freq || !freq.length) return [];
    const cats = new Set();
    for (const v of visits) for (const c of String(v.Procedures || '').match(/\bD\d{4}\b/g) || []) if (CODE_CATEGORY.has(c)) cats.add(CODE_CATEGORY.get(c));
    const out = [];
    for (const f of freq) {
      if (!cats.has(f.Category) || f.CoveredNow !== false) continue;
      const next = String(f.NextCovered || '').slice(0, 10);
      if (next && next <= date) continue; // covered by the visit day
      out.push(next ? `${CATEGORY_NAMES[f.Category] || f.Category} not covered until ${next}` : `${CATEGORY_NAMES[f.Category] || f.Category} not covered again`);
    }
    return out;
  }
  function reverifyCutoff() {
    const m = Math.min(24, Math.max(1, Number(store.getSettings().reverifyMonths) || REVERIFY_MONTHS));
    const d = new Date(`${today()}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - m);
    return d.toISOString().slice(0, 10);
  }
  // "Verified by Flex on …" (#359): Open Dental's verified date, set by Flex unless Insurance set it
  // the same day (Mark benefits verified, a card, a booklet), then it was staff here.
  async function verifiedInfo(patNum) {
    const rows = await od.report('insurance_remaining', { patients: String(Number(patNum)) }).then((r) => r.rows).catch(() => null);
    if (!rows) return null;
    const odDate = rows.map((r) => String(r.LastVerified || '').slice(0, 10)).filter(Boolean).sort().pop() || '';
    const oursDate = String(store.lastWritten([CARD, BOOKLET, VERIFY])[Number(patNum)] || '').slice(0, 10);
    const date = [odDate, oursDate].sort().pop() || '';
    const ys = rows.map((r) => String(r.BenefitYearStart || '').slice(0, 10)).filter(Boolean).sort().pop() || '';
    return { date, by: date && date === odDate && date !== oursDate ? 'flex' : date ? 'here' : '', current: !!(date && date >= reverifyCutoff() && !(ys && date < ys)) };
  }
  const flexLink = (patNum) => { const u = flexBase(); return u ? `${u}/#/pats/details/${Number(patNum)}` : ''; };
  const canConfirm = (who) => hasRole(who, CONFIRM_ROLES);
  function writeNote(patNum) {
    const a = writeAllowed(policy(), patNum);
    return a.ok ? '' : a.why.replace(', so nothing was written', ', so Confirm will write nothing');
  }
  async function breakdown(patNum) { return fromOpenDental(await od.insuranceRows(patNum), { today: today() }); }

  // ------------------------------------------------------------ "to verify" (tile and home)
  // Ready for the visit (roadmap #487 item 2): the next few clinic days, each patient with the
  // reasons a check is needed. A full breakdown (not just "still active") is due for new patients
  // and treatment visits (crowns, implants, SRP, surgery, dentures...). Not checked since the plan
  // year started counts as not checked.
  const FULL_BREAKDOWN = /\bD(27|29|3|43[34]|5|6|7)\d*/;
  function nextClinicDays(office, n) {
    const out = []; let d = today();
    for (let i = 0; i < n; i++) { d = nextClinicDay(d, office); if (!d) break; out.push(d); }
    return out;
  }
  async function toVerify(office) {
    const date = nextClinicDay(today(), office);
    if (!date) return { date: null, rows: [] };
    return dayRows(date);
  }
  async function readyDays(office) {
    const days = nextClinicDays(office, READY_DAYS);
    const out = [];
    for (const date of days) out.push(await dayRows(date)); // one day at a time: the gateway's rate limit
    return out;
  }
  async function dayRows(date) {
    const hit = tileCache.get(`verify:${date}`);
    if (hit && now() - hit.at < 120 * 1000) return hit.value;
    const sched = (await od.report('daysheet', { date })).rows;
    const pats = [...new Map(sched.map((r) => [Number(r.PatNum), r])).values()];
    // Newest of: the "Benefits verified" commlog (insurance_verified) and Open Dental's own
    // Insurance Verification date (insurance_remaining.LastVerified, the same the Daysheet shows).
    const ids = pats.map((r) => Number(r.PatNum)).join(',');
    const [fromCommlog, fromInsVerify] = pats.length ? await Promise.all([
      od.lastVerified({ date }).catch(() => null),
      od.report('insurance_remaining', { patients: ids }).then((r) => r.rows).catch(() => null),
    ]) : [null, null];
    // Who has insurance, and with which carriers (insurance_remaining has a row per plan).
    const carriersOf = fromInsVerify ? new Map() : null;
    const yearStart = new Map(); const changedOn = new Map();
    for (const r of fromInsVerify || []) {
      const n = Number(r.PatNum);
      if (!carriersOf.has(n)) carriersOf.set(n, []);
      if (r.Carrier) carriersOf.get(n).push(String(r.Carrier));
      const ys = String(r.BenefitYearStart || '').slice(0, 10);
      if (ys && (!yearStart.has(n) || ys > yearStart.get(n))) yearStart.set(n, ys);
      // Coverage changed (#157): the plan link, subscriber or plan was edited (gateway 0.52+).
      const cc = String(r.CoverageChanged || '').slice(0, 10);
      if (cc && (!changedOn.has(n) || cc > changedOn.get(n))) changedOn.set(n, cc);
    }
    // Every visit of the day per patient (a patient can have two appointments).
    const visitsOf = new Map();
    for (const r of sched) { const n = Number(r.PatNum); visitsOf.set(n, [...(visitsOf.get(n) || []), r]); }
    // Eligible now (#487 item 1): one frequency_history call for the day (gateway 0.52+; older: none).
    const freqRows = await od.report('frequency_history', { date }).then((x) => x.rows).catch(() => []);
    const freqOf = new Map();
    for (const f of freqRows) { const n = Number(f.PatNum); freqOf.set(n, [...(freqOf.get(n) || []), f]); }
    const odLast = new Map();
    for (const r of [...(fromCommlog || []), ...(fromInsVerify || [])]) {
      const n = Number(r.PatNum); const d = String(r.LastVerified || '').slice(0, 10);
      if (d && (!odLast.has(n) || d > odLast.get(n))) odLast.set(n, d);
    }
    const ours = store.lastWritten([CARD, BOOKLET, VERIFY]);
    const cut = reverifyCutoff();
    const rows = []; let verified = 0;
    for (const r of pats) {
      const n = Number(r.PatNum);
      // #433: no insurance on file and prepay plans (e.g. Devoted) are "need a look": Flex can't verify them.
      const kind = carriersOf && !carriersOf.has(n) ? 'none' : carriersOf ? planKind(carriersOf.get(n)) : 'verify';
      const last = [odLast.get(n) || '', String(ours[n] || '').slice(0, 10)].sort().pop() || '';
      const ys = yearStart.get(n) || '';
      const sinceYear = !!(last && ys && last < ys);
      // "Plan changed" only when the change is on a later day than the verification (#157: the same day is the verifying itself).
      const planChanged = !!(last && changedOn.get(n) && changedOn.get(n) > last);
      // Eligible now (#487 item 1): something scheduled that the plan won't cover yet.
      const notYet = notCoveredYet(freqOf.get(n), visitsOf.get(n) || [r], date);
      if (kind !== 'none' && kind !== 'prepay' && last && last >= cut && !sinceYear && !planChanged && !notYet.length) { verified++; continue; }
      const visits = visitsOf.get(n) || [r];
      const isNew = visits.some((v) => v.IsNewPatient === true || v.IsNewPatient === 1 || v.IsNewPatient === '1');
      const treatment = visits.some((v) => FULL_BREAKDOWN.test(String(v.Procedures || '')));
      const reasons = kind === 'none' ? ['no insurance on file'] : kind === 'prepay' ? ['prepay plan: patient pays, then is reimbursed'] : [
        ...(isNew ? ['new patient'] : []),
        ...(treatment ? ['treatment visit'] : []),
        ...(kind === 'call' ? ['call the insurer'] : []),
        ...(planChanged ? ['plan changed'] : []),
        ...notYet,
        ...(last && last >= cut && !sinceYear ? [] : [sinceYear ? 'not checked since the plan year started' : last ? `last checked ${last}` : 'never checked']),
      ];
      const name = shortName({ LName: r.LName, FName: r.FName, Preferred: r.Preferred });
      od.remember && od.remember({ PatNum: n, LName: r.LName, FName: r.FName, Preferred: r.Preferred });
      rows.push({ PatNum: n, name, time: r.Time || '', last, kind, reasons, full: (isNew || treatment) && kind !== 'none' && kind !== 'prepay' });
    }
    const value = { date, rows, total: pats.length, verified };
    tileCache.set(`verify:${date}`, { at: now(), value });
    return value;
  }

  // Calm home (CONTRACT §5, Ryan 2026-12-12): a short number and label, most important first
  // (never verified, then the oldest), and no patient names unless X-TDC-Office says names are on.
  async function verifyTile(office, showNames) {
    const base = { title: 'Insurance to verify', link: '/', updated: new Date(now()).toISOString() };
    if (!(await ensureStage())) return { ...base, value: '—', label: 'paused (Open Dental check)', status: 'warn', items: [] };
    try {
      const v = await withTimeout(toVerify(office), 2500);
      if (!v.date) return { ...base, value: '0', label: 'no clinic day ahead', status: 'ok', items: [] };
      const day = new Date(`${v.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      // #433 (Ryan 2026-12-16): "Tomorrow: 14 of 16 verified by Flex · 2 need a look". Flex's misses
      // first (it should have checked these), then plans to phone, then no insurance and prepay plans.
      const order = { verify: 0, call: 1, none: 2, prepay: 3 };
      const rows = [...v.rows].sort((x, y) => (order[x.kind] - order[y.kind]) || (x.last || '').localeCompare(y.last || '') || String(x.time).localeCompare(String(y.time)));
      const month = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
      const why = (r) => (r.kind === 'none' ? 'no insurance on file' : r.kind === 'prepay' ? 'prepay plan' : [r.kind === 'call' ? 'call the insurer' : '', r.last ? `last ${month(r.last)}` : 'never verified'].filter(Boolean).join(' · '));
      return {
        ...base,
        title: `Insurance for ${day}`,
        value: String(rows.length),
        label: rows.length ? `need a look · ${v.verified} of ${v.total} verified by Flex` : `all ${v.total} verified by Flex`,
        status: rows.length ? 'warn' : 'ok', // worth a look, never red (DESIGN.md tile colours)
        items: rows.slice(0, 8).map((r) => ({
          text: [r.time, showNames ? r.name : '', why(r)].filter(Boolean).join(' · '),
          href: `/patient/${r.PatNum}`,
        })),
      };
    } catch (e) {
      return { ...base, value: '—', label: e.code === 'timeout' ? 'Open Dental is slow; try again shortly' : 'couldn\'t read the schedule', status: 'warn', items: [] };
    }
  }

  // ------------------------------------------------------------ drafts
  function newDraft(kind, patNum, who, extra) {
    return { id: store.newId(), kind, patNum, version: 1, createdAt: new Date(now()).toISOString(), by: { user: who.user, name: who.name }, steps: {}, ...extra };
  }

  async function makeDraft({ kind, patNum, who, doc, planNum }) {
    const bd = await breakdown(patNum);
    if (kind === CARD) {
      const { match } = compareCard(doc, bd.plans);
      const usable = match && match.planNum;
      return newDraft(CARD, patNum, who, {
        fields: doc,
        plan: { choice: usable ? 'existing' : 'new', planNum: usable ? match.planNum : null },
        coverage: {
          action: usable && match.patPlanNum ? 'update' : 'add', patPlanNum: usable ? match.patPlanNum : null,
          ordinal: usable ? match.ordinal : (bd.plans.length ? 2 : 1),
          relationship: usable && match.relationshipCode !== null ? match.relationshipCode : 0,
          subscriber: usable && match.subscriber && match.subscriber !== patNum ? match.subscriber : 'self',
          expect: usable ? coverageExpect(match) : null,
        },
      });
    }
    if (kind === BOOKLET) {
      const plan = bd.plans.find((p) => p.planNum && p.planNum === Number(planNum)) || bd.plans.find((p) => p.planNum) || null;
      const covcats = plan ? await od.covcats() : [];
      const differences = plan ? compareBooklet(doc, plan, covcats) : [];
      return newDraft(BOOKLET, patNum, who, {
        doc, planNum: plan ? plan.planNum : null, patPlanNum: plan ? plan.patPlanNum : null, carrier: plan ? plan.carrier : '', patientsOnPlan: plan ? plan.patientsOnPlan || 0 : 0,
        covcats, differences, selected: differences.filter((d) => d.change).map((d) => d.key), sharedOk: false,
        noPlan: !plan,
      });
    }
    return newDraft(EOB, patNum, who, { doc });
  }

  // Cards and Open Dental name carriers differently ("Delta Dental of Oregon" vs "DELTA OREGON",
  // found 2026-12-24). Try the name as read, then without filler words, then by payer ID; the group
  // number, when read, must always match.
  async function matchPlans(f) {
    const group = String(f.groupNumber || '').trim() || undefined;
    const tries = [];
    const name = String(f.carrier || '').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    tries.push(name);
    const core = name.split(' ').filter((w) => !CARRIER_FILLER.has(w.toLowerCase())).join(' ');
    if (core && core !== name) tries.push(core);
    let failed = false;
    for (const carrier_name of tries) {
      const r = await od.findPlans({ carrier_name, group_num: group }).catch(() => { failed = true; return []; });
      if (r === null) return null;
      if (r.length) return r;
    }
    const payer = String(f.payerId || '').trim();
    if (payer) {
      const r = await od.findPlans({ elect_id: payer, group_num: group }).catch(() => { failed = true; return []; });
      if (r && r.length) return r;
    }
    return failed ? 'error' : [];
  }

  async function draftView(draft) {
    let current = { match: null, differences: [], plans: [] }; let candidates = null;
    if (draft.kind === CARD) {
      const bd = await breakdown(draft.patNum);
      current = { ...compareCard(draft.fields, bd.plans), plans: bd.plans };
      // null: the Connector's plan search isn't there; 'none-read': no carrier on the card; 'error': the search failed.
      candidates = !String(draft.fields.carrier || '').trim() ? 'none-read' : await matchPlans(draft.fields);
    }
    return { candidates, current, canWrite: od.canWrite(), writeNote: writeNote(draft.patNum) };
  }

  function applyEdits(draft, form) {
    if (draft.kind === CLAIM) {
      const clip = (v, max) => String(v || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ').trim().slice(0, max);
      if (form.has('note')) draft.note = clip(form.get('note'), 200).replace(/\s+/g, ' ');
      if (form.has('narrative')) draft.narrative = clip(form.get('narrative').replace(/\r?\n/g, '\n'), 1800);
      draft.resend = form.get('resend') === '1' && !!draft.canResend;
      return;
    }
    if (draft.kind === CARD) {
      const f = draft.fields;
      for (const [k, max] of [['carrier', 100], ['memberId', 40], ['groupNumber', 40], ['groupName', 100], ['payerId', 20], ['phone', 30], ['subscriberName', 80], ['claimsAddress', 200]]) {
        if (form.has(k)) f[k] = String(form.get(k) || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
      }
      const plan = form.get('plan');
      if (plan === 'new') draft.plan = { choice: 'new', planNum: null };
      else if (/^\d{1,9}$/.test(plan || '')) draft.plan = { choice: 'existing', planNum: Number(plan) };
      // "coverage", not "action": the buttons are named action (TDC-Insurance live test, 2026-12-02).
      const action = String(form.get('coverage') || '');
      const c = draft.coverage;
      if (action === 'add') { c.action = 'add'; c.patPlanNum = null; c.expect = null; }
      else if (/^update:\d{1,9}$/.test(action)) {
        const n = Number(action.slice(7));
        if (c.patPlanNum !== n) { c.expect = null; } // a different coverage: writer re-reads what to expect
        c.action = 'update'; c.patPlanNum = n;
      }
      if (['1', '2'].includes(form.get('ordinal'))) c.ordinal = Number(form.get('ordinal'));
      if (/^\d$/.test(form.get('relationship') || '')) c.relationship = Number(form.get('relationship'));
      const sub = String(form.get('subscriber') || '').trim();
      c.subscriber = /^\d{1,9}$/.test(sub) && Number(sub) !== draft.patNum ? Number(sub) : 'self';
    } else if (draft.kind === BOOKLET) {
      const keys = new Set((draft.differences || []).filter((d) => d.change).map((d) => d.key));
      draft.selected = form.getAll('sel').filter((k) => keys.has(k));
      draft.sharedOk = form.get('sharedOk') === '1';
    }
  }

  async function fillExpect(draft) {
    // For an update, Open Dental must still hold what the person saw: read it now if unknown.
    if (draft.kind !== CARD || draft.coverage.action !== 'update' || draft.coverage.expect) return;
    const bd = await breakdown(draft.patNum);
    const p = bd.plans.find((x) => x.patPlanNum === Number(draft.coverage.patPlanNum));
    if (!p) throw new ConfirmError('That coverage is no longer on this patient. Pick "Add this coverage" or check Open Dental.');
    draft.coverage.expect = coverageExpect(p);
  }

  function historyEntry(draft, result, who, extra = {}) {
    const changed = draft.kind === BOOKLET ? (draft.differences || []).filter((d) => d.change && draft.selected.includes(d.key)).map((d) => d.what)
      : draft.kind === CARD ? [draft.plan.choice === 'new' ? 'new plan' : 'existing plan', draft.coverage.action === 'update' ? 'coverage updated' : 'coverage added']
        : draft.kind === CLAIM ? ['claim note', ...(draft.resend ? ['back to Send Claims'] : [])]
          : ['commlog'];
    return {
      at: new Date(now()).toISOString(), kind: draft.kind, patNum: draft.patNum,
      planNum: Number(draft.steps?.planNum || draft.plan?.planNum || draft.planNum) || null,
      result, by: { user: who.user, name: who.name }, changed,
      ...(draft.kind === CLAIM ? { claimNum: Number(draft.claimNum) } : {}),
      ...(Number.isFinite(draft.readSeconds) ? { readSeconds: draft.readSeconds } : {}),
      ...(draft.source && draft.source.from === 'imaging' ? { from: 'imaging', cardSaved: draft.source.saved || null } : {}), ...extra,
    };
  }

  async function runConfirm(res, who, draft) {
    writing.add(draft.id);
    const flashKey = `${who.user}:${draft.id}`;
    try {
      const save = async (d) => { store.saveDraft(d); };
      await fillExpect(draft);
      const result = await confirmDraft({ od, draft, who, policy: policy(), save, today: today() });
      store.deleteDraft(draft.id);
      store.addHistory(historyEntry(draft, 'written', who, { readBackOk: result.allOk }));
      tileCache.clear();
      const rid = crypto.randomBytes(9).toString('base64url');
      results.set(rid, { result, patNum: draft.patNum, user: who.user, at: now() });
      sweep();
      return redirect(res, `${who.base}/done/${rid}`);
    } catch (e) {
      store.saveDraft(draft); // keeps the steps already written, so they aren't written twice
      flashes.set(flashKey, e instanceof ConfirmError || e.code === 'no_write_tools' ? e.message
        : e.code === 'exists' || (draft.kind === CLAIM && e.status === 409) ? 'The claim note changed in Open Dental since it was read. Nothing was written; reload the claim and check again.'
        : e.code === 'changed' ? 'Open Dental changed since this was read. Nothing more was written; reload and check again.'
          : e.status === 429 || /rate limit/i.test(e.message || '') ? 'Open Dental is busy (too many requests this minute). Wait a minute and press Confirm again; nothing is written twice.'
            : e.code === 'not_applied' ? `${e.message} Nothing more was written.`
              : e.code === 'too_many' ? `${e.message} Nothing was changed.`
              : `Open Dental said: ${e.message}`);
      log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'confirm-failed', user: who.user, code: e.code || e.name }));
      return redirect(res, `${who.base}/draft/${draft.id}`);
    } finally {
      writing.delete(draft.id);
    }
  }

  // ------------------------------------------------------------ routes
  async function handle(req, res, who) {
    const url = new URL(req.url, 'http://module.local');
    const p = url.pathname;
    const M = req.method;

    if (p === '/manifest.json' && M === 'GET') return json(res, 200, MANIFEST);
    if (STATIC[p] && M === 'GET') {
      const [file, type] = STATIC[p];
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'max-age=300' });
      return res.end(fs.readFileSync(path.join(__dirname, '..', 'public', file)));
    }
    if (!hasRole(who, VIEW_ROLES)) {
      if (p.startsWith('/tiles/')) return json(res, 403, { error: 'not allowed' });
      return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Insurance is for the front desk, admins, doctors, hygienists and the owner.' }));
    }
    if (p === '/tiles/verify' && M === 'GET') return json(res, 200, await verifyTile(officeFromHeaders(req), !/(^|;)\s*names=0\s*(;|$)/.test(String(req.headers['x-tdc-office'] || ''))));

    if (p === '/settings') {
      if (!hasRole(who, SETTINGS_ROLES)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Settings are for the owner and admins.' }));
      let saved = false;
      if (M === 'POST') {
        const form = new URLSearchParams(await readBody(req, 16 * 1024));
        const notSaved = (text) => send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Not saved', text }));
        const part = String(form.get('part') || 'flex');
        if (part === 'flex') {
          const clean = (k) => String(form.get(k) || '').split(/\r?\n/).map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 100).join('\n');
          const months = form.get('reverifyMonths') === null ? undefined : Number(form.get('reverifyMonths'));
          if (months !== undefined && !(Number.isInteger(months) && months >= 1 && months <= 24)) return notSaved('Re-verify after: a whole number of months, 1 to 24.');
          store.saveSettings({ callCarriers: clean('callCarriers'), prepayCarriers: clean('prepayCarriers'), ...(months !== undefined ? { reverifyMonths: months } : {}) }); // flexUrl kept as the fallback
          tileCache.clear();
        }
        saved = true;
      } else if (M !== 'GET') return send(res, 405, 'Method not allowed', 'text/plain');
      return send(res, 200, pages.settingsPage(who, pageOpts(who), { settings: store.getSettings(), flexSet: !!flexBase(), writePatNums, saved, canWrite: od.canWrite() }));
    }

    let m;
    // ---- Claims (roadmap #487 items 4-7; gateway 0.53+)
    if (p === '/claims' && M === 'GET') {
      if (!(await ensureStage())) return send(res, 503, pages.pausedPage(who, pageOpts(who), state.paused));
      const fu = await od.report('claims_followup', {}).then((x) => x.rows).catch((e) => e);
      if (fu instanceof Error) {
        const old = Number(fu.status) === 404 || Number(fu.status) === 400;
        return send(res, 200, claimPages.claimsPage(who, pageOpts(who), { f: followup([]), preauths: null, error: old ? 'Claims need gateway 0.53 or newer (Dashboard → Settings → Updates).' : 'Couldn\'t read claims from Open Dental right now. Try again shortly.' }));
      }
      const pre = await od.report('preauths', {}).then((x) => x.rows).catch(() => null);
      return send(res, 200, claimPages.claimsPage(who, pageOpts(who), { f: followup(fu, (c) => { const l = carrierList(store.getSettings().prepayCarriers); return !!c && l.some((x) => String(c).toLowerCase().includes(x)); }), preauths: pre, error: '' }));
    }
    if ((m = p.match(/^\/claims\/(\d{1,9})(\/help|\/narrative)?$/))) {
      if (!(await ensureStage())) return send(res, 503, pages.pausedPage(who, pageOpts(who), state.paused));
      const claimNum = Number(m[1]); const part = m[2] || '';
      let patNum = Number(url.searchParams.get('patient'));
      if (M === 'POST') { const form = new URLSearchParams(await readBody(req, 4 * 1024)); patNum = Number(form.get('patient')); }
      if (!Number.isInteger(patNum) || patNum <= 0) return send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Which patient?', text: 'Open the claim from Claims to chase.' }));
      const rows = await od.report('claim_detail', { claim: claimNum, patient: patNum }).then((x) => x.rows).catch(() => null);
      if (!rows || !rows.length) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Claim not found', text: 'That claim isn\'t on this patient, or Open Dental couldn\'t be read. Go back to Claims to chase.' }));
      const patient = await od.getPatient(patNum).catch(() => null);
      const draft = store.listDrafts().find((d) => d.kind === CLAIM && Number(d.claimNum) === claimNum) || null;
      if (part === '/narrative' && M === 'GET') {
        if (!draft) return redirect(res, `${who.base}/claims/${claimNum}?patient=${patNum}`);
        return send(res, 200, claimPages.narrativePage(who, pageOpts(who), { rows, claimNum, patient, draft }));
      }
      if (part === '/help' && M === 'POST') {
        if (!canConfirm(who)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'The front desk, an admin or the owner can draft a narrative.' }));
        if (draft) return redirect(res, `${who.base}/claims/${claimNum}?patient=${patNum}`);
        try {
          const started = Date.now();
          const help = await draftClaimHelp({ claude, model: aiModel(), rows });
          const c = rows[0];
          const d = newDraft(CLAIM, patNum, who, {
            claimNum, status: c.ClaimStatus, expectNote: String(c.ClaimNote || ''), help, note: help.claimNote, narrative: help.narrative,
            canResend: c.ClaimStatus === 'S' && !rows.some((r) => Number(r.InsPayAmt) > 0), resend: false,
            readSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
          });
          store.saveDraft(d);
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'claim-help', seconds: d.readSeconds }));
          return redirect(res, `${who.base}/claims/${claimNum}?patient=${patNum}`);
        } catch (e) {
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'claim-help-failed', code: e.code || e.name }));
          return send(res, 200, claimPages.claimPage(who, pageOpts(who), { rows, claimNum, patNum, patient, draft: null, flash: '', canConfirm: true, error: e.status === 429 ? 'Claude is busy. Try again in a minute.' : String(e.message || 'Claude couldn\'t read this claim.') }));
        }
      }
      if (part === '' && M === 'GET') {
        const fk = draft ? `${who.user}:${draft.id}` : '';
        const flash = fk ? (flashes.get(fk) || '') : '';
        if (fk) flashes.delete(fk);
        return send(res, 200, claimPages.claimPage(who, pageOpts(who), { rows, claimNum, patNum, patient, draft, flash, canConfirm: canConfirm(who), error: '' }));
      }
      return send(res, 405, 'Method not allowed', 'text/plain');
    }
    if (p === '/history' && M === 'GET') {
      const all = hasRole(who, SETTINGS_ROLES) && url.searchParams.get('all') === '1';
      const entries = store.listHistory({ user: all ? null : who.user, limit: 200 });
      if (await ensureStage()) await warmNames(entries.map((e) => e.patNum)).catch(() => {});
      return send(res, 200, pages.historyPage(who, pageOpts(who), { entries, nameOf, all }));
    }

    // Everything below shows or changes patient information.
    if (!(await ensureStage())) {
      if (p === '/patient-search') return json(res, 503, { patients: [], error: 'Paused' });
      return send(res, 503, pages.pausedPage(who, pageOpts(who), state.paused));
    }
    // Go to's patient search (CONTRACT §4 patients, 2026-12-22): JSON, nothing kept, the log has the path only.
    if (p === '/patient-search' && M === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      if (q.length < 2 && !/^\d{1,9}$/.test(q)) return json(res, 200, { patients: [] });
      let found;
      try { found = await od.searchPatients(q); } catch { return json(res, 502, { patients: [], error: 'Open Dental did not answer' }); }
      return json(res, 200, { patients: (found || []).slice(0, 10).map((x) => ({
        patNum: x.PatNum, name: shortName(x),
        ...(x.Birthdate && x.Birthdate !== '0001-01-01' ? { born: String(x.Birthdate).slice(0, 10) } : {}),
        ...(x.PatStatus ? { status: String(x.PatStatus) } : {}),
      })) });
    }

    if (p === '/' && M === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      const results2 = q ? await od.searchPatients(q) : null;
      const drafts = store.listDrafts().filter(() => canConfirm(who));
      await warmNames(drafts.map((d) => d.patNum)).catch(() => {});
      const ready = await withTimeout(readyDays(officeFromHeaders(req)), 8000).catch(() => null);
      return send(res, 200, pages.homePage(who, { current: '/', ...pageOpts(who) }, { search: q, results: results2, error: '', ready, drafts: drafts.map((d) => ({ ...d, name: nameOf(d.patNum) })) }));
    }

    if ((m = p.match(/^\/patient\/(\d{1,9})(\/read|\/read-imaging|\/print|\/verify)?$/))) {
      const patNum = Number(m[1]);
      const patient = await od.getPatient(patNum).catch((e) => { if (e.status === 404 || e.code === 'not_found') return null; throw e; });
      if (!patient) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'No such patient', text: `There is no patient #${patNum}.` }));
      const sub = m[2] || '';

      if (!sub && M === 'GET') {
        const bd = await breakdown(patNum);
        const drafts = canConfirm(who) ? store.listDrafts().filter((d) => d.patNum === patNum) : [];
        const notice = url.searchParams.get('discarded') ? 'Discarded. Nothing was written.' : '';
        const verified = bd.plans.length ? await withTimeout(verifiedInfo(patNum), 4000).catch(() => null) : null;
        const eligible = await withTimeout(od.report('frequency_history', { patients: String(patNum) }), 4000).then((x) => x.rows).catch(() => null);
        return send(res, 200, pages.breakdownPage(who, pageOpts(who), { patient, bd, canConfirm: canConfirm(who), canWrite: od.canWrite(), drafts, notice, error: '', flex: flexLink(patNum), verified, eligible, planKind: bd.plans.length ? planKind(bd.plans.map((p) => p.carrier).filter(Boolean)) : '' }));
      }
      if (sub === '/print' && M === 'GET') {
        return send(res, 200, pages.printPage(who, pageOpts(who), { patient, bd: await breakdown(patNum), today: today() }));
      }
      if (!canConfirm(who)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Reading cards and documents is for the front desk, admins and the owner. Doctors and hygienists can view and print.' }));

      if (sub === '/read' && M === 'GET') {
        const kind = KINDS.includes(url.searchParams.get('kind')) ? url.searchParams.get('kind') : CARD;
        const bd = kind === BOOKLET ? await breakdown(patNum) : { plans: [] };
        // Cards already scanned into Open Dental Imaging (#361), newest first, each with its date.
        const imaging = kind === CARD ? await imagingCards(patNum) : null;
        return send(res, 200, pages.readPage(who, pageOpts(who), { patient, kind, plans: bd.plans.filter((x) => x.planNum), error: '', imaging, today: today() }));
      }
      if (sub === '/read-imaging' && M === 'POST') {
        // Read a card picture saved in Imaging (#361). The file stays in memory for the one Claude
        // read, like a desk photo: never stored or logged. Its saved date goes on the draft.
        const form = new URLSearchParams(await readBody(req, 4 * 1024));
        const docNum = Number(form.get('docNum'));
        const again = async (error) => send(res, 200, pages.readPage(who, pageOpts(who), { patient, kind: CARD, plans: [], error, imaging: await imagingCards(patNum), today: today() }));
        if (!Number.isInteger(docNum) || docNum <= 0) return again('Pick one of the card pictures.');
        let file;
        try { file = await withTimeout(od.documentFile(patNum, docNum), 30000); } catch (e) { return again(imagingError(e)); }
        if (!file || !/^image\//.test(String(file.mime || ''))) return again('That file isn\'t a picture of a card. Pick another, or take a photo.');
        try {
          const started = Date.now(); const stats = {};
          const doc = await readDocument({ claude, kind: CARD, upload: { mediaType: String(file.mime), base64: String(file.base64 || ''), text: '' }, model: aiModel(), stats });
          const source = { from: 'imaging', docNum, saved: String(file.DateCreated || '').slice(0, 10), changed: String(file.DateTStamp || '').slice(0, 10) };
          file = null;
          const readSeconds = Math.max(1, Math.round((Date.now() - started) / 1000));
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'read', kind: CARD, from: 'imaging', seconds: readSeconds, calls: stats.calls }));
          const draft = { ...(await makeDraft({ kind: CARD, patNum, who, doc, planNum: null })), readSeconds, source };
          store.saveDraft(draft);
          res.writeHead(303, { Location: `${who.base}/draft/${draft.id}` });
          return res.end();
        } catch (e) {
          file = null;
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'read-failed', user: who.user, kind: CARD, from: 'imaging', code: e.code || e.name }));
          return again(e.message);
        }
      }
      if (sub === '/read' && M === 'POST') {
        // JSON from public/insurance.js: { kind, mediaType, base64 } or { kind, text }. Memory only:
        // the photo or document is sent to Claude and then forgotten; never stored or logged.
        let body;
        try { body = JSON.parse(await readBody(req, MAX_UPLOAD)); } catch (e) { if (e.status === 413) throw e; return json(res, 400, { error: 'That upload could not be read.' }); }
        const kind = KINDS.includes(body.kind) ? body.kind : null;
        if (!kind) return json(res, 400, { error: 'Unknown document type.' });
        const planNum = Number(body.planNum) || null;
        try {
          const started = Date.now(); const stats = {};
          const doc = await readDocument({ claude, kind, upload: { mediaType: String(body.mediaType || ''), base64: body.base64 ? String(body.base64) : '', text: body.text }, model: aiModel(), stats });
          body = null;
          const readSeconds = Math.max(1, Math.round((Date.now() - started) / 1000));
          // Seconds and call count only: no patient, no document content (#12).
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'read', kind, seconds: readSeconds, calls: stats.calls }));
          const draft = { ...(await makeDraft({ kind, patNum, who, doc, planNum })), readSeconds };
          store.saveDraft(draft);
          const view = await draftView(draft);
          return json(res, 200, { url: `${who.base}/draft/${draft.id}`, html: pages.draftForm(who, draft, { ...view, canConfirm: true }) });
        } catch (e) {
          body = null;
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'read-failed', user: who.user, kind, code: e.code || e.name }));
          return json(res, 422, { error: e.message });
        }
      }
      if (sub === '/verify' && M === 'POST') {
        const form = new URLSearchParams(await readBody(req, 8 * 1024));
        // Check first; save nothing that can't be written (TDC-Insurance#6).
        const allowed = writeAllowed(policy(), patNum);
        const why = !allowed.ok ? allowed.why.replace(', so nothing was written', '. Nothing was written')
          : !od.canWrite() ? 'Saving to Open Dental isn\'t available yet. Nothing was written.' : '';
        if (why) {
          const bd0 = await breakdown(patNum);
          return send(res, 200, pages.breakdownPage(who, pageOpts(who), { patient, bd: bd0, canConfirm: true, canWrite: od.canWrite(), drafts: store.listDrafts().filter((d) => d.patNum === patNum), notice: '', error: why, flex: flexLink(patNum) }));
        }
        const bd = await breakdown(patNum);
        const draft = newDraft(VERIFY, patNum, who, { note: String(form.get('note') || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 300), patPlanNums: bd.plans.map((p) => p.patPlanNum).filter(Boolean) });
        store.saveDraft(draft);
        return runConfirm(res, who, draft);
      }
      return send(res, 405, 'Method not allowed', 'text/plain');
    }

    if ((m = p.match(/^\/draft\/([A-Za-z0-9_-]{6,30})$/))) {
      if (!canConfirm(who)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Drafts are for the front desk, admins and the owner.' }));
      const draft = store.getDraft(m[1]);
      if (!draft) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Draft not found', text: 'It may have been confirmed or discarded already. Check History.' }));
      const flashKey = `${who.user}:${draft.id}`;
      const claimHref = draft.kind === CLAIM ? `${who.base}/claims/${Number(draft.claimNum)}?patient=${Number(draft.patNum)}` : '';
      if (M === 'GET' && draft.kind === CLAIM) return redirect(res, claimHref);
      if (M === 'GET') {
        const patient = await od.getPatient(draft.patNum).catch(() => null);
        const flash = flashes.get(flashKey) || ''; flashes.delete(flashKey);
        return send(res, 200, pages.draftPage(who, pageOpts(who), { draft, patient, flash, ...(await draftView(draft)), canConfirm: true, today: today() }));
      }
      if (M !== 'POST') return send(res, 405, 'Method not allowed', 'text/plain');
      const form = new URLSearchParams(await readBody(req, 64 * 1024));
      const action = String(form.get('action') || 'save');
      if (writing.has(draft.id)) { flashes.set(flashKey, 'This is being saved right now. Wait a moment.'); return redirect(res, claimHref || `${who.base}/draft/${draft.id}`); }
      if (Number(form.get('version')) !== draft.version) {
        flashes.set(flashKey, 'Someone else changed this while you had it open. This is the newest version; check it and try again.');
        return redirect(res, claimHref || `${who.base}/draft/${draft.id}`);
      }
      if (action === 'discard') {
        store.deleteDraft(draft.id);
        store.addHistory(historyEntry(draft, 'discarded', who));
        return redirect(res, claimHref || `${who.base}/patient/${draft.patNum}?discarded=1`);
      }
      const started = draft.steps && Object.keys(draft.steps).length > 0;
      if (!started) applyEdits(draft, form); // once anything is written, the form can't change what's left
      draft.version += 1;
      store.saveDraft(draft);
      if (action !== 'confirm') return redirect(res, claimHref || `${who.base}/draft/${draft.id}`);
      return runConfirm(res, who, draft);
    }

    if ((m = p.match(/^\/done\/([A-Za-z0-9_-]{6,30})$/)) && M === 'GET') {
      const r = results.get(m[1]);
      if (!r || r.user !== who.user) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Already closed', status: 'ok', text: 'This result is no longer shown here. Check History, or Open Dental.' }));
      const patient = await od.getPatient(r.patNum).catch(() => null);
      return send(res, 200, pages.donePage(who, pageOpts(who), { result: r.result, patient, patNum: r.patNum }));
    }

    return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Not found', text: 'There is no page here.' }));
  }

  const server = http.createServer((req, res) => {
    const start = now();
    let user = '-';
    res.on('finish', () => {
      // CONTRACT §8: one line per request; no query string, no bodies, no names.
      log(JSON.stringify({ time: new Date(now()).toISOString(), user, method: req.method, path: req.url.split('?')[0], status: res.statusCode, ms: now() - start }));
    });
    if (req.method === 'GET' && req.url === '/health') return json(res, 200, { ok: true, version: VERSION, contract: 1 });
    const key = currentSecret();
    const who = key ? verifyTdcRequest(key, req) : null;
    if (!who) { req.resume(); return send(res, 401, 'Unauthorized', 'text/plain'); }
    user = who.user;
    who.flex = flexBase(); // Flex link on every patient row (Ryan, 2026-12-15)
    // Tooth numbers as the office set them (CONTRACT §8 TDC_TEETH, #436): FDI for "fdi", Universal otherwise.
    who.teeth = String((settings && typeof settings.get === 'function' && settings.get('TDC_TEETH')) || '').trim().toLowerCase() === 'fdi' ? 'fdi' : 'universal';
    const office = officeFromHeaders(req);
    if (office.tz && office.tz !== pages.getTimeZone() && pages.setTimeZone(office.tz)) process.env.TZ = office.tz;
    handle(req, res, who).catch((err) => {
      log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'error', user, path: req.url.split('?')[0], code: err.code || err.name, status: err.status || 500 }));
      if (res.headersSent) return res.destroy();
      if (err.status === 413) return send(res, 413, 'Too large', 'text/plain');
      const text = err.code === 'unreachable' ? 'Open Dental (the gateway) can\'t be reached right now. Try again in a minute.'
        : err.status === 429 || /rate limit/i.test(err.message || '') ? 'Open Dental is busy (too many requests this minute). Wait a minute and try again.'
          : `Something went wrong: ${err.message}`;
      return send(res, 502, pages.messagePage(who, pageOpts(who), { title: 'Couldn\'t load this page', text }));
    });
    return undefined;
  });
  server.requestTimeout = 180000; // Claude reading a long PDF can take a while

  let timer = null;
  return {
    server, state, checkStage,
    /** The Dashboard switched Open Dental (CONTRACT §8 recheck): forget everything, check again. */
    async recheck() {
      if (od.reset) od.reset();
      tileCache.clear();
      state.openDental = null;
      await checkStage();
    },
    start() { timer = setInterval(() => { checkStage(); sweep(); store.prune(); }, STAGE_EVERY_MS); timer.unref(); return checkStage(); },
    stop() { clearInterval(timer); clearTimeout(retryTimer); },
  };
}

module.exports = { createApp, MANIFEST, VIEW_ROLES, officeToday, nextClinicDay };
