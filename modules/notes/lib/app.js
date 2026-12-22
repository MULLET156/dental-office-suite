'use strict';
// All routes for the Smart Notes module (CONTRACT.md v1).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifyTdcRequest, hasRole, officeFromHeaders } = require('./tdc-verify');
const pages = require('./pages');
const { makeDraft, reviseNote, todaysVisit, historyHints, ageOn, NOTE } = require('./drafting');
const { safetyChecks } = require('./safety');
// Who is which provider: the Dashboard's signed X-TDC-Prov once it sends one (Settings → Users, #210);
// until then Smart Notes' own Settings → Who is which provider.
function myProvsFrom(who, links) {
  if (who && who.prov) return [who.prov];
  if (who && who.provSigned) return []; // the Dashboard says this login isn't a provider
  return provsFor(links, who && who.user);
}
const { observe, suggestions } = require('./learning');
const { installSet, describe: describeInstall } = require('./autonotes-set');
const { COMPOSITE, lettersFor, cleanSurfaces, compositeCode } = require('./surfaces');
const { proofread, hashOf } = require('./proofread');
const blocksData = require('./blocks');
/** The office usual for each pick label (lib/tdc-autonotes.json). */
function usualDefaults() {
  const out = {};
  for (const [name, p] of blocksData.load().prompts) if (p.usual) out[name.replace(/^TDC /, '')] = p.usual;
  return out;
}
const { checkNote, checksFromForm, cleanConfig } = require('./checks');
const { confirmDraft, writeAllowed, todaysCompleted, ConfirmError, CONFIRM_ROLES, WRITE_ROLES } = require('./writer');
const WORDS = require('./words');
const { MAX_AUDIO_BYTES } = require('./whisper');
const { shortName } = require('./od');
const { linksFromForm, provsFor, providerList } = require('./providers');
const UNSIGNED_DAYS = 30;
// Earlier days (Ryan, 2026-12-12): the home list can go back this many days, to write a note for
// a visit after the day. A note for an earlier day goes on that day's completed procedures.
const MAX_BACK_DAYS = 30;
// Confirm for an earlier day: tested on PatNum 8133 in the real Open Dental on 2026-12-13
// (group note dated that day, read back), so it works for every patient (0.5.1).
// Sign (dental-office-suite#5, gateway 0.42.0): first real signature checked on PatNum 8133
// (2026-12-13: signed and read back), so Sign works for every patient (0.6.0).
// Group notes: the gateway signs them since 0.43.2 (PUT /procedurelogs/{n}/GroupNote with
// isSigned, Open Dental 25.2.38+). Ryan, 2026-12-13: "find a way to sign group notes". On for the
// test patient first; after a real group note on 8133 is signed and read back, set 'all' (#5).
const GROUP_SIGN_PATNUMS = 'all'; // live check on 8133 passed 2026-12-14 11:08 (gateway 0.44.3+ refuses when Open Dental would merge notes)
// "No buildup needed" also takes the planned buildup off today's appointment (Ryan, 2026-12-14):
// the test patient first, then 'all' once it checks out live (opendental-claude#142).
// Changing or removing work completed today (gateway 0.46.0): the test patient first (Connector, #142).
const COMPLETED_CHANGE_PATNUMS = 'all'; // live check on 8133 passed 2026-12-14 12:54 (gateway 0.46.0)
const REMOVE_BUILDUP_PATNUMS = 'all'; // live check on 8133 passed 2026-12-14 11:07 (gateway 0.45.0 plan_change)
const sha256 = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const cleanNote = (t) => String(t ?? '').replace(/\r\n/g, '\n').replace(/\s+$/g, '');
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const { cleanNoteStart, noteBlanks, NOTE_STARTS } = require('./templates');
const { readExamNote, startFromExam } = require('./examnote');
const { groupNotesOn } = require('./existing');
const { textHash } = require('./drafting');
const { changedShare, startToConfirmSeconds, speedStats } = require('./speed');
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
  id: 'notes',
  name: 'Smart Notes',
  version: VERSION,
  description: 'Every visit\'s clinical note: drafted from today\'s work, details added by voice or typing, checked, then Confirm writes the group note',
  icon: 'note', // shared icon set (CONTRACT §4; approved #65)
  opendental: 'write', // CONTRACT §4
  uses: ['ai', 'flex'], // CONTRACT §4/§8 (#273, #335): the AI keys ticked OK for patient information, and FLEX_URL
  // CONTRACT §4 patients (Ryan, 2026-12-22): the shared patient menu and Go to's patient search.
  patients: { open: '/?pat={patnum}', label: 'Start note', search: '/patient-search' },
  roles: VIEW_ROLES,
  nav: [
    { label: 'Today', path: '/' },
    { label: 'Unsigned notes', path: '/unsigned' },
    { label: 'History', path: '/history' },
  ],
  // One Settings door (CONTRACT §4): shown in Dashboard → Settings → Apps.
  settings: { path: '/settings', description: 'Where notes start, checks before Confirm, who is which provider' },
  // Calm home (CONTRACT §5).
  tiles: [
    { id: 'drafts', title: 'Notes to finish', path: '/tiles/drafts', roles: VIEW_ROLES, refreshSeconds: 60 },
    { id: 'unsigned', title: 'Unsigned notes', path: '/tiles/unsigned', roles: CONFIRM_ROLES, refreshSeconds: 300 },
  ],
};

