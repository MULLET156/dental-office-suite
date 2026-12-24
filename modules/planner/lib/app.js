'use strict';
// All routes for the Treatment Planner module (CONTRACT.md v1).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifyTdcRequest, hasRole, officeFromHeaders } = require('./tdc-verify');
const pages = require('./pages');
const { makeDraft, normalizeLines, PLAN, NOTE, FINDING } = require('./drafting');
const { applyOrder, applySuggestion } = require('./order');
const { parseBundles, unknownCodes, bundlesFromButtons, MAX_TEXT: BUNDLES_MAX } = require('./bundles');
const { confirmDraft, writeAllowed, ConfirmError, CONFIRM_ROLES, undoPlan, UNDO_MINUTES } = require('./writer');
const WORDS = require('./words');
const { MAX_AUDIO_BYTES } = require('./whisper');
const { shortName } = require('./od');
const UNSIGNED_DAYS = 30;
const { changedShare, startToConfirmSeconds, speedStats, planWords } = require('./speed');
const teeth = require('./teeth');

const { openDentalKind } = require('./od');
const VERSION = require('../package.json').version;
const VIEW_ROLES = ['owner', 'doctor', 'hygienist', 'assistant'];
const SETTINGS_ROLES = ['owner', 'admin'];
const STAGE_EVERY_MS = 5 * 60 * 1000;
// While paused, look again every 5 s (#36: after a suite restart the gateway starts a few seconds
// after us). A pause is logged only once it has lasted 2 minutes, so start-up races stay quiet.
const PAUSED_EVERY_MS = 5 * 1000;
const PAUSE_LOG_AFTER_MS = 2 * 60 * 1000;

const MANIFEST = {
  contract: 1,
  id: 'planner',
  name: 'Treatment Planner',
  version: VERSION,
  description: 'Large treatment plans by voice: findings, a diagnosis on every line, the office\'s code bundles, then Confirm to write the plan to Open Dental',
  icon: 'clipboard',
  opendental: 'write', // CONTRACT §4
  uses: ['ai', 'flex'], // CONTRACT §4/§8 (#273, #335): the AI keys ticked OK for patient information, and FLEX_URL
  // CONTRACT §4 patients (Ryan, 2026-12-22): the shared patient menu and Go to's patient search.
  patients: { open: '/?pat={patnum}', label: 'Plan treatment', search: '/patient-search' },
  roles: VIEW_ROLES,
  nav: [
    { label: 'New dictation', path: '/' },
    { label: 'History', path: '/history' },
  ],
  // One Settings door (CONTRACT §4): shown in Dashboard → Settings → Apps.
  settings: { path: '/settings', description: 'Code bundles, finding codes, procedure buttons and the diagnosis rule' },
  // Calm home (CONTRACT §5). Unsigned notes moved to Smart Notes (one fact, one tile).
  tiles: [
    { id: 'drafts', title: 'Plans waiting', path: '/tiles/drafts', roles: VIEW_ROLES, refreshSeconds: 60 },
  ],
};

const STATIC = {
  '/static/planner.js': ['planner.js', 'text/javascript; charset=utf-8'],
  '/static/planner.css': ['planner.css', 'text/css; charset=utf-8'],
  '/static/examnote.js': ['examnote.js', 'text/javascript; charset=utf-8'],
  '/static/predict.js': ['predict.js', 'text/javascript; charset=utf-8'],
};

function officeToday(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: pages.getTimeZone() });
}

function readBytes(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const readBody = (req, limit) => readBytes(req, limit).then((b) => b.toString('utf8'));

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms).unref())]);
}

/**
 * @param {object} o
 * @param {string} [o.secret]       MODULE_SECRET (tests), or
 * @param {Function} [o.getSecret]  returns the current MODULE_SECRET (module.env can change it)
 * @param {boolean} [o.demoOnly]   TDC_DEMO_ONLY=on: only ever the demo Open Dental (laptops, tests, CI)
 * @param {string} [o.stage]        retired TDC_STAGE, still accepted: "design" = demoOnly
 * @param {object} o.od              lib/od.js
 * @param {object} o.claude          lib/claude.js
 * @param {object} o.store           lib/store.js
 * @param {number[]|'all'} o.writePatNums  the only patients Confirm may write to (real Open Dental)
 * @param {object} [o.settings]     lib/shared-config.js, for the Settings page (never values)
 */