const STATIC = {
  '/static/notes.js': ['notes.js', 'text/javascript; charset=utf-8'],
  '/static/notes.css': ['notes.css', 'text/css; charset=utf-8'],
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
  // The office mic (CONTRACT §1, §8): the Dashboard picks the model (TDC_MIC) and the speech service
  // keeps it; Smart Notes only follows the service's /health (every 30 s, and when a page finds it
  // not ready) and shows the button when it's ready and the mic isn't switched off.
  let micCheckedAt = 0;
  const micCheck = () => {
    if (!mic || typeof mic.refresh !== 'function' || Date.now() - micCheckedAt < 5000) return;
    micCheckedAt = Date.now();
    Promise.resolve(mic.refresh()).catch(() => {});
  };
  const micReady = () => {
    if (!mic) return false;
    if (shared('TDC_MIC').trim().toLowerCase() === 'off') return false;
    if (mic.status().status !== 'ready') { micCheck(); return false; }
    return true;
  };
  function officeSettings() {
    const s = store.getSettings();
    const words = shared('TDC_OFFICE_WORDS');
    return {
      ...s,
      model: shared('TDC_AI_MODEL') || s.model,
      words: words ? words.split('\\n').join('\n').slice(0, 3000) : s.words,
      numbering: ['match', 'universal', 'fdi'].includes(shared('TDC_TEETH')) ? shared('TDC_TEETH') : s.numbering,
    };
  }

  // ------------------------------------------------------------ tooth numbering
  // Tooth numbers follow Open Dental (Ryan, #436; no switch anywhere): the Dashboard's TDC_TEETH
  // (universal|fdi, read from Open Dental) when set, else the gateway report "tooth_numbering";
  // Universal when neither answers.
  let odNumbering = { at: 0, value: null };
  async function numbering() {
    const pref = officeSettings().numbering || 'match';
    if (pref === 'universal' || pref === 'fdi') return { system: pref, source: 'setting' };
    if (!odNumbering.at || now() - odNumbering.at > 10 * 60 * 1000) {
      let value = null;
      try {
        const r = await withTimeout(od.report('tooth_numbering', {}), 3000);
        const row = r.rows && r.rows[0];
        value = row ? teeth.fromOpenDental(row.UseInternationalToothNumbers) : null;
      } catch { value = null; }
      odNumbering = { at: now(), value };
    }
    if (odNumbering.value) return { ...odNumbering.value, source: 'opendental' };
    return { system: 'universal', source: 'fallback', note: 'Open Dental\'s tooth-numbering setting can\'t be read right now, so Universal is used until it can.' };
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
  // Flex address (CONTRACT §8 FLEX_URL, #375): set in Dashboard → Settings → Connections → Flex; checked against
  // https://<practice>.myflex.app[:port]. Nothing set (or anything else) = no Flex button anywhere.
  const flexBase = () => {
    const u = shared('FLEX_URL').trim().replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9-]+\.myflex\.app(:\d{1,5})?$/i.test(u) ? u : '';
  };
  const pageOpts = (who) => ({ canSettings: hasRole(who, ['owner']), flexUrl: flexBase() });
  const canConfirm = (who) => hasRole(who, CONFIRM_ROLES);
  // Confirm (write the unsigned note): assistants too (Ryan, 2026-12-17). Everything else that
  // canConfirm guards (others' drafts, chart changes, editing and signing written notes) stays theirs.
  const canWrite = (who) => hasRole(who, WRITE_ROLES);
  const visibleDrafts = (who) => store.listDrafts().filter((d) => canConfirm(who) || d.dictatedBy.user === who.user);
  function writeNote(patNum) {
    const a = writeAllowed(policy(), patNum);
    return a.ok ? '' : a.why.replace(', so nothing was written', '').replace(' Make a draft for the test patient to try Confirm.', ' Confirm is turned off for this patient.');
  }

  // ------------------------------------------------------------ earlier days
  /** A day asked for (YYYY-MM-DD), kept between MAX_BACK_DAYS ago and today; else today. */
  function pickDay(raw) {
    const t = today();
    const d = String(raw || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(`${d}T12:00:00Z`))) return t;
    if (d > t) return t;
    const min = addDays(t, -MAX_BACK_DAYS);
    return d < min ? min : d;
  }
  /** The visit day a draft is for (drafts made before 0.4.0 are for the day they were made: today). */
  const visitDay = (draft) => draft.visitDate || today();
  /** One note to review: the procedure, its latest note, and whether this person may Sign it. */
  async function unsignedNote(patNum, procNum, who) {
    const [procs, notes, patient] = await Promise.all([
      od.read('od_get_procedures', { pat_num: patNum, max_rows: 500 }),
      od.read('od_get_procedure_notes', { pat_num: patNum, proc_num: procNum }),
      od.getPatient(patNum).catch(() => null),
    ]);
    const proc = (procs.results || []).find((x) => Number(x.ProcNum) === procNum);
    if (!proc) return null;
    const latest = (notes.results || []).filter((n) => Number(n.ProcNum) === procNum).sort((a, b) => Number(b.ProcNoteNum) - Number(a.ProcNoteNum))[0];
    const text = cleanNote(latest && latest.Note);
    const signed = !!latest && (String(latest.isSigned) === 'true' || (typeof latest.Signature === 'string' && latest.Signature.trim() !== ''));
    const provNum = Number(proc.ProvNum);
    const status = String(proc.ProcStatus || '');
    const mine = myProvs(who).includes(provNum);
    let signBlocked = '';
    if (!text) signBlocked = 'This procedure has no note to sign.';
    else if (signed) signBlocked = 'This note is already signed.';
    else if (!['C', 'EC'].includes(status)) signBlocked = 'Only notes on completed work are signed here.';
    // Group notes are signed through the gateway's group-note route (0.43.2+), on the test patient
    // until the first live check passes (#5).
    else if (proc.procCode === '~GRP~' && GROUP_SIGN_PATNUMS !== 'all' && !GROUP_SIGN_PATNUMS.includes(patNum)) signBlocked = 'Group notes are signed here on the test patient only, until the first real one checks out. Sign this one in Open Dental for now.';
    else if (!mine) signBlocked = `Only the note's own provider (${proc.provAbbr || `provider ${provNum}`}) can sign it, after reading it.`;
    return {
      patNum, procNum, provNum, provAbbr: proc.provAbbr || '', code: proc.procCode || '', date: String(proc.ProcDate || '').slice(0, 10),
      tooth: proc.ToothNum || '', surf: proc.Surf || '', status, patient, text, hash: sha256(text), signed, mine, signBlocked,
    };
  }

  /** Notes already written in Smart Notes for that day (from History: patient numbers only). */
  function writtenOn(day) {
    const fmt = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: pages.getTimeZone() });
    return new Set(store.listHistory().filter((e) => e.result === 'written' && (e.visitDate || fmt(e.time)) === day).map((e) => Number(e.patNum)));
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
      // names=0 (default): no names or initials on Home; when the note was started instead.
      const label = names ? nameOf(d.patNum) : pages.rowDate(d.createdAt || new Date(now()).toISOString());
      items.push({ text: `${label} · note`.slice(0, 60), href: `/draft/${d.id}` });
    }
    const n = mine.length;
    return {
      title: 'Notes to finish',
      value: String(n),
      label: n === 1 ? 'note to finish' : 'notes to finish',
      status: n || others.length ? 'warn' : 'ok',
      items,
      link: '/',
      updated: new Date(now()).toISOString(),
    };
  }

  // ------------------------------------------------------------ who is which provider
  // Open Dental's providers (staff, not patients), memory only for 10 minutes.
  let provCache = { at: 0, list: null };
  async function providers() {
    if (!provCache.list || now() - provCache.at > 10 * 60 * 1000) {
      const r = await od.read('od_list_providers', {});
      provCache = { at: now(), list: providerList(r.results) };
    }
    return provCache.list;
  }
  /** Whose unsigned notes this person sees: their own provider(s); the owner, if not a provider, everyone (null). */
  function unsignedScope(who) {
    const mine = myProvs(who);
    if (mine.length) return { provs: mine, all: false };
    if (hasRole(who, ['owner'])) return { provs: null, all: true };
    return { provs: [], all: false }; // not linked yet
  }

  /** unsigned_notes for the given providers (null = everyone), oldest first. */
  async function unsignedRows(provs, { days, limit, countOnly = false }) {
    const ask = (provider) => od.report('unsigned_notes', { days, ...(provider ? { provider } : {}), ...(countOnly ? { count_only: 'true' } : { limit }) });
    const answers = await Promise.all(provs === null ? [ask(null)] : provs.map(ask));
    if (countOnly) return answers.reduce((n, a) => n + Number(a.rows[0]?.UnsignedNotes || 0), 0);
    return {
      rows: answers.flatMap((a) => a.rows).sort((a, b) => String(a.ProcDate).localeCompare(String(b.ProcDate)) || Number(a.ProcNum) - Number(b.ProcNum)),
      truncated: answers.some((a) => a.truncated),
    };
  }

  const unsignedPending = new Map(); // scope key -> promise
  async function unsignedTile(who) {
    const scope = unsignedScope(who);
    const base = { title: 'Unsigned notes', link: '/unsigned', updated: new Date(now()).toISOString() };
    if (!scope.all && !scope.provs.length) {
      return { ...base, value: '', status: 'ok', items: [{ text: 'Not linked to an Open Dental provider yet', href: '/unsigned' }] };
    }
    const key = `unsigned:${scope.all ? 'all' : scope.provs.join(',')}`;
    const hit = tileCache.get(key);
    if (hit && now() - hit.at < 120 * 1000) return hit.tile;
    if (!(await ensureStage())) return { ...base, value: 'Paused', status: 'alert', items: [{ text: 'Smart Notes is paused (Open Dental check).' }] };
    // A slow report keeps running after the 2.5 s tile budget and fills the cache when it
    // lands, so the next look is instant instead of waiting 2.5 s again.
    if (!unsignedPending.has(key)) {
      const p = Promise.all([
        // Last 30 days only, so older unsigned notes don't keep the tile yellow forever (#15).
        unsignedRows(scope.provs, { days: UNSIGNED_DAYS, countOnly: true }),
        unsignedRows(scope.provs, { days: UNSIGNED_DAYS, limit: 8 }),
      ]).then(([n, list]) => buildUnsigned(key, scope, n, list.rows)).finally(() => unsignedPending.delete(key));
      p.catch(() => {});
      unsignedPending.set(key, p);
    }
    try {
      return await withTimeout(unsignedPending.get(key), 2500);
    } catch (e) {
      if (hit) return hit.tile;
      const tile = { ...base, value: '—', status: 'warn', items: [{ text: e.code === 'timeout' ? 'Open Dental is slow to answer; try again shortly.' : 'Couldn\'t read unsigned notes right now.' }] };
      // Remember the failure for a minute so every Dashboard look doesn't wait again.
      tileCache.set(key, { at: now() - 60 * 1000, tile });
      return tile;
    }
  }

  function buildUnsigned(key, scope, n, rows) {
    const tile = {
      title: 'Unsigned notes',
      value: String(n),
      label: `${n === 1 ? 'unsigned note' : 'unsigned notes'}, ${UNSIGNED_DAYS} days${scope.all ? ', everyone' : ''}`,
      status: n ? 'warn' : 'ok',
      // Without names (names=0, the default); the route puts "J. Smith" first when names are on.
      items: rows.slice(0, 8).map((r) => ({ text: `${pages.ymdDate(String(r.ProcDate).slice(0, 10))} · ${r.ProcCode === '~GRP~' ? 'Group note' : r.ProcCode}${scope.all && r.Provider ? ` · ${r.Provider}` : ''}`, name: shortName(r), href: '/unsigned' })),
      link: '/unsigned',
      updated: new Date(now()).toISOString(),
    };
    tileCache.set(key, { at: now(), tile });
    return tile;
  }

  // ------------------------------------------------------------ draft form -> draft
  function applyEdits(draft, form, who) {
    draft.note.text = String(form.get('noteText') ?? draft.note.text).slice(0, 20000);
    draft.note.type = form.get('noteType') === 'addendum' ? 'addendum' : 'group';
    draft.note.procNums = form.getAll('proc').map(Number).filter((n) => Number.isInteger(n) && n > 0);
    draft.note.procNum = Number(form.get('addendumProc')) || null;
    // 0 = the patient's primary provider, chosen on purpose; empty = not chosen yet.
    if (form.has('provNum') && form.get('provNum') !== '') draft.note.provNum = Math.max(0, Number(form.get('provNum')) || 0);
    draft.version += 1;
    draft.updatedAt = new Date(now()).toISOString();
    draft.editedBy = { user: who.user, name: who.name };
    return draft;
  }

  /** Whose name the group note goes under: the one picked on the draft; else the confirmer's own
   *  provider; else, for an assistant, the office's assistants' provider (Settings); else '' (Open
   *  Dental uses the patient's primary provider). */
  function noteProvider(draft, who) {
    if (draft.note.provNum != null) return Number(draft.note.provNum) || null;
    const mine = myProvs(who);
    if (mine.length) return mine[0];
    if (hasRole(who, ['assistant'])) return Number(officeSettings().assistantProv) || null;
    return null;
  }

  /** A note with blanks left from its template can't be confirmed. */
  function noteProblem(draft) {
    if (draft.note.written) return '';
    const blanks = noteBlanks(draft.note.text);
    return blanks.length ? `Fill in or delete these in the note first: ${blanks.join(', ')}.` : '';
  }

  function historyEntry(draft, result, extra) {
    return {
      time: new Date(now()).toISOString(), draftId: draft.id, kind: draft.kind, patNum: draft.patNum, result,
      visitDate: draft.visitDate,
      dictatedBy: draft.dictatedBy,
      draftSeconds: draft.draftSeconds,
      textSource: draft.textSource,
      micEdited: draft.micEdited,
      micSeconds: draft.micSeconds,
      claudeCalls: draft.claudeCalls,
      noteProcNum: draft.note.written ? draft.note.written.procNum : undefined,
      // Which template the note started from, and whether the reviewer changed Claude's text. No note text.
      noteSource: draft.note.source ? { type: draft.note.source.type, names: draft.note.source.names } : undefined,
      noteEdited: draft.note.draftedHash ? textHash(draft.note.text) !== draft.note.draftedHash : undefined,
      // Speed (design doc): seconds from Start note to Confirm, and % of words changed. Numbers only.
      startToConfirmSeconds: result === 'written' ? startToConfirmSeconds(draft, now()) : undefined,
      changedPct: result === 'written' && typeof draft.note.drafted === 'string' ? Math.round(changedShare(draft.note.drafted, draft.note.text) * 100) : undefined,
      ...extra,
    };
  }

  // The visit's codes per draft, for the live Board / Insurance status while typing (memory only).
  const myProvs = (who) => myProvsFrom(who, officeSettings().providerLogins);
  const draftCodes = new Map();
  /** The checks before Confirm for this draft (that day's completed and planned codes). */
  async function draftChecks(draft, todayProcs) {
    const procs = todayProcs || await todaysCompleted(od, draft.patNum, visitDay(draft));
    const visit = await todaysVisit(od, draft.patNum, visitDay(draft));
    const codes = [...procs.map((p) => p.procCode || p.ProcCode), ...(visit.planned_on_todays_appointment || []).map((p) => p.code)];
    const patient = await od.getPatient(draft.patNum).catch(() => null);
    const age = patient && patient.Birthdate ? ageOn(patient.Birthdate, visitDay(draft)) : null;
    // A buildup counts whether it's already completed or still planned on today's appointment.
    const planned = (visit.planned_on_todays_appointment || []).map((p) => ({ ToothNum: p.tooth, Surf: p.surfaces, procCode: p.code, planned: true }));
    const chart = [...procs.map((p) => ({ ToothNum: p.ToothNum, Surf: p.Surf, procCode: p.procCode || p.ProcCode })), ...planned];
    draftCodes.set(draft.id, { codes, procs: chart, age, at: now() });
    if (draftCodes.size > 200) draftCodes.delete(draftCodes.keys().next().value);
    return [...safetyChecks({ text: draft.note.text, age, procs: chart }), ...checkNote(codes, draft.note.text, officeSettings().checks)];
  }
  /** Board / Insurance status for some note text (Ryan, 2026-12-14): green when nothing is missing. */
  function noteStatus(draftId, text) {
    const c = draftCodes.get(draftId);
    const checks = c ? [...safetyChecks({ text, age: c.age, procs: c.procs }), ...checkNote(c.codes, text, officeSettings().checks)] : [];
    const blanks = noteBlanks(text);
    return pages.statusOf(checks, blanks);
  }

  // ------------------------------------------------------------ pages
  async function renderDraft(res, who, draft, status = 200) {
    const flashKey = `${who.user}:${draft.id}`;
    const error = flashes.get(flashKey) || '';
    flashes.delete(flashKey);
    const patient = await od.getPatient(draft.patNum).catch(() => null);
    const todayProcs = await todaysCompleted(od, draft.patNum, visitDay(draft));
    const r = await od.read('od_get_procedures', { pat_num: draft.patNum, status: 'C', max_rows: 200 });
    const recentProcs = (r.results || []).filter((p) => String(p.procCode || p.ProcCode) !== '~GRP~').sort((a, b) => String(b.ProcDate).localeCompare(String(a.ProcDate))).slice(0, 30);
    const checks = draft.note.written ? [] : await draftChecks(draft, todayProcs);
    const existing = draft.note.written ? [] : await groupNotesOn(od, draft.patNum, visitDay(draft));
    const provOptions = draft.note.written ? [] : await providers().catch(() => []);
    send(res, status, pages.draftPage(who, pageOpts(who), { existing, draft, patient, todayProcs, plannedProcs: todayProcs.length ? [] : ((await todaysVisit(od, draft.patNum, visitDay(draft)).catch(() => ({}))).planned_on_todays_appointment || []), recentProcs, canConfirm: canWrite(who), canChart: canConfirm(who), provOptions, provDefault: noteProvider(draft, who), error, writeNote: writeNote(draft.patNum), checks, earlierDay: visitDay(draft) !== today() ? visitDay(draft) : '', micReady: micReady() }));
  }

  async function homeData(who, url) {
    const drafts = visibleDrafts(who);
    await warmNames(drafts.map((d) => d.patNum)).catch(() => {});
    return { drafts, nameOf, canConfirm: canConfirm(who), noteStart: cleanNoteStart(officeSettings().noteStart), micReady: micReady() };
  }

  /** That day's appointments (everyone's), soonest first, with any note draft already started. */
  async function todaysPatients(drafts, day = today()) {
    try {
      const written = writtenOn(day);
      const r = await od.read('od_get_appointments', { date_start: day, date_end: day });
      const rows = (r.results || [])
        .filter((a) => String(a.AptDateTime || '').slice(0, 10) === day && !/broken|unsched|planned/i.test(String(a.AptStatus || '')))
        .sort((a, b) => String(a.AptDateTime).localeCompare(String(b.AptDateTime)))
        .slice(0, 80)
        .map((a) => {
          const d = drafts.find((x) => x.patNum === Number(a.PatNum) && visitDay(x) === day);
          return { patNum: Number(a.PatNum), time: String(a.AptDateTime).slice(11, 16), procedures: a.ProcDescript || '', status: a.AptStatus === 'Complete' ? 'Complete' : '', draftId: d ? d.id : '', written: written.has(Number(a.PatNum)) };
        });
      await warmNames(rows.map((x) => x.patNum)).catch(() => {});
      return { rows };
    } catch (e) {
      return { error: `The schedule couldn't be read (${String(e.message || 'error').slice(0, 120)}). Find the patient below.` };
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

  /** Notes kept vs discarded, by what they started from (last 90 days, everyone). */
  function noteStats() {
    const since = new Date(now() - 90 * 86400000).toISOString();
    const out = {};
    for (const e of store.listHistory({ limit: 100000 })) {
      if (!e.noteSource || e.time < since) continue;
      const k = e.noteSource.type;
      const r = out[k] || (out[k] = { written: 0, asDrafted: 0, discarded: 0 });
      if (e.result === 'discarded') r.discarded++;
      else { r.written++; if (e.noteEdited === false) r.asDrafted++; }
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
    if (p === '/tiles/unsigned' && M === 'GET') {
      if (!hasRole(who, CONFIRM_ROLES)) return json(res, 403, { error: 'Not allowed' });
      const names = officeFromHeaders(req).names;
      const tile = await unsignedTile(who);
      return json(res, 200, { ...tile, items: (tile.items || []).map(({ name, text, href }) => ({ text: (names && name ? `${name} · ${text}` : text).slice(0, 60), ...(href ? { href } : {}) })) });
    }

    // Learning usuals: the provider's Yes / Keep (only for their own login).
    if (p === '/learning' && M === 'POST') {
      const form = new URLSearchParams(await readBody(req, 4 * 1024));
      const label = String(form.get('label') || '');
      const choice = String(form.get('choice') || '');
      const offered = suggestions(store.getLearning(who.user), usualDefaults()).find((x) => x.label === label && x.choice === choice);
      if (!offered) return redirect(res, `${who.base}/`);
      if (form.get('action') === 'yes') store.setUsual(who.user, label, choice); else store.keepUsual(who.user, label, choice);
      return redirect(res, `${who.base}/?learned=${form.get('action') === 'yes' ? 'yes' : 'keep'}`);
    }

    // Settings: owner and admin. No patient data on this page.
    if (p === '/settings') {
      if (!hasRole(who, SETTINGS_ROLES)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Only the owner or an admin can change Smart Notes settings.' }));
      let saved = false;
      const form = M === 'POST' ? new URLSearchParams(await readBody(req, 16 * 1024)) : null;
      let autoNotes = null;
      // Test Claude, the office mic, the model, words and tooth numbers are in Dashboard → Settings now
      // (CONTRACT §8, Ryan 2026-12-15); this page keeps only Smart Notes' own settings.
      if (form && ['autonotes-check', 'autonotes-install'].includes(form.get('action'))) {
        // The reviewed TDC Auto Notes into Open Dental (opendental-claude#138): dry run first; Install
        // only by the owner, only with the version they checked. Adds what's missing and updates TDC
        // ones whose text changed (gateway 0.51.0, #449); never deletes.
        const install = form.get('action') === 'autonotes-install';
        const set = installSet();
        if (install && !hasRole(who, ['owner'])) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Only the owner can add the Auto Notes to Open Dental.' }));
        if (install && form.get('checked') !== set.version) autoNotes = { ok: false, text: 'The Auto Notes changed since the check. Check again first.' };
        else if (!(await ensureStage())) return send(res, 503, pages.pausedPage(who, pageOpts(who), state.paused));
        else {
          try {
            const r = await withTimeout(od.installAutoNotes({ prompts: set.prompts, autonotes: set.autonotes }, install), install ? 120000 : 30000);
            autoNotes = { ok: true, version: set.version, ...describeInstall(r) };
          } catch (e) { autoNotes = { ok: false, text: `Open Dental (the gateway) said: ${String(e.message || 'it didn\'t answer').slice(0, 500)}` }; }
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: install ? 'autonotes-install' : 'autonotes-check', user: who.user, ok: autoNotes.ok }));
        }
      }
      else if (form && form.get('action') === 'checks') {
        // Checks before Confirm: built-in ones on or off, plus the office's own (no patient data).
        const { config, problems } = checksFromForm(form);
        if (problems.length) return send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Checks not saved', text: `${problems.join(' ')} Nothing was saved; go back and fix it.` }));
        store.saveSettings({ checks: config });
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'checks-saved', user: who.user, off: config.off.length, custom: config.custom.length }));
        saved = true;
      }
      else if (form && form.get('action') === 'providers') {
        // Who is which provider: decides whose unsigned notes a person sees (and later, who may Sign).
        if (await ensureStage()) {
          const { links, problems } = linksFromForm(form, await providers());
          if (problems.length) return send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Providers not saved', text: `${problems.join(' ')} Nothing was saved; go back and fix it.` }));
          // The provider an assistant's note goes under (Ryan, 2026-12-17: Dr. Millet at TDC; each office picks).
          const ap = Number(form.get('assistantProv')) || null;
          const assistantProv = ap && (await providers()).some((x) => x.provNum === ap) ? ap : null;
          // With the Dashboard's signed provider (Settings → People, #210) the old list isn't on the
          // page any more: keep what was saved (an older Dashboard would still use it).
          store.saveSettings({ providerLogins: who.provSigned ? (officeSettings().providerLogins || {}) : links, assistantProv });
          tileCache.clear();
          log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'provider-links-saved', user: who.user, providers: Object.keys(links).length }));
          saved = true;
        } else return send(res, 503, pages.pausedPage(who, pageOpts(who), state.paused));
      }
      else if (form) {
        store.saveSettings({ noteStart: cleanNoteStart(form.get('noteStart')) });
        saved = true;
      }
      if (M !== 'GET' && M !== 'POST') return send(res, 405, 'Method not allowed', 'text/plain');
      let provList = null;
      if (!state.paused) { try { provList = await withTimeout(providers(), 5000); } catch { provList = null; } }
      return send(res, 200, pages.settingsPage(who, pageOpts(who), { settings: officeSettings(), saved, noteStats: noteStats(), speed: speedStats(store.listHistory({ limit: 100000 }), now()), sourceStats: sourceStats(), providers: provList, providerLogins: officeSettings().providerLogins || {}, assistantProv: officeSettings().assistantProv || null, fromDashboard: !!who.provSigned, checks: cleanConfig(officeSettings().checks), autoNotes, isOwner: hasRole(who, ['owner']) }));
    }

    if (!hasRole(who, VIEW_ROLES)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Smart Notes is for doctors, hygienists, assistants and the owner.' }));

    // The office mic (lib/whisper.js): WAV in, text out. No patient data, so it works while
    // Open Dental is paused. The audio and the text are never stored or logged.
    if (p === '/mic' && M === 'GET') return json(res, 200, mic ? { status: mic.status().status, progress: mic.status().progress } : { status: 'off' });
    if (p === '/transcribe' && M === 'POST') {
      if (!mic) return json(res, 503, { error: 'The office mic is off.' });
      try {
        const wav = await readBytes(req, MAX_AUDIO_BYTES);
        const s = officeSettings();
        const prompt = WORDS.micPrompt(s.words);
        // ?live=1: a preview piece while the person is still talking (not logged; nothing kept).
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
    const nb = await numbering();
    pages.setNumbering(nb.system);

    // Unsigned notes: the logged-in provider's own (the owner may look at everyone's).
    // Reading only. Signing waits for the Connector's sign_note (#5); until then, in Open Dental.
    // One unsigned note: read it in full, and Sign it if it's yours (reading until the tap).
    // Edit a written note (Ryan, 2026-12-14): the note's own provider (or the owner) changes the text;
    // Open Dental keeps the earlier version in its history. Only if the note still reads as shown.
    const em = /^\/edit\/(\d{1,12})$/.exec(p);
    if (em && (M === 'GET' || M === 'POST')) {
      if (!canConfirm(who)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Notes are edited by doctors, hygienists and the owner.' }));
      const procNum = Number(em[1]);
      const form = M === 'POST' ? new URLSearchParams(await readBody(req, 64 * 1024)) : null;
      const patNum = Number((form && form.get('pat')) || url.searchParams.get('pat'));
      if (!Number.isInteger(patNum) || patNum <= 0) return send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Which patient?', text: 'Open the note from Unsigned notes or History.' }));
      if (!(await ensureStage())) return send(res, 503, pages.pausedPage(who, pageOpts(who), state.paused));
      const view = await unsignedNote(patNum, procNum, who);
      if (!view || !view.text) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Note not found', text: 'That note isn\'t on this patient\'s chart any more.' }));
      const editBlocked = !view.mine && !hasRole(who, ['owner']) ? `Only the note's own provider (${view.provAbbr || `provider ${view.provNum}`}) or the owner can edit it.` : '';
      if (M === 'GET') return send(res, 200, pages.editPage(who, pageOpts(who), { ...view, editBlocked }));
      const next = String(form.get('note') || '').replace(/\r\n/g, '\n').trim();
      if (editBlocked) return send(res, 403, pages.editPage(who, pageOpts(who), { ...view, editBlocked, draftText: next }));
      if (form.get('h') !== view.hash) return send(res, 409, pages.editPage(who, pageOpts(who), { ...view, draftText: next, error: 'The note changed in Open Dental since you opened it. Its new text is below; make your change again.' }));
      if (!next) return send(res, 400, pages.editPage(who, pageOpts(who), { ...view, draftText: next, error: 'The note can\'t be empty.' }));
      if (/___\(/.test(next)) return send(res, 400, pages.editPage(who, pageOpts(who), { ...view, draftText: next, error: 'Fill in or delete the ___( ) blanks first.' }));
      if (next === view.text) return redirect(res, `${who.base}/unsigned/${procNum}?pat=${patNum}`);
      const allowed = writeAllowed(policy(), patNum);
      if (!allowed.ok) return send(res, 403, pages.editPage(who, pageOpts(who), { ...view, draftText: next, error: allowed.why }));
      try {
        await od.editNote({ patNum, procNum, note: next, shownNote: view.text });
        const after = await unsignedNote(patNum, procNum, who);
        const ok = after && after.text === cleanNote(next);
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'note-edited', user: who.user, ok: !!ok }));
        tileCache.clear();
        if (!ok) return send(res, 502, pages.editPage(who, pageOpts(who), { ...(after || view), draftText: next, error: 'Open Dental answered, but the note doesn\'t read back with your text. Check it in Open Dental.' }));
        return send(res, 200, pages.signPage(who, pageOpts(who), { ...after, notice: `Saved in Open Dental${view.signed ? '. The earlier signed version stays in its history; this one needs signing' : ''}.` }));
      } catch (e) {
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'edit-failed', user: who.user, code: e && (e.code || e.status) }));
        const msg = e && e.status === 404 && /unknown action/i.test(String(e.message)) ? 'The gateway doesn\'t let Smart Notes edit notes yet (dental-office-suite#285). Edit it in Open Dental for now.' : `Not saved. ${String((e && e.message) || '').slice(0, 300)}`;
        return send(res, 502, pages.editPage(who, pageOpts(who), { ...view, draftText: next, error: msg }));
      }
    }

    const um = /^\/unsigned\/(\d{1,12})$/.exec(p);
    if (um && (M === 'GET' || M === 'POST')) {
      if (!canConfirm(who)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Unsigned notes are for doctors, hygienists and the owner.' }));
      const procNum = Number(um[1]);
      const form = M === 'POST' ? new URLSearchParams(await readBody(req, 16 * 1024)) : null;
      const patNum = Number((form && form.get('pat')) || url.searchParams.get('pat'));
      if (!Number.isInteger(patNum) || patNum <= 0) return send(res, 400, pages.messagePage(who, pageOpts(who), { title: 'Which patient?', text: 'Open the note from the Unsigned notes list.' }));
      const view = await unsignedNote(patNum, procNum, who);
      if (!view) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Note not found', text: 'That note isn\'t on this patient\'s chart any more. Go back to Unsigned notes.' }));
      if (M === 'GET') return send(res, 200, pages.signPage(who, pageOpts(who), view));

      // Sign: only the note's own provider, only the text they were shown, never twice.
      if (form.get('action') !== 'sign') return redirect(res, `${who.base}/unsigned/${procNum}?pat=${patNum}`);
      if (view.signBlocked) return send(res, 403, pages.signPage(who, pageOpts(who), { ...view, error: view.signBlocked }));
      if (form.get('h') !== view.hash) return send(res, 409, pages.signPage(who, pageOpts(who), { ...view, error: 'The note changed since you opened it. Read the text below again, then tap Sign.' }));
      try {
        const signed = await od.signNote({ patNum, procNum, provNum: view.provNum, login: who.user, shownNote: view.text });
        store.addSignature({
          time: new Date(now()).toISOString(), login: who.user, name: who.name, patNum, procNum, provNum: view.provNum,
          shownHash: view.hash, procNoteNum: signed && signed.ProcNoteNum, signedAt: signed && signed.signedAt,
          attestation: signed && signed.attestation, signature: signed && signed.signature,
        });
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'note-signed', user: who.user, procNoteNum: signed && signed.ProcNoteNum }));
        tileCache.clear();
        return send(res, 200, pages.signedPage(who, pageOpts(who), { ...view, signed }));
      } catch (e) {
        const msg = e && e.message ? String(e.message).slice(0, 400) : 'Signing failed.';
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'sign-failed', user: who.user, code: e && (e.code || e.status) }));
        return send(res, 502, pages.signPage(who, pageOpts(who), { ...(await unsignedNote(patNum, procNum, who).catch(() => null) || view), error: `Not signed. ${msg}` }));
      }
    }

    if (p === '/unsigned' && M === 'GET') {
      if (!canConfirm(who)) return send(res, 403, pages.messagePage(who, pageOpts(who), { title: 'Not allowed', text: 'Unsigned notes are for doctors, hygienists and the owner.' }));
      const own = unsignedScope(who);
      const everyone = hasRole(who, ['owner']) && (url.searchParams.get('all') === '1' || own.all);
      const scope = everyone ? { provs: null, all: true } : own;
      const days = url.searchParams.get('days') === '90' ? 90 : UNSIGNED_DAYS;
      let list = { rows: [], truncated: false };
      let provs = [];
      if (scope.all || scope.provs.length) {
        [list, provs] = await Promise.all([unsignedRows(scope.provs, { days, limit: 300 }), providers().catch(() => [])]);
      }
      const linked = own.provs && own.provs.length ? provs.filter((x) => own.provs.includes(x.provNum)) : [];
      return send(res, 200, pages.unsignedPage(who, pageOpts(who), {
        rows: list.rows, truncated: list.truncated, days, everyone: scope.all, canEveryone: hasRole(who, ['owner']) && !own.all,
        notLinked: !scope.all && !scope.provs.length, linked, isOwner: hasRole(who, ['owner']), today: today(),
      }));
    }

    if (p === '/' && M === 'GET') {
      const data = await homeData(who, url);
      const pat = url.searchParams.get('pat');
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      let patient = null; let results = null; let todayData = null;
      const day = pickDay(url.searchParams.get('day'));
      let examReady = '';
      let existingNotes = [];
      if (pat && /^\d{1,9}$/.test(pat)) {
        patient = await od.getPatient(Number(pat)).catch(() => null);
        // From Treatment Planner's done page (#346): /?pat=<n>&start=exam.
        if (patient && url.searchParams.get('start') === 'exam' && day === today()) {
          const open = store.listDrafts().find((d) => d.patNum === Number(pat) && d.dictatedBy.user === who.user && !d.note.written && visitDay(d) === day);
          if (open) {
            // A note for this visit is already open: refresh its exam note (the card offers it) and go there.
            open.examNote = await readExamNote(od, open.patNum, day);
            store.saveDraft(open);
            return redirect(res, `${who.base}/draft/${open.id}${open.examNote && !String(open.note.text || '').includes(open.examNote.trim()) ? '#exam' : ''}`);
          }
          examReady = await readExamNote(od, Number(pat), day);
        }
        if (patient) existingNotes = await groupNotesOn(od, Number(pat), day);
      } else if (q) results = await od.searchPatients(q);
      else {
        todayData = await todaysPatients(data.drafts, day);
        const t = today();
        Object.assign(todayData, { day, today: t, prev: day > addDays(t, -MAX_BACK_DAYS) ? addDays(day, -1) : '', next: day < t ? addDays(day, 1) : '', min: addDays(t, -MAX_BACK_DAYS) });
      }
      const notice = url.searchParams.get('discarded') ? 'Draft discarded. Lines already written (if any) stay in Open Dental.' : '';
      const learn = suggestions(store.getLearning(who.user), usualDefaults());
      const notice2 = notice || ({ yes: 'Saved as your usual. New visit-block notes start with it.', keep: 'Kept your usual.' })[url.searchParams.get('learned')] || '';
      return send(res, 200, pages.homePage(who, pageOpts(who), { ...data, patient, search: q, results, dictation: '', error: pat && !patient ? `No patient #${pat}.` : '', notice: notice2, today: todayData, day: day === today() ? '' : day, learn, examReady, existingNotes }));
    }

    if (p === '/draft' && M === 'POST') {
      const form = new URLSearchParams(await readBody(req, 64 * 1024));
      const patNum = Number(form.get('pat'));
      const noteStart = cleanNoteStart(form.get('noteStart'), cleanNoteStart(officeSettings().noteStart));
      const dictation = String(form.get('dictation') || '');
      const visitDate = pickDay(form.get('day'));
      const patient = Number.isInteger(patNum) && patNum > 0 ? await od.getPatient(patNum).catch(() => null) : null;
      try {
        if (!patient) throw new Error('Pick the patient first.');
        const draft = await makeDraft({ claude, od, store, patNum, dictation, who, today: visitDate, settings: officeSettings(), numbering: nb.system, noteStart });
        // Office mic trial (#28): where the text came from, and whether the mic's text was changed
        // before Draft. No audio, no text.
        draft.visitDate = visitDate;
        if (visitDate !== today()) draft.earlierDay = true;
        // Treatment Planner's exam note for this day (#91), offered on the draft page.
        draft.examNote = await readExamNote(od, patNum, visitDate);
        if (form.get('start') === 'exam' && draft.examNote) {
          draft.note.text = startFromExam(draft.note.text, draft.examNote).slice(0, 20000);
          draft.examUsed = true;
        }
        draft.textSource = form.get('source') === 'mic' ? 'mic' : 'typed';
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
        return send(res, 422, pages.homePage(who, pageOpts(who), { ...data, noteStart, patient, search: '', results: null, dictation, error: e.message, notice: '', day: visitDate === today() ? '' : visitDate }));
      }
    }

    let m;
    // Live Board / Insurance status while the note is edited (no store, no log of the text).
    if ((m = p.match(/^\/draft\/([A-Za-z0-9_-]{6,30})\/status$/)) && M === 'POST') {
      const draft = store.getDraft(m[1]);
      if (!draft || !(canConfirm(who) || draft.dictatedBy.user === who.user)) return json(res, 404, { error: 'not found' });
      let text = '';
      try { text = String(JSON.parse(await readBody(req, 64 * 1024)).text || '').slice(0, 20000); } catch { return json(res, 400, { error: 'bad request' }); }
      if (!draftCodes.has(draft.id)) await draftChecks(draft).catch(() => {});
      return json(res, 200, noteStatus(draft.id, text));
    }
    // The procedure on that tooth to change: planned (today's appointment first, else the plan's only
    // one), else one completed on the visit day (Ryan, 2026-12-14 11:56: "allow changes even if marked
    // complete"; the gateway refuses one that's on a claim or paid). { hit, many, kind }.
    async function targetProc(draft, tooth, test) {
      const tp = await od.read('od_get_procedures', { pat_num: draft.patNum, status: 'TP', max_rows: 300 });
      const visit = await todaysVisit(od, draft.patNum, visitDay(draft));
      const onVisit = new Set((visit.planned_on_todays_appointment || []).map((x) => Number(x.procNum)).filter(Boolean));
      const match = (x) => test(String(x.procCode || x.ProcCode)) && String(x.ToothNum || '').toUpperCase() === tooth;
      const planned = (tp.results || []).filter(match);
      const onApt = planned.filter((x) => onVisit.has(Number(x.ProcNum)));
      if (onApt.length === 1 || (!onApt.length && planned.length === 1)) return { hit: onApt[0] || planned[0], kind: 'planned' };
      if (planned.length > 1) return { many: planned.length, kind: 'planned' };
      const done = (await todaysCompleted(od, draft.patNum, visitDay(draft))).filter(match);
      if (done.length && COMPLETED_CHANGE_PATNUMS !== 'all' && !COMPLETED_CHANGE_PATNUMS.includes(draft.patNum)) return { completedLocked: true };
      if (done.length === 1) return { hit: done[0], kind: 'completed' };
      return done.length > 1 ? { many: done.length, kind: 'completed' } : {};
    }
    async function procNow(patNum, procNum) {
      const r = await od.read('od_get_procedures', { pat_num: patNum, max_rows: 500 });
      return (r.results || []).find((x) => Number(x.ProcNum) === Number(procNum)) || null;
    }

    // Surfaces (Ryan, 2026-12-14): change a planned composite's surfaces and its code in Open Dental.
    if ((m = p.match(/^\/draft\/([A-Za-z0-9_-]{6,30})\/surfaces$/)) && M === 'POST') {
      const draft = store.getDraft(m[1]);
      if (!draft || !canConfirm(who)) return json(res, 404, { ok: false, text: 'Draft not found.' });
      let body;
      try { body = JSON.parse(String(await readBody(req, 2 * 1024)) || '{}'); } catch { body = {}; }
      const tooth = String(body.tooth || '').trim().toUpperCase();
      if (!/^(\d{1,2}|[A-T])$/.test(tooth)) return json(res, 400, { ok: false, text: 'Which tooth?' });
      const surfaces = cleanSurfaces(tooth, body.surfaces);
      if (!surfaces) return json(res, 200, { ok: false, text: `Pick 1 to 5 of ${lettersFor(tooth).join(' ')} for #${tooth}.` });
      const allowed = writeAllowed(policy(), draft.patNum);
      if (!allowed.ok) return json(res, 200, { ok: false, text: allowed.why });
      const manual = `Change the filling on #${tooth} in Open Dental, then tap Redo from chart.`;
      const { hit, many, kind, completedLocked } = await targetProc(draft, tooth, (c) => COMPOSITE.test(c));
      if (completedLocked) return json(res, 200, { ok: false, text: `The filling on #${tooth} is marked complete; Smart Notes changes completed work on the test patient only until the first one checks out. ${manual}` });
      if (!hit) return json(res, 200, { ok: false, text: many ? `There are ${many} ${kind} fillings on #${tooth}. ${manual}` : `No planned or completed filling on #${tooth} today.` });
      const code = compositeCode(tooth, surfaces);
      const before = { surfaces: String(hit.Surf || ''), code: String(hit.procCode || hit.ProcCode) };
      try {
        const answer = await od.planChange({ patNum: draft.patNum, procNum: Number(hit.ProcNum), surfaces, ...(code !== before.code ? { procCode: code } : {}) });
        const feeNote = answer && answer.fee && answer.fee.note ? ` ${String(answer.fee.note).slice(0, 200)}` : '';
        const now2 = await procNow(draft.patNum, hit.ProcNum);
        const ok = now2 && String(now2.Surf || '').toUpperCase() === surfaces && String(now2.procCode || now2.ProcCode) === code;
        draftCodes.delete(draft.id);
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'surfaces-changed', user: who.user, ok: !!ok }));
        if (!ok) return json(res, 200, { ok: false, text: `Open Dental doesn't read back as #${tooth} ${surfaces} (${code}). ${manual}` });
        const matrixUsual = (blocksData.load().prompts.get('TDC Matrix') || {}).usual || '';
        const matrix = blocksData.applyRules('TDC Matrix', matrixUsual, { proc: { code, tooth, surfaces } });
        // Open Dental doesn't reprice on a code change through the API (live check 2026-12-14, opendental-claude#142).
        const feeStale = code !== before.code && String(now2.ProcFee ?? '') === String(hit.ProcFee ?? '');
        const fee = code !== before.code && !feeStale && now2.ProcFee !== undefined ? ` Fee now $${Number(now2.ProcFee).toFixed(2)}.` : '';
        return json(res, 200, { ok: true, surfaces, code, before, matrix, text: `#${tooth} is now ${surfaces} (${code}${code !== before.code ? `, was ${before.code}` : ''}) in Open Dental${kind === 'completed' ? ' (completed today)' : ''}.${fee}${feeStale ? ' The fee didn\'t change with the code: check it in Open Dental.' : ''}${feeNote}` });
      } catch (e) {
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'surfaces-failed', user: who.user, code: e.code || e.name }));
        return json(res, 200, { ok: false, text: `Open Dental said: ${String(e.message || '').slice(0, 300)} ${manual}` });
      }
    }

    // No buildup needed (Ryan, 2026-12-14): take the planned D2950 on that tooth off today's appointment.
    if ((m = p.match(/^\/draft\/([A-Za-z0-9_-]{6,30})\/remove-buildup$/)) && M === 'POST') {
      const draft = store.getDraft(m[1]);
      if (!draft || !canConfirm(who)) return json(res, 404, { ok: false, text: 'Draft not found.' });
      let body;
      try { body = JSON.parse(String(await readBody(req, 2 * 1024)) || '{}'); } catch { body = {}; }
      const tooth = String(body.tooth || '').trim().toUpperCase();
      if (!/^(\d{1,2}|[A-T])$/.test(tooth)) return json(res, 400, { ok: false, text: 'Which tooth?' });
      const manual = `Take the buildup on #${tooth} off today's procedures in Open Dental, then tap Redo from chart.`;
      if (REMOVE_BUILDUP_PATNUMS !== 'all' && !REMOVE_BUILDUP_PATNUMS.includes(draft.patNum)) return json(res, 200, { ok: false, text: `Smart Notes does this on the test patient only until the first one checks out. ${manual}` });
      const allowed = writeAllowed(policy(), draft.patNum);
      if (!allowed.ok) return json(res, 200, { ok: false, text: allowed.why });
      const { hit: one, many, kind, completedLocked } = await targetProc(draft, tooth, (c) => c === 'D2950');
      if (completedLocked) return json(res, 200, { ok: false, text: `The buildup on #${tooth} is marked complete; Smart Notes changes completed work on the test patient only until the first one checks out. ${manual}` });
      if (!one) return json(res, 200, { ok: !many, text: many ? `There are ${many} ${kind} buildups on #${tooth}. ${manual}` : `No buildup on #${tooth} in the plan or done today.` });
      const hit = [one];
      try {
        for (const x of hit) await od.planChange({ patNum: draft.patNum, procNum: Number(x.ProcNum), remove: true });
        const after = await procNow(draft.patNum, one.ProcNum);
        const still = !!after && !/^(D|6)$/.test(String(after.ProcStatus));
        draftCodes.delete(draft.id);
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'buildup-removed', user: who.user, ok: !still }));
        return json(res, 200, still ? { ok: false, text: `Open Dental still shows the buildup on #${tooth}. ${manual}` } : { ok: true, text: kind === 'completed' ? `Buildup on #${tooth} (completed today) deleted in Open Dental.` : `Buildup on #${tooth} taken off the treatment plan in Open Dental.` });
      } catch (e) {
        const notAllowed = e.status === 404 || /unknown action|not allowed|preset/i.test(String(e.message || ''));
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'buildup-remove-failed', user: who.user, code: e.code || e.name }));
        return json(res, 200, { ok: false, text: notAllowed ? `The gateway doesn't let Smart Notes change the plan yet. ${manual}` : `Open Dental said: ${String(e.message || '').slice(0, 300)} ${manual}` });
      }
    }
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

      // Redo from chart (Ryan, 2026-12-14): procedures changed in Open Dental; rebuild the visit blocks.
      if (action === 'redo' && draft.note.start === 'blocks' && !draft.note.written) {
        try {
          const ticked = form.getAll('proc').map(Number).filter((x) => Number.isInteger(x) && x > 0);
          const fresh = await makeDraft({ claude, od, store, patNum: draft.patNum, dictation: String(form.get('additions') || ''), who, today: visitDay(draft), settings: officeSettings(), noteStart: 'blocks', onlyProcNums: ticked.length ? ticked : null });
          draft.note = { ...fresh.note, type: draft.note.type, procNums: ticked.length ? ticked : null };
          draft.warnings = fresh.warnings;
          draft.examNote = await readExamNote(od, draft.patNum, visitDay(draft));
          if (draft.examUsed) draft.note.text = startFromExam(draft.note.text, draft.examNote);
          draft.version += 1;
          draft.updatedAt = new Date(now()).toISOString();
          draft.editedBy = { user: who.user, name: who.name };
          draftCodes.delete(draft.id);
          flashes.set(flashKey, '');
        } catch (e) { flashes.set(flashKey, String(e.message || 'The note could not be rebuilt.').slice(0, 300)); }
        store.saveDraft(draft);
        return redirect(res, `${who.base}/draft/${draft.id}#note-text`);
      }
      applyEdits(draft, form, who);
      // Start from Treatment Planner's exam note (#91): put it first in the note, once.
      if (action === 'exam' && !draft.note.written && draft.examNote) {
        draft.note.text = startFromExam(draft.note.text, draft.examNote).slice(0, 20000);
        draft.examUsed = true;
        draft.version += 1;
        draft.updatedAt = new Date(now()).toISOString();
        draft.editedBy = { user: who.user, name: who.name };
        draftCodes.delete(draft.id);
        flashes.set(flashKey, '');
        store.saveDraft(draft);
        return redirect(res, `${who.base}/draft/${draft.id}#note-text`);
      }
      if (action === 'revise' && !draft.note.written) {
        try {
          const s = officeSettings();
          const hints = await historyHints(od, draft.patNum, visitDay(draft)).catch(() => []);
          const out = await reviseNote({ claude, note: draft.note.text, additions: form.get('additions'), model: s.model || undefined, words: s.words, hints });
          draft.note.text = out.text;
          draft.warnings = [...(draft.warnings || []), ...out.warnings].slice(-10);
          draft.revisions = (draft.revisions || 0) + 1;
        } catch (e) { flashes.set(flashKey, String(e.message || 'The note could not be updated.').slice(0, 300)); }
        store.saveDraft(draft);
        return redirect(res, `${who.base}/draft/${draft.id}#note-text`);
      }
      store.saveDraft(draft);
      if (action !== 'confirm') return redirect(res, `${who.base}/draft/${draft.id}`);

      // ---- Confirm: the only path that writes to Open Dental.
      if (!canWrite(who)) { flashes.set(flashKey, 'Only a doctor, hygienist, assistant or owner can Confirm.'); return redirect(res, `${who.base}/draft/${draft.id}`); }
      // What still stops Confirm is listed right at the Confirm button (#confirm-why), not at the top
      // of the page (Ryan, 2026-12-17).
      const notYet = () => {
        draft.confirmTried = true;
        store.saveDraft(draft);
        flashes.set(flashKey, '');
        return redirect(res, `${who.base}/draft/${draft.id}#confirm-why`);
      };
      const pp = noteProblem(draft);
      if (pp) return notYet();
      // Board items hold Confirm until they're in the note; insurance items only remind (Ryan, 2026-12-17,
      // the other way round before). A check can move groups or be switched off in Settings.
      const all = await draftChecks(draft);
      const stop = all.filter((c) => c.group === 'hold');
      if (stop.length) return notYet();
      const held = all.filter((c) => c.group === 'board');
      if (held.length) return notYet();
      // A group note already in Open Dental for this visit (Ryan, 2026-12-16): ask once; Confirm again adds another.
      if (!draft.note.written) {
        const existing = await groupNotesOn(od, draft.patNum, visitDay(draft));
        const key = (existing || []).map((e) => e.procNum).join(',');
        if (key && draft.dupAck !== key) {
          draft.dupAck = key;
          store.saveDraft(draft);
          flashes.set(flashKey, `Open Dental already has ${existing.length === 1 ? 'a group note' : `${existing.length} group notes`} for this visit (see below). Edit that note instead, or tap Confirm again to add another.`);
          return redirect(res, `${who.base}/draft/${draft.id}#existing`);
        }
      }
      // A last wording check (Ryan, 2026-12-14): once per version of the text; Confirm again keeps it as is.
      const textHash = hashOf(draft.note.text);
      if (officeSettings().proofread !== false && draft.proofedHash !== textHash) {
        const pr = await proofread({ claude, text: draft.note.text, model: officeSettings().model || undefined });
        draft.proofedHash = textHash;
        draft.proof = pr.issues.length ? { hash: textHash, issues: pr.issues } : null;
        store.saveDraft(draft);
        log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'proofread', user: who.user, ok: pr.ok, issues: pr.issues.length, ...(pr.why ? { why: pr.why } : {}) }));
        if (pr.issues.length) { flashes.set(flashKey, ''); return redirect(res, `${who.base}/draft/${draft.id}#proof`); }
        // It couldn't run: say so once (Ryan, 2026-12-14: it must not pass silently); Confirm again writes.
        if (!pr.ok) { flashes.set(flashKey, `The wording check couldn't run (${pr.why || 'no answer'}). Tap Confirm again to write the note as it is.`); return redirect(res, `${who.base}/draft/${draft.id}`); }
      }
      writing.add(draft.id);
      try {
        const save = async (d) => { store.saveDraft(d); };
        // The note's provider, only one Open Dental lists (else Open Dental's default, the patient's primary).
        const pv = noteProvider(draft, who);
        const provNum = pv && (await providers().catch(() => [])).some((x) => x.provNum === pv) ? pv : null;
        const result = await confirmDraft({ od, draft, who, policy: policy(), save, today: visitDay(draft), provNum });
        store.deleteDraft(draft.id);
        store.addHistory(historyEntry(draft, 'written', { confirmedBy: { user: who.user, name: who.name }, readBackOk: result.allOk }));
        // Learning usuals: which option of each usual pick is in the note (counts only).
        try { const seen = observe(draft.note.fields, draft.note.text); if (seen.length) store.addPicks(draft.dictatedBy.user, seen); } catch { /* never stops Confirm */ }
        const rid = crypto.randomBytes(9).toString('base64url');
        results.set(rid, { result, patNum: draft.patNum, user: who.user, at: now() });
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

    if ((m = p.match(/^\/done\/([A-Za-z0-9_-]{6,30})$/)) && M === 'GET') {
      const r = results.get(m[1]);
      if (!r || r.user !== who.user) return send(res, 404, pages.messagePage(who, pageOpts(who), { title: 'Already closed', status: 'ok', text: 'This result is no longer shown here. Check History, or the chart in Open Dental.' }));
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
  let micTimer = null;
  return {
    server,
    state,
    checkStage,
    /** The Dashboard switched Open Dental (CONTRACT §8 recheck): forget everything, check again. */
    async recheck() {
      if (od.reset) od.reset();
      tileCache.clear();
      odNumbering = { at: 0, value: null };
      provCache = { at: 0, list: null };
      state.openDental = null;
      await checkStage();
    },
    start() {
      timer = setInterval(() => { checkStage(); sweep(); store.prune(); }, STAGE_EVERY_MS);
      timer.unref();
      // While paused (e.g. the suite just started and the gateway isn't up yet), look again every 15 s.
      quick = setInterval(() => { if (state.paused) checkStage(); }, PAUSED_EVERY_MS);
      quick.unref();
      micCheck();
      micTimer = setInterval(() => { micCheckedAt = 0; micCheck(); }, 30000);
      micTimer.unref();
      return checkStage();
    },
    stop() { clearInterval(timer); clearInterval(quick); clearInterval(micTimer); },
  };
}

module.exports = { createApp, MANIFEST, VIEW_ROLES, officeToday };