function createApp({ secret, getSecret = () => secret, demoOnly, stage, od, claude, store, writePatNums = [8133], settings = null, mic = null, log = (l) => console.log(l), now = () => Date.now(), today = () => officeToday() }) {
  if (demoOnly === undefined) demoOnly = stage === 'design'; // CONTRACT §1 switch-over
  demoOnly = demoOnly === true;
  // A secret that's missing or too short means nobody gets in (only /health answers).
  const currentSecret = () => { const s = String(getSecret() || ''); return /^[0-9a-fA-F]{64,}$/.test(s) ? s : ''; };

  // ------------------------------------------------------------ demo or real (CONTRACT §1)
  // At start and every 5 minutes: which Open Dental is the gateway connected to?
  // With TDC_DEMO_ONLY=on only the demo is allowed; otherwise demo or real. Any pause,
  // and any switch between demo and real, forgets what was remembered from Open Dental.
  const state = { paused: 'Checking the Open Dental gateway…', openDental: null, lastCheck: 0, checking: null, demoOnly };
  let pausedSince = null;
  let pauseLogged = false;
  async function checkStage() {
    if (state.checking) return state.checking;
    state.checking = (async () => {
      let why = '';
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
        state.openDental = null;
      } finally {
        if (!why) {
          if (pauseLogged) log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'resumed', openDental: state.openDental }));
          pausedSince = null; pauseLogged = false;
        } else {
          if (pausedSince === null) pausedSince = now();
          if (state.paused !== why) pauseLogged = false;
          if (!pauseLogged && now() - pausedSince >= PAUSE_LOG_AFTER_MS) {
            log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'paused', reason: why.slice(0, 60), minutes: Math.round((now() - pausedSince) / 60000) }));
            pauseLogged = true;
          }
          if (od.reset) od.reset();
        }
        state.paused = why;
        state.lastCheck = now();
        state.checking = null;
      }
    })();
    return state.checking;
  }
  async function ensureStage() {
    if (state.paused && now() - state.lastCheck > 30 * 1000) await checkStage();
    return !state.paused;
  }
  const policy = () => ({ openDental: state.openDental, writePatNums });

  // ------------------------------------------------------------ memory-only bits
  const flashes = new Map(); // `${user}:${draftId}` -> message (shown once)
  const results = new Map(); // id -> { result, patNum, user, at }  (read-back, 10 minutes)
  const writing = new Set(); // draft ids being written right now
  const tileCache = new Map();
  function sweep() {
    for (const [k, v] of results) if (now() - v.at > 10 * 60 * 1000) results.delete(k);
    for (const [k, v] of tileCache) if (now() - v.at > 10 * 60 * 1000) tileCache.delete(k);
  }

  // Shared office settings (CONTRACT §8, Ryan 2026-12-15): tooth numbers, the Claude model and the office
  // words are set once in Dashboard → Settings and arrive in module.env. A line that isn't there yet means
  // what was saved here before (or the default), so nothing changes until the Dashboard's page is saved.
  const shared = (k) => (settings && typeof settings.get === 'function' ? String(settings.get(k) || '') : '');
  function officeSettings() {
    const s = store.getSettings();
    const words = shared('TDC_OFFICE_WORDS');
    return {
      ...s,
      model: shared('TDC_AI_MODEL') || s.model,
      words: words ? words.split('\\n').join('\n').slice(0, 3000) : s.words,
      // Tooth numbers come from Open Dental (#436, Ryan 2026-12-16): the Dashboard writes TDC_TEETH
      // (universal | fdi); there's no choice here. Anything else: read Open Dental ourselves.
      numbering: ['universal', 'fdi'].includes(shared('TDC_TEETH')) ? shared('TDC_TEETH') : 'match',
    };
  }

  // ------------------------------------------------------------ tooth numbering
  // TDC_TEETH from the Dashboard (Open Dental's own numbering, #436); until it's sent, Open Dental's
  // setting through the gateway report "tooth_numbering"; if that can't be read, Universal.
  let odNumbering = { at: 0, value: null };
  async function numbering() {
    const pref = officeSettings().numbering || 'match';
    if (pref === 'universal' || pref === 'fdi') return { system: pref, source: 'opendental' };
    if (!odNumbering.at || now() - odNumbering.at > 10 * 60 * 1000) {
      let value = null;
      try {
        const r = await withTimeout(od.report('tooth_numbering', {}), 3000);
        const row = r.rows && r.rows[0];
        // The report answers { System, Value } (Connector 0.41); older gateways named the column after the preference.
        value = row ? teeth.fromOpenDental(row.Value ?? row.UseInternationalToothNumbers) : null;
      } catch { value = null; }
      odNumbering = { at: now(), value };
    }
    if (odNumbering.value) return { ...odNumbering.value, source: 'opendental' };
    return { system: 'universal', source: 'fallback', note: 'Open Dental\'s tooth-numbering setting can\'t be read right now, so Universal is used.' };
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
  // Flex address (CONTRACT §8 FLEX_URL, #374): from Dashboard → Settings → Connections; no value = no Flex links.
  const flexBase = () => {
    const u = shared('FLEX_URL').trim().replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9-]{1,63}\.myflex\.app(:\d{2,5})?$/i.test(u) ? u : '';
  };
  const pageOpts = (who) => ({ canSettings: hasRole(who, ['owner']), flex: flexBase() });
  const canConfirm = (who) => hasRole(who, CONFIRM_ROLES);
  const visibleDrafts = (who) => store.listDrafts().filter((d) => canConfirm(who) || d.dictatedBy.user === who.user);
  function writeNote(patNum) {
    const a = writeAllowed(policy(), patNum);
    return a.ok ? '' : a.why.replace(', so nothing was written', '').replace(' Make a draft for the test patient to try Confirm.', ' Confirm is turned off for this patient.');
  }

  // ------------------------------------------------------------ tiles (CONTRACT §5)
  function draftsTile(who, names = false) {
    const all = store.listDrafts();
    const mine = all.filter((d) => d.dictatedBy.user === who.user);
    const others = canConfirm(who) ? all.filter((d) => d.dictatedBy.user !== who.user) : [];
    const items = [];
    if (others.length) items.push({ text: `${others.length} from others to confirm`, href: '/' });
    for (const d of mine) {
      if (items.length >= 8) break;
      const what = d.kind === PLAN ? `plan, ${d.plan.items.length} line${d.plan.items.length === 1 ? '' : 's'}` : 'note';
      // names=0 (default): no names or initials on Home; the time it was dictated instead.
      const who2 = names ? nameOf(d.patNum) : pages.rowDate(d.createdAt || new Date(now()).toISOString());
      items.push({ text: `${who2} · ${what}`.slice(0, 60), href: `/draft/${d.id}` });
    }
    const n = mine.length;
    return {
      title: 'Plans waiting',
      value: String(n),
      label: n === 1 ? 'draft waiting for review' : 'drafts waiting for review',
      status: n || others.length ? 'warn' : 'ok',
      items,
      link: '/',
      updated: new Date(now()).toISOString(),
    };
  }

  let unsignedPending = null;
  async function unsignedTile() {
    const hit = tileCache.get('unsigned');
    if (hit && now() - hit.at < 120 * 1000) return hit.tile;
    if (!(await ensureStage())) return { title: 'Unsigned notes', value: 'Paused', status: 'alert', items: [{ text: 'Treatment Planner is paused (Open Dental check).' }], link: '/', updated: new Date(now()).toISOString() };
    // A slow report keeps running after the 2.5 s tile budget and fills the cache when it
    // lands, so the next look is instant instead of waiting 2.5 s again.
    if (!unsignedPending) {
      unsignedPending = Promise.all([
        // Last 30 days only, so older unsigned notes don't keep the tile yellow forever (#15).
        od.report('unsigned_notes', { days: UNSIGNED_DAYS, count_only: 'true' }),
        od.report('unsigned_notes', { days: UNSIGNED_DAYS, limit: 8 }),
      ]).then(buildUnsigned).finally(() => { unsignedPending = null; });
      unsignedPending.catch(() => {});
    }
    try {
      return await withTimeout(unsignedPending, 2500);
    } catch (e) {
      if (hit) return hit.tile;
      const tile = { title: 'Unsigned notes', value: '—', status: 'warn', items: [{ text: e.code === 'timeout' ? 'Open Dental is slow to answer; try again shortly.' : 'Couldn\'t read unsigned notes right now.' }], link: '/', updated: new Date(now()).toISOString() };
      // Remember the failure for a minute so every Dashboard look doesn't wait again.
      tileCache.set('unsigned', { at: now() - 60 * 1000, tile });
      return tile;
    }
  }

  function buildUnsigned([count, list]) {
    {
      const n = Number(count.rows[0]?.UnsignedNotes ?? list.rows.length);
      const tile = {
        title: 'Unsigned notes',
        value: `${n} unsigned (${UNSIGNED_DAYS} days)`,
        status: n ? 'warn' : 'ok',
        items: list.rows.slice(0, 8).map((r) => ({ text: `${shortName(r)} · ${pages.rowDate(`${String(r.ProcDate).slice(0, 10)}T20:00:00Z`)} · ${r.ProcCode === "~GRP~" ? "Group note" : r.ProcCode}${r.Provider ? ` · ${r.Provider}` : ''}` })),
        link: '/',
        updated: new Date(now()).toISOString(),
      };
      tileCache.set('unsigned', { at: now(), tile });
      return tile;
    }
  }

  // ------------------------------------------------------------ draft form -> draft
  async function applyEdits(draft, form, who, system = 'universal') {
    if (draft.kind === PLAN) {
      const byId = new Map(draft.plan.items.map((l) => [l.id, l]));
      // "Looks right" on a tooth: what was filled in there is now taken as checked (Ryan, 2026-12-16).
      const act = String(form.get('action') || '');
      const accept = act.startsWith('accept:') ? act.slice(7) : '';
      const lineKey = (l) => (l.toothRange ? `r:${l.toothRange}` : l.tooth ? `t:${l.tooth}` : 'mouth');
      const raw = [];
      for (let i = 0; i < 40; i++) {
        const id = form.get(`l${i}.id`);
        if (id === null) continue;
        const prev = byId.get(id);
        if (prev && prev.written) { raw.push(prev); continue; }
        // Kind, bundle and "was being written" come from the stored line, never from the form.
        raw.push({ _prev: prev, guessed: prev ? prev.guessed : undefined, declined: prev ? prev.declined : undefined, accepted: !!(prev && accept && accept === lineKey(prev)), area: form.get(`l${i}.area`) || '', id, procCode: form.get(`l${i}.procCode`) || '', tooth: form.get(`l${i}.tooth`) || '', surfaces: form.get(`l${i}.surfaces`) || '', toothRange: form.get(`l${i}.toothRange`) || '', priorityDefNum: form.get(`l${i}.priorityDefNum`) || 0, dxDefNum: form.get(`l${i}.dxDefNum`) || 0, visit: form.get(`l${i}.visit`) || 0, reason: form.get(`l${i}.reason`) || '', option: form.get(`l${i}.option`) || '', note: form.get(`l${i}.note`) || '', kind: prev ? prev.kind : undefined, bundleOf: prev ? prev.bundleOf : '', optional: prev ? prev.optional === true : false, off: prev && prev.optional ? form.get(`l${i}.on`) !== '1' : false, trying: prev ? prev.trying : false });
      }
      // Written lines are never dropped, even if the form lost them.
      for (const l of draft.plan.items) if (l.written && !raw.some((r) => r.id === l.id)) raw.push(l);
      // Typed teeth are in the office's numbering; lines already written stay as stored.
      draft.plan.items = await normalizeLines(od, raw, await od.priorities(), store.newId, { from: system, system, requireDx: officeSettings().requireDx !== false, missing: draft.plan.missingTeeth || [] });
      const target = String(form.get('target') || 'none');
      if (!draft.plan.writtenPlanNum) {
        if (target === 'new') draft.plan.target = { type: 'new', heading: String(form.get('heading') || '').trim().slice(0, 200) };
        else if (/^plan:\d+$/.test(target)) draft.plan.target = { type: 'existing', treatPlanNum: Number(target.slice(5)) };
        else draft.plan.target = { type: 'none' };
        if (form.has('summary')) draft.plan.summary = String(form.get('summary') || '').trim().slice(0, 1500);
        if (form.has('optionBHeading')) draft.plan.optionB = { ...(draft.plan.optionB || {}), heading: String(form.get('optionBHeading') || '').trim().slice(0, 200) };
      }
    } else {
      draft.note.text = String(form.get('noteText') ?? draft.note.text).slice(0, 20000);
      draft.note.type = form.get('noteType') === 'addendum' ? 'addendum' : 'group';
      draft.note.procNums = form.getAll('proc').map(Number).filter((n) => Number.isInteger(n) && n > 0);
      draft.note.procNum = Number(form.get('addendumProc')) || null;
    }
    draft.version += 1;
    draft.updatedAt = new Date(now()).toISOString();
    draft.editedBy = { user: who.user, name: who.name };
    return draft;
  }

  function planProblem(draft) {
    if (draft.kind !== PLAN) return '';
    const t = draft.plan.target;
    if (t.type === 'new' && !t.heading && !draft.plan.writtenPlanNum) return 'Give the new plan a name, or choose the Active plan.';
    return '';
  }

  /** Notes moved to Smart Notes (2026-12-13): a note draft saved before then can only be discarded. */
  function noteProblem(draft) {
    return draft.kind === NOTE && !draft.note?.written ? 'Notes are written in Smart Notes now. Discard this draft and dictate the note there.' : '';
  }

  /** Plans this person may still undo: written in the last UNDO_MINUTES, not undone yet. */
  function undoable(who) {
    const since = new Date(now() - UNDO_MINUTES * 60000).toISOString();
    const recent = store.listHistory({ limit: 200 }).filter((e) => e.time >= since);
    const undone = new Set(recent.filter((e) => e.result === 'undone').map((e) => e.draftId));
    return recent.filter((e) => e.result === 'written' && e.kind === PLAN && !undone.has(e.draftId)
      && (e.confirmedBy?.user === who.user || who.roles.includes('owner')));
  }

  function historyEntry(draft, result, extra) {
    return {
      time: new Date(now()).toISOString(), draftId: draft.id, kind: draft.kind, patNum: draft.patNum, result,
      dictatedBy: draft.dictatedBy,
      draftSeconds: draft.draftSeconds,
      textSource: draft.textSource,
      micEdited: draft.micEdited,
      micSeconds: draft.micSeconds,
      claudeCalls: draft.claudeCalls,
      lines: draft.kind === PLAN ? draft.plan.items.filter((l) => l.written && l.option !== 'B').map((l) => ({ procNum: l.written.procNum, procCode: l.procCode, tooth: l.tooth, surfaces: l.surfaces, ...(l.kind === FINDING ? { finding: true } : {}) })) : undefined,
      // For Undo (numbers only): the named plan this Confirm made, and Option B's Saved plan.
      // The exam note added to a plan note, for Undo: plan number, a fingerprint and length only (no text).
      examNote: draft.kind === PLAN && draft.plan.examNote ? draft.plan.examNote : undefined,
      createdPlanNum: draft.kind === PLAN && draft.plan.target && draft.plan.target.type === 'new' && draft.plan.writtenPlanNum ? draft.plan.writtenPlanNum : undefined,
      optionB: draft.kind === PLAN && draft.plan.optionB && draft.plan.optionB.savedPlanNum ? { savedPlanNum: draft.plan.optionB.savedPlanNum, codes: (draft.plan.optionB.savedItems || []).map((i) => i.procCode + (i.tooth ? ` #${i.tooth}` : '')).slice(0, 20) } : undefined,
      // Speed (design doc): seconds from opening the patient to Confirm, and % of the draft changed. Numbers only.
      startToConfirmSeconds: result === 'written' ? startToConfirmSeconds(draft, now()) : undefined,
      changedPct: result !== 'written' ? undefined
        : draft.kind === PLAN && typeof draft.plan?.draftedWords === 'string' ? Math.round(changedShare(draft.plan.draftedWords, planWords(draft.plan.items)) * 100) : undefined,
      ...extra,
    };
  }

  // ------------------------------------------------------------ pages
  async function renderDraft(res, who, draft, status = 200) {
    const flashKey = `${who.user}:${draft.id}`;
    const error = flashes.get(flashKey) || '';
    flashes.delete(flashKey);
    const patient = await od.getPatient(draft.patNum).catch(() => null);
    let priorities = []; let plans = []; let todayProcs = []; let recentProcs = []; let diagnoses = []; let existing = []; let fees = null;
    if (draft.kind === PLAN) {
      priorities = await od.priorities();
      diagnoses = await od.diagnoses().catch(() => []);
      plans = (await od.read('od_get_treatment_plans', { pat_num: draft.patNum, include_items: false })).results || [];
      // What's already on each tooth (completed and existing work), for the tooth-by-tooth view (Ryan, 2026-12-14).
      try {
        const r = await od.read('od_get_procedures', { pat_num: draft.patNum, max_rows: 1000 });
        existing = (r.results || []).filter((p) => ['C', 'EC', 'EO'].includes(String(p.ProcStatus)) && String(p.procCode || p.ProcCode) !== '~GRP~');
      } catch { existing = null; }
      // Fees per line, visit and plan (Ryan, 2026-12-23); none shown if they can't be read.
      fees = await od.planFees(draft.patNum, draft.plan.items.filter((l) => l.kind !== 'finding').map((l) => l.procCode), who.prov).catch(() => null);
    }
    send(res, status, pages.draftPage(who, pageOpts(who), { draft, patient, priorities, diagnoses, plans, todayProcs, recentProcs, existing, fees, canConfirm: canConfirm(who), error, writeNote: writeNote(draft.patNum) }));
  }

  async function homeData(who, url) {
    const drafts = visibleDrafts(who);
    await warmNames(drafts.map((d) => d.patNum)).catch(() => {});
    const kind = PLAN;
    return { drafts, nameOf, canConfirm: canConfirm(who), kind, micReady: !!mic && mic.status().status === 'ready' };
  }

  /**
   * A day's appointments, soonest first (one tap picks the patient). Today by default;
   * ‹ Previous day / Next day › go 30 days back and 14 ahead (Ryan, 2026-12-16: plan
   * tomorrow's patients, catch up on yesterday's).
   */
  const shiftDay = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  async function todaysPatients(want) {
    const t = today();
    const min = shiftDay(t, -30); const max = shiftDay(t, 14);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(want || '')) && want >= min && want <= max ? want : t;
    const nav = { day, today: t, min, max, prev: day > min ? shiftDay(day, -1) : '', next: day < max ? shiftDay(day, 1) : '' };
    try {
      const r = await od.read('od_get_appointments', { date_start: day, date_end: day });
      const rows = (r.results || [])
        .filter((a) => String(a.AptDateTime || '').slice(0, 10) === day && !/broken|unsched|planned/i.test(String(a.AptStatus || '')))
        .sort((a, b) => String(a.AptDateTime).localeCompare(String(b.AptDateTime)))
        .slice(0, 80)
        .map((a) => ({ patNum: Number(a.PatNum), time: String(a.AptDateTime).slice(11, 16), procedures: a.ProcDescript || '' }));
      await warmNames(rows.map((x) => x.patNum)).catch(() => {});
      return { ...nav, rows };
    } catch (e) {
      return { ...nav, error: `The schedule couldn't be read (${String(e.message || 'error').slice(0, 120)}). Find the patient below.` };
    }
  }

  /** Office mic trial: mic vs typed/Wispr dictations in the last 30 days (no text). */
  function sourceStats() {
    const since = new Date(now() - 30 * 86400000).toISOString();
    const out = { mic: { count: 0, written: 0, edited: 0, micSeconds: 0 }, typed: { count: 0, written: 0 } };
    for (const e of store.listHistory({ limit: 100000 })) {
      if (e.time < since || !e.textSource) continue;
      const r = out[e.textSource === 'mic' ? 'mic' : 'typed'];
      r.count++;
      if (e.result !== 'discarded') r.written++;
      if (e.textSource === 'mic') { if (e.micEdited) r.edited++; r.micSeconds += e.micSeconds || 0; }
    }
    return out;
  }

  async function handle(req, res, who) {
    const url = new URL(req.url, 'http://module');
    const p = url.pathname;
    const M = req.method;

    if (p === '/manifest.json' && M === 'GET') return json(res, 200, MANIFEST);
    if (STATIC[p] && M === 'GET') {
      const [file, type] = STATIC[p];
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=300' });
      return res.end(fs.readFileSync(path.join(__dirname, '..', 'public', file)));
    }

    // Tiles are asked for as the logged-in staff member; check roles like a page.
    if (p === '/tiles/drafts' && M === 'GET') {
      if (!hasRole(who, VIEW_ROLES)) return json(res, 403, { error: 'Not allowed' });
      return json(res, 200, draftsTile(who, officeFromHeaders(req).names));
    }

    // Settings: owner and admin. No patient data on this page.
    if (p === '/settings') {
      if (!hasRole(who, SETTINGS_ROLES)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Only the owner or an admin can change Treatment Planner settings.' }));
      let saved = false;
      const form = M === 'POST' ? new URLSearchParams(await readBody(req, 16 * 1024)) : null;
      // Test Claude, the office mic, the model, words, tooth numbers and the mic itself are in
      // Dashboard → Settings now (CONTRACT §8); this page keeps only Treatment Planner's own settings.
      if (form) {
        const bundlesText = String(form.get('bundles') || '').slice(0, BUNDLES_MAX);
        const parsed = parseBundles(bundlesText);
        let missing = [];
        if (!parsed.problems.length && parsed.bundles.length && !state.paused) {
          if (od.reset) od.reset(); // read the office's codes fresh: codes added in Open Dental since start-up count
          try { missing = await unknownCodes(od, parsed.bundles); } catch { missing = []; }
        }
        if (parsed.problems.length || missing.length) {
          const text = parsed.problems.length ? parsed.problems.join(' ') : `Open Dental doesn't have ${missing.length === 1 ? 'the code' : 'these codes'}: ${missing.join(', ')}.`;
          return send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Code bundles not saved', text: `${text} Nothing was saved; go back and fix the bundle.` }));
        }
        store.saveSettings({ bundles: bundlesText, findings: String(form.get('findings') || '').slice(0, 2000), requireDx: form.get('requireDx') === '1', useButtons: form.get('useButtons') === '1' });
        odNumbering = { at: 0, value: null };
        saved = true;
      }
      if (M !== 'GET' && M !== 'POST') return send(res, 405, 'Method not allowed', 'text/plain');
      const nb = state.paused ? { system: 'universal', source: 'fallback', note: 'Checked once Open Dental can be reached.' } : await numbering();
      let buttons = null;
      if (!state.paused) {
        const list = await withTimeout(od.procedureButtons(), 5000).catch(() => []);
        buttons = { count: list.length, bundles: bundlesFromButtons(list) };
      }
      return send(res, 200, pages.settingsPage(who, pageOpts(who), { buttons, settings: officeSettings(), saved, speed: speedStats(store.listHistory({ limit: 100000 }), now()), sourceStats: sourceStats() }));
    }

    if (!hasRole(who, VIEW_ROLES)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Treatment Planner is for doctors, hygienists, assistants and the owner.' }));

    // The office mic (lib/whisper.js): WAV in, text out. No patient data, so it works while
    // Open Dental is paused. The audio and the text are never stored or logged.
    if (p === '/mic' && M === 'GET') return json(res, 200, mic ? { status: mic.status().status, progress: mic.status().progress } : { status: 'off' });
    if (p === '/transcribe' && M === 'POST') {
      if (!mic) return json(res, 503, { error: 'The office mic is off.' });
      try {
        const wav = await readBytes(req, MAX_AUDIO_BYTES);
        const s = officeSettings();
        const prompt = WORDS.micPrompt(s.words);
        const live = url.searchParams.get('live') === '1';
        const out = await mic.transcribe(wav, { prompt, live });
        if (!live) log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'transcribe', user: who.user, kb: Math.round(wav.length / 1024), seconds: out.seconds }));
        return json(res, 200, out);
      } catch (e) {
        return json(res, e.status || 500, { error: e.status === 413 ? 'That recording is too long (about 8 minutes at most).' : String(e.message || 'Speech to text failed.').slice(0, 200) });
      }
    }

    // History: the module's own records (PatNum, codes, who). Names come from Open Dental, in memory.
    if (p === '/history' && M === 'GET') {
      const all = hasRole(who, ['owner']) && url.searchParams.get('all') === '1';
      const entries = store.listHistory({ user: all ? null : who.user, limit: 200 });
      if (await ensureStage()) {
        await warmNames(entries.map((e) => e.patNum)).catch(() => {});
        pages.setNumbering((await numbering()).system);
      }
      const undoIds = new Set(undoable(who).map((e) => e.draftId));
      return send(res, 200, pages.historyPage(who, pageOpts(who), { entries, nameOf, all, undoIds }));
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
    const nb = await numbering();
    pages.setNumbering(nb.system);

    if (p === '/' && M === 'GET') {
      const data = await homeData(who, url);
      const pat = url.searchParams.get('pat');
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      let patient = null; let results = null; let todayData = null;
      if (pat && /^\d{1,9}$/.test(pat)) patient = await od.getPatient(Number(pat)).catch(() => null);
      else if (q) results = await od.searchPatients(q);
      else todayData = await todaysPatients(url.searchParams.get('day'));
      const notice = url.searchParams.get('discarded') ? 'Draft discarded. Lines already written (if any) stay in Open Dental.' : '';
      return send(res, 200, pages.homePage(who, pageOpts(who), { ...data, patient, search: q, results, dictation: '', error: pat && !patient ? `No patient #${pat}.` : '', notice, today: todayData }));
    }

    if (p === '/draft' && M === 'POST') {
      const form = new URLSearchParams(await readBody(req, 64 * 1024));
      const patNum = Number(form.get('pat'));
      const kind = PLAN; // notes are written in Smart Notes (2026-12-13)
      const dictation = String(form.get('dictation') || '');
      const patient = Number.isInteger(patNum) && patNum > 0 ? await od.getPatient(patNum).catch(() => null) : null;
      try {
        if (!patient) throw new Error('Pick the patient first.');
        const draft = await makeDraft({ claude, od, store, kind, patNum, dictation, who, today: today(), settings: officeSettings(), numbering: nb.system });
        // Office mic trial (#28): where the text came from, and whether the mic's text was changed
        // before Draft. No audio, no text.
        draft.textSource = form.get('source') === 'mic' ? 'mic' : 'typed';
        // Speed (design doc): when the patient's page was opened, to time it to Confirm. A time, no text.
        const opened = Number(form.get('openedAt'));
        if (Number.isFinite(opened) && opened <= now() && now() - opened < 4 * 3600000) draft.openedAt = opened;
        if (draft.kind === PLAN && draft.plan) draft.plan.draftedWords = planWords(draft.plan.items);
        if (draft.textSource === 'mic') {
          draft.micEdited = form.get('micEdited') === '1';
          const ms = Number(form.get('micSeconds'));
          if (Number.isFinite(ms) && ms >= 0 && ms < 3600) draft.micSeconds = Math.round(ms * 10) / 10;
        }
        store.saveDraft(draft);
        return redirect(res, `${who.base}/draft/${draft.id}`);
      } catch (e) {
        // Show the page again with the dictation still in the box, so nothing is lost.
        const data = await homeData(who, url);
        return send(res, 422, pages.homePage(who, pageOpts(who), { ...data, kind, patient, search: '', results: null, dictation, error: e.message, notice: '' }));
      }
    }

    let m;
    if ((m = p.match(/^\/draft\/([A-Za-z0-9_-]{6,30})$/))) {
      const draft = store.getDraft(m[1]);
      const visible = draft && (canConfirm(who) || draft.dictatedBy.user === who.user);
      if (!visible) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Draft not found', text: 'It may have been confirmed or discarded already. Check History.' }));
      if (M === 'GET') return renderDraft(res, who, draft);
      if (M !== 'POST') return send(res, 405, 'Method not allowed', 'text/plain');

      const form = new URLSearchParams(await readBody(req, 128 * 1024));
      const action = String(form.get('action') || 'save');
      const flashKey = `${who.user}:${draft.id}`;
      if (writing.has(draft.id)) { flashes.set(flashKey, 'This draft is being written right now. Wait a moment.'); return redirect(res, `${who.base}/draft/${draft.id}`); }
      if (Number(form.get('version')) !== draft.version) {
        flashes.set(flashKey, 'Someone else changed this draft while you had it open. This is the newest version; check it and try again.');
        return redirect(res, `${who.base}/draft/${draft.id}`);
      }

      if (action === 'discard') {
        store.deleteDraft(draft.id);
        store.addHistory(historyEntry(draft, 'discarded', { discardedBy: { user: who.user, name: who.name } }));
        return redirect(res, `${who.base}/?discarded=1`);
      }

      await applyEdits(draft, form, who, nb.system);
      if ((action === 'add' || action === 'add-finding') && draft.kind === PLAN) {
        if (draft.plan.items.length < 40) draft.plan.items.push(...(await normalizeLines(od, [action === 'add-finding' ? { kind: FINDING } : {}], await od.priorities(), store.newId, { requireDx: officeSettings().requireDx !== false })));
      } else if (action === 'order' && draft.kind === PLAN) {
        // Dragged on the Order of treatment list: visit dividers and groups of line ids.
        const tokens = String(form.get('order') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 120);
        applyOrder(draft.plan, tokens, await od.priorities());
      } else if (action === 'suggest-order' && draft.kind === PLAN) {
        applySuggestion(draft.plan, await od.priorities(), { diagnoses: await od.diagnoses(), chief: draft.plan.chiefTeeth || [] });
      } else if (action.startsWith('remove:') && draft.kind === PLAN) {
        const id = action.slice(7);
        draft.plan.items = draft.plan.items.filter((l) => l.id !== id || l.written);
      }
      store.saveDraft(draft);
      if (action !== 'confirm') return redirect(res, `${who.base}/draft/${draft.id}${action.startsWith('add') ? '#draft-form' : /order/.test(action) ? '#order' : ''}`);

      // ---- Confirm: the only path that writes to Open Dental.
      if (!canConfirm(who)) { flashes.set(flashKey, 'Only a doctor, hygienist or owner can Confirm.'); return redirect(res, `${who.base}/draft/${draft.id}`); }
      const pp = planProblem(draft) || noteProblem(draft);
      if (pp) { flashes.set(flashKey, pp); return redirect(res, `${who.base}/draft/${draft.id}`); }
      writing.add(draft.id);
      try {
        const save = async (d) => { store.saveDraft(d); };
        const result = await confirmDraft({ od, draft, who, policy: policy(), save, today: today(), numbering: nb.system, requireDx: officeSettings().requireDx !== false });
        store.deleteDraft(draft.id);
        store.addHistory(historyEntry(draft, 'written', { confirmedBy: { user: who.user, name: who.name }, readBackOk: result.allOk }));
        const rid = crypto.randomBytes(9).toString('base64url');
        results.set(rid, { result, patNum: draft.patNum, user: who.user, at: now(), draftId: draft.id, pushNotes: form.get('pushNotes') === '1' });
        sweep();
        return redirect(res, `${who.base}/done/${rid}`);
      } catch (e) {
        store.saveDraft(draft); // keeps any lines already written, so they aren't written twice
        flashes.set(flashKey, e instanceof ConfirmError ? e.message : `Open Dental said: ${e.message}`);
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'confirm-failed', user: who.user, code: e.code || e.name }));
        return redirect(res, `${who.base}/draft/${draft.id}`);
      } finally {
        writing.delete(draft.id);
      }
    }

    // ---- Undo (design doc): within UNDO_MINUTES, the person who confirmed (or the owner) can take a plan back out.
    if (p === '/undo' && M === 'POST') {
      const form = new URLSearchParams(await readBody(req, 4 * 1024));
      const draftId = String(form.get('draftId') || '');
      const entry = undoable(who).find((e) => e.draftId === draftId);
      if (!entry) return send(res, 409, pages.messagePage(who, pageOpts(who), { title: 'Can\'t undo this', status: 'warn', text: `Undo works for ${UNDO_MINUTES} minutes after Confirm, for the person who confirmed (or the owner). Change it in Open Dental instead.` }));
      if (writing.has(`undo:${draftId}`)) return redirect(res, `${who.base}/history`);
      writing.add(`undo:${draftId}`);
      try {
        const u = await undoPlan({ od, entry });
        store.addHistory({ time: new Date(now()).toISOString(), draftId, kind: PLAN, patNum: entry.patNum, result: 'undone', undoneBy: { user: who.user, name: who.name }, lines: u.removed.map((l) => ({ procNum: l.procNum, procCode: l.procCode, tooth: l.tooth, surfaces: l.surfaces })), undoLeft: u.left.length + u.findings.length + (u.note && !u.note.ok ? 1 : 0), readBackOk: u.allOk });
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'undo', user: who.user, removed: u.removed.length, left: u.left.length + u.findings.length }));
        const patient = await od.getPatient(entry.patNum).catch(() => null);
        return send(res, 200, pages.undonePage(who, pageOpts(who), { undo: u, patient, patNum: entry.patNum }));
      } finally {
        writing.delete(`undo:${draftId}`);
      }
    }

    if ((m = p.match(/^\/done\/([A-Za-z0-9_-]{6,30})$/)) && M === 'GET') {
      const r = results.get(m[1]);
      if (!r || r.user !== who.user) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Already closed', status: 'ok', text: 'This result is no longer shown here. Check History, or the chart in Open Dental.' }));
      const patient = await od.getPatient(r.patNum).catch(() => null);
      const undo = r.result.kind === PLAN && undoable(who).some((e) => e.draftId === r.draftId) ? { draftId: r.draftId, until: r.at + UNDO_MINUTES * 60000 } : null;
      return send(res, 200, pages.donePage(who, pageOpts(who), { result: r.result, patient, patNum: r.patNum, undo, pushNotes: !!r.pushNotes }));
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
    const who = key ? verifyTdcRequest(key, req, Date.now(), { withProv: true }) : null;
    if (!who) { req.resume(); return send(res, 401, 'Unauthorized', 'text/plain'); }
    user = who.user;
    // CONTRACT §3: the office time zone from Dashboard → Settings → Office.
    const office = officeFromHeaders(req);
    if (office.tz && office.tz !== pages.getTimeZone() && pages.setTimeZone(office.tz)) process.env.TZ = office.tz;
    handle(req, res, who).catch((err) => {
      log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'error', user, path: req.url.split('?')[0], code: err.code || err.name, status: err.status || 500 }));
      if (res.headersSent) return res.destroy();
      if (err.status === 413) return send(res, 413, 'Too large', 'text/plain');
      const text = err.code === 'unreachable'
        ? (/timed out/.test(err.message) ? 'Open Dental isn\'t answering (waited 12 seconds). Try again in a minute. If it keeps happening, restart the suite in TrueNAS.' : 'Open Dental (the gateway) can\'t be reached right now. Try again in a minute.')
        : `Something went wrong: ${err.message}`;
      return send(res, 502, pages.messagePage(who, pageOpts(who), { title: 'Couldn\'t load this page', text }));
    });
    return undefined;
  });

  let timer = null;
  let quick = null;
  return {
    server,
    state,
    checkStage,
    /** The Dashboard switched Open Dental (CONTRACT §8 recheck): forget everything, check again. */
    async recheck() {
      if (od.reset) od.reset();
      tileCache.clear();
      odNumbering = { at: 0, value: null };
      state.openDental = null;
      await checkStage();
    },
    start() {
      timer = setInterval(() => { checkStage(); sweep(); store.prune(); }, STAGE_EVERY_MS);
      timer.unref();
      // While paused (e.g. the suite just started and the gateway isn't up yet), look again every 15 s.
      quick = setInterval(() => { if (state.paused) checkStage(); }, PAUSED_EVERY_MS);
      quick.unref();
      return checkStage();
    },
    stop() { clearInterval(timer); clearInterval(quick); },
  };
}

module.exports = { createApp, MANIFEST, VIEW_ROLES, officeToday };
