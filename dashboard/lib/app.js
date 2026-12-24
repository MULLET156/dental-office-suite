'use strict';
// The Dashboard: login, staff, settings, home tiles, shared look, and the
// signed pass-through to modules. It never calls Open Dental.
const fs = require('node:fs');
const publicCert = require('./publiccert');
const path = require('node:path');
const crypto = require('node:crypto');

const { Users, UserError, verifySecret, hashSecret } = require('./users');
const { Invites, INVITE_ROLES } = require('./invites');
const { Sessions } = require('./sessions');
const { Limiter } = require('./limiter');
const { Config, ConfigError, dateIn } = require('./config');
const { ModuleDirectory, passThrough, health, canSee, setOfficeSource } = require('./modules');
const { History } = require('./history');
const updates = require('./updates');
const { Releases, compareVersions } = require('./releases');
const backup = require('./backup');
const { readMultipart } = require('./multipart');
// CONTRACT §1/§8: the shared demo Open Dental, on this server.
const DEMO_OD_URL = 'http://127.0.0.1:30223/api/v1';
const { Branding, BrandingError, SLOTS: LOGO_SLOTS, SERVES: LOGO_FILES, MAX_BYTES: LOGO_MAX } = require('./branding');
const { effective: effectiveProviders, provPart, COLOURS: PROV_COLOURS } = require('./providers');
const { ModuleFiles, GATEWAY_KEY_RE } = require('./modulefiles');
const officeShared = require('./officeshared');
const OWNER_UNLOCK_MS = 15 * 60000; // #441
const { cleanFlexUrl } = require('./config');
const flexCheck = require('./flexcheck');
const AIM = require('./aimodels');
const { Connections, SERVICES: CONN, GROUPS: CONN_GROUPS, DEFAULT_USES, testService } = require('./connections');

// CONTRACT §1 ports: adding one of these by id fills in its name and its
// address on this server.
// Shapes only, to catch a wrong paste; the gateway and Anthropic check the keys themselves.
const OD_KEY_RE = /^[A-Za-z0-9]{8,64}$/;
// http:// only for the office network (private addresses, single-word or .local names).
function checkOdAddress(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return ''; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) return '';
  const h = u.hostname;
  const local = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(h) || /^[a-z0-9-]+(\.local)?$/i.test(h);
  if (u.protocol === 'http:' && !local) return '';
  const s = u.toString().replace(/\/+$/, '');
  return s.length <= 200 && /^[\x21-\x7e]+$/.test(s) ? s : '';
}

// The setup wizard's steps after the owner account (Ryan 2026-11-29: each can be skipped).
const WIZARD_STEPS = ['practice', 'opendental', 'modules', 'staff', 'https'];

const { renameModules } = require('./rename');
const KNOWN_MODULES = {
  daysheet: { name: 'Dental Daysheet', port: 3101 },
  finder: { name: 'Treatment Finder', port: 3102 },
  planner: { name: 'Treatment Planner', port: 3103 }, // was voice, Voice Charting (Ryan, 2026-12-12)
  notes: { name: 'Smart Notes', port: 3109, opendental: 'write' }, // #398, issue #3
  numbers: { name: 'Practice Numbers', port: 3104 },
  lab: { name: 'Lab Tracker', port: 3105 },
  supply: { name: 'Supply Room', port: 3106, opendental: 'none' },
  tasks: { name: 'Office Tasks', port: 3107, opendental: 'none' }, // id was maintenance (Ryan, #56/#102)
  insurance: { name: 'Insurance', port: 3108, opendental: 'write' }, // TDC-Office-Plan #193
  hr: { name: 'HR', port: 3111, opendental: 'none' }, // #559: starts off; off for people unless given
};
const { newSecret } = require('./sign');
// Modules nobody but owners opens until they're given it in People (#559: HR holds staff records).
const OPT_IN_MODULES = ['hr'];
const { AppTiles } = require('./apptiles');
const H = require('./http-util');
const P = require('./pages');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const STATIC_TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const BACKGROUND_PATHS = new Set(['/api/session', '/api/nav', '/api/me', '/api/tiles', '/api/counts']);
const SETTINGS_ROLES = ['owner', 'admin'];
const LINK_ICONS = { supply: 'box', tasks: 'checklist' }; // shared icon names; Office Tasks: checklist (DESIGN.md, #64)

function createApp(opts) {
  const {
    dataDir, tls = false, trustProxy = false, publicUrl = '', setupCode = '',
    version = '0.0.0', log = (line) => process.stdout.write(line + '\n'), now, moduleProbe = null, claudeFetch = undefined, releaseFetch = undefined, officeCaFile = '', certsDir = '', modulesDir = '', selfUpdateDir = '', certInfo = () => ({ kind: 'Unknown', validTo: null }),
  } = opts;

  const users = new Users(path.join(dataDir, 'users.json'));
  // TDC_STAGE is retired (CONTRACT §1, 2026-11-30): the Dashboard always runs as
  // the office install. Module addresses on the internet still need https (config.js).
  const stage = 'live';
  const config = new Config(path.join(dataDir, 'config.json'));
  const invites = new Invites(config, opts.now);
  const keyModels = new AIM.KeyModels({ ...(claudeFetch ? { fetchImpl: claudeFetch } : {}), ...(now ? { now } : {}) }); // #580
  const sessions = new Sessions({ file: path.join(dataDir, 'sessions.json'), ...(now ? { now } : {}) });
  const limitUser = new Limiter({ max: 5, windowMs: 15 * 60000, blockMs: 15 * 60000, ...(now ? { now } : {}) });
  const limitIp = new Limiter({ max: 20, windowMs: 15 * 60000, blockMs: 15 * 60000, ...(now ? { now } : {}) });
  const directory = new ModuleDirectory(config);
  const appTiles = new AppTiles(config);
  const branding = new Branding(dataDir); // the practice's own logo (#12)
  const history = new History(path.join(dataDir, 'settings-history.jsonl'), now ? { now } : {});
  // Providers and their colours (Settings → Providers, CONTRACT §8, #87).
  const providerList = () => effectiveProviders({
    fromGateway: shared ? shared.providers() : null,
    manual: config.data.manualProviders,
    chosen: config.data.providerColours,
  });
  const officeHeaderNow = () => config.officeHeader(now ? now() : Date.now(), provPart(providerList()));
  setOfficeSource(officeHeaderNow);
  // CONTRACT §8: with a shared folder, the Dashboard writes each module's settings
  // file itself (secrets never shown). Without one (laptops, Hostinger), the old
  // copy-into-.env flow stays.
  const shared = modulesDir ? new ModuleFiles(modulesDir) : null;
  // Voice Charting is now Treatment Planner (`voice` → `planner`, Ryan 2026-12-12): move what was saved.
  renameModules({ config, users, modulesDir, log: (l) => console.log(l) });
  // #273: AI and web page service keys, kept where only the Dashboard sees them.
  const conns = shared ? new Connections(path.join(dataDir, 'connections.env'), { sharedDir: shared.dir }) : null;
  const startedAt = new Date().toISOString();
  const backupGatewayWaitMs = opts.backupGatewayWaitMs || 30000;
  // Status and Backup pages: '' when the last backup is fine, else why it's due (#77).
  // PLAN "Seven improvements" 7 (#40): warn when there's no backup or it's over 7 days old.
  // Only the date is kept (config.data.lastBackup), never the file or its passphrase.
  const BACKUP_DAYS = 7;
  const backupAge = () => {
    const last = config.data.lastBackup;
    if (!last) return null;
    return Math.floor(((now ? now() : Date.now()) - Date.parse(last.at)) / 86400000);
  };
  const backupStale = () => { const d = backupAge(); return d === null || d > BACKUP_DAYS; };
  const backupAgo = () => { const d = backupAge(); return d === null ? '' : d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
  const backupReminder = () => {
    const last = config.data.lastBackup;
    if (!last) return 'No settings backup yet.';
    if (backupStale()) return `The last settings backup was ${backupAgo()}.`;
    const changed = history.recent(1000).some((e) => e.time >= last.at && ['staff', 'connections', 'modules', 'links'].includes(e.area));
    return changed ? 'Staff, keys or modules changed since the last settings backup.' : '';
  };

  // CONTRACT §8 (#70): keys are changed only after the password is typed again.
  // Returns an error message, or '' when the password is right.
  async function passwordAgain(me, f) {
    const blocked = limitUser.blockedFor(`user:${me.username}`);
    if (blocked) return `Too many wrong passwords. Please wait ${Math.ceil(blocked / 60000)} minutes.`;
    if (!(await users.checkPassword(me.username, String(f.password || '')))) {
      limitUser.fail(`user:${me.username}`);
      return 'Your password was wrong, so nothing was saved.';
    }
    limitUser.reset(`user:${me.username}`);
    return '';
  }
  // Open Dental keys into the gateway's drop box; the Dashboard keeps no copy.
  // #39 / PLAN "Seven improvements" 2: a suite module can be switched on only once it
  // exists on this server (its /health answers). One that's already on is never greyed
  // out. 30 s cache; tests pass `moduleProbe` instead.
  const readyCache = new Map();
  async function moduleReady(id) {
    const k = KNOWN_MODULES[id];
    if (!k) return true;
    if (moduleProbe) return !!(await moduleProbe(id));
    const t = Date.now();
    const c = readyCache.get(id);
    if (c && t - c.at < 30000) return c.ok;
    const m = config.data.modules.find((x) => x.id === id);
    const ok = !!(await health({ id, baseUrl: m?.baseUrl || `http://127.0.0.1:${k.port}` }, 1500));
    readyCache.set(id, { at: t, ok });
    return ok;
  }
  const readyMap = async () => Object.fromEntries(await Promise.all(Object.keys(KNOWN_MODULES).map(async (id) => [id, await moduleReady(id)])));
  const comingSoon = (id) => `${KNOWN_MODULES[id].name} is coming soon: it isn't installed on this server yet.`;

  // Is the gateway on the demo Open Dental now (or was it just told to use it)?
  const onDemo = () => !!(shared && (shared.gatewayStatus()?.demo || config.data.odMode === 'demo'));
  function dropOdKeys(f) {
    const dev = String(f.developerKey || '').trim();
    const cust = String(f.customerKey || '').trim();
    if (!OD_KEY_RE.test(dev) || !OD_KEY_RE.test(cust)) return 'Paste both Open Dental keys: letters and numbers only, no spaces.';
    const values = { OD_DEVELOPER_KEY: dev, OD_CUSTOMER_KEY: cust };
    // Leaving the demo: the keys must go with the office's own address, never the demo's.
    if (onDemo()) {
      if (!config.data.odAddress) return 'The gateway is using the demo database now. Enter your Open Dental\'s address too, then the keys.';
      values.OD_BASE_URL = config.data.odAddress;
    }
    shared.dropMerge('opendental.env', values);
    config.setOdMode('real');
    askRecheck();
    return '';
  }
  // CONTRACT §8 (#145): the demo is the address alone, no keys. Replaces anything
  // still waiting, so no real key is left in the drop box.
  function useDemo() {
    shared.drop('opendental.env', `OD_BASE_URL=${DEMO_OD_URL}\n`);
    shared.drop('test-now', '');
    config.setOdMode('demo');
    askRecheck();
  }
  // CONTRACT §8 (#52): every module that's on re-checks demo/real and clears its cache.
  function askRecheck() {
    const ids = shared.askRecheck(config.data.modules);
    config.setRecheck({ at: new Date(now ? now() : Date.now()).toISOString(), ids });
  }
  // What Connections shows for 10 minutes after a switch: each module ✓ once it has re-checked.
  function recheckState() {
    const r = config.data.recheck;
    if (!shared || !r || !Array.isArray(r.ids) || !r.ids.length) return null;
    if ((now ? now() : Date.now()) - Date.parse(r.at) > 10 * 60000) return null;
    return { at: r.at, modules: shared.rechecks(r.ids).map((x) => ({ ...x, name: (config.data.modules.find((m) => m.id === x.id) || {}).name || x.id })) };
  }
  // The Open Dental API Service address (#70): not secret, so it's kept and shown,
  // but it decides where the gateway sends its keys, so it needs the password too.
  function dropOdAddress(raw) {
    const url = checkOdAddress(raw);
    if (!url) return 'Enter the Open Dental API address, like http://192.168.1.201:30223/api/v1 (http only on the office network).';
    if (url.replace(/\/+$/, '') === DEMO_OD_URL) return 'That\'s the demo database\'s address. Use "Try it with the demo database" instead.';
    shared.dropMerge('opendental.env', { OD_BASE_URL: url });
    askRecheck();
    config.setOdAddress(url);
    return '';
  }
  // DESIGN.md §5: every module the office has or could have, in the office's order (Home not included).
  const orderIds = () => config.moduleOrder([...new Set([...Object.keys(KNOWN_MODULES), ...config.data.modules.filter((m) => !m.builtIn).map((m) => m.id), ...config.data.links.map((l) => l.id)])]);
  const orderName = (id) => config.data.modules.find((m) => m.id === id)?.name || KNOWN_MODULES[id]?.name || config.link(id)?.name || id;

  // The parts the Updates page can control: the Dashboard itself (when runner.js
  // started it), and in the one-file install the gateway and each module.
  const updateParts = () => {
    const list = [];
    if (selfUpdateDir) list.push({ id: 'dashboard', name: 'Dental Dashboard', dir: selfUpdateDir, mod: null });
    if (shared) {
      list.push({ id: 'gateway', name: 'Gateway', dir: path.join(shared.dir, 'gateway'), mod: null });
      // The speech service (services/speech, 2026-12-12): shown once the install has made its folder.
      if (fs.existsSync(path.join(shared.dir, 'speech'))) list.push({ id: 'speech', name: 'Speech service (office mic)', dir: path.join(shared.dir, 'speech'), mod: null });
      for (const m of config.data.modules) list.push({ id: m.id, name: m.name, dir: path.join(shared.dir, m.id), mod: m });
    }
    return list;
  };
  // Settings → Updates (#55): what each part runs, the newest release, and whether "Update all"
  // would update it (newer, not pinned, not held by the install file, switched on, not busy).
  const releases = new Releases({ ...(releaseFetch ? { fetchImpl: releaseFetch } : {}), ...(now ? { now } : {}) });
  async function updateState() {
    return Promise.all(updateParts().map(async (u) => {
      const control = updates.readControl(u.dir);
      const ver = updates.readVersion(u.dir);
      const on = !u.mod || u.mod.enabled !== false;
      const h = u.mod && on ? await health(u.mod) : null;
      const running = ver?.running || (u.id === 'dashboard' ? version : h?.version) || '';
      const latest = on ? await releases.latest(u.id) : null;
      const byYaml = /^off \(AUTO_UPDATE=off/.test(ver?.result || '');
      const available = !!(latest && running && compareVersions(latest, running) > 0);
      const reporting = !!ver || u.id === 'dashboard';
      return {
        ...u, control, version: ver, health: h, running, latest, available, byYaml, unknown: on && !latest,
        eligible: available && on && reporting && !control.pin && !byYaml && !control.request,
      };
    }));
  }
  // The Dashboard updates last, so the page stays up while the others restart: it's asked once
  // every other part has answered, or after 5 minutes at the most.
  function advanceUpdateAll() {
    const ua = config.data.updateAll;
    if (!ua || ua.dashboard !== 'waiting' || !selfUpdateDir) return;
    const t = now ? now() : Date.now();
    const others = updateParts().filter((u) => u.id !== 'dashboard' && ua.ids.includes(u.id));
    const answered = (u) => {
      const v = updates.readVersion(u.dir);
      return !updates.readControl(u.dir).request && v && v.lastCheck && Date.parse(v.lastCheck) >= Date.parse(ua.at);
    };
    if (others.every(answered) || t - Date.parse(ua.at) > 5 * 60 * 1000) {
      updates.writeControl(selfUpdateDir, { request: 'update-now' });
      config.setUpdateAll({ ...ua, dashboard: 'asked' });
    }
  }
  if (selfUpdateDir) { const tm = setInterval(() => { try { advanceUpdateAll(); } catch { /* next time */ } }, 15000); if (tm.unref) tm.unref(); }
  // Progress of the last Update all, for 30 minutes after it started.
  function updateAllProgress() {
    const ua = config.data.updateAll;
    const t = now ? now() : Date.now();
    if (!ua || t - Date.parse(ua.at) > 30 * 60 * 1000) return null;
    const byId = Object.fromEntries(updateParts().map((u) => [u.id, u]));
    const rows = [...ua.ids.filter((id) => id !== 'dashboard'), ...ua.ids.filter((id) => id === 'dashboard')].filter((id) => byId[id]).map((id) => {
      const u = byId[id];
      const c = updates.readControl(u.dir);
      const v = updates.readVersion(u.dir);
      const fresh = v && v.lastCheck && Date.parse(v.lastCheck) >= Date.parse(ua.at);
      let state = 'working';
      if (id === 'dashboard' && ua.dashboard === 'waiting') state = 'waiting';
      else if (!c.request && fresh) {
        const r = v.result || '';
        state = /^updated:/.test(r) ? 'done' : /^rolled-back/.test(r) ? 'rolled-back' : r === 'current' ? 'current' : /^pinned/.test(r) ? 'held' : 'failed';
      } else if (id === 'dashboard' && ua.dashboard === 'asked' && compareVersions(version, ua.from?.dashboard || version) > 0) state = 'done';
      return { id, name: u.name, state, version: v?.running || (id === 'dashboard' ? version : '') };
    });
    return { at: ua.at, by: ua.by, rows };
  }

  // CONTRACT §4/§8 (#273): what a module uses (its manifest, plus what we know it needs)
  // and whether it uses Open Dental (unknown counts as yes, so patient-data rules apply).
  const infoOf = (id) => {
    const man = directory.cache.get(id)?.manifest;
    const uses = [...new Set([...(DEFAULT_USES[id] || []), ...(man?.uses || [])])];
    return { uses, opendental: man?.opendental || KNOWN_MODULES[id]?.opendental || 'read' };
  };
  let connGiven = {};
  // What Settings → Connections shows for AI and web page services. Never a key.
  const connView = () => {
    if (!conns) return { services: [], groups: {} };
    const tests = config.data.connTests || {};
    const baa = conns.baa();
    const nameOf = (id) => KNOWN_MODULES[id]?.name || config.data.modules.find((m) => m.id === id)?.name || id;
    const services = Object.entries(CONN).map(([id, v]) => ({
      id, group: v.group, name: v.name, short: v.short, hint: v.hint, where: v.where, note: v.note || '', zone: !!v.zoneEnv,
      keyLabel: v.keyLabel || 'API key', zoneLabel: v.zoneLabel || '', zoneHint: v.zoneHint || '', zoneSecret: !!v.zoneSecret, noTest: !!v.noTest,
      set: conns.has(id), baa: baa.has(id), test: tests[id] || null,
      givenTo: Object.entries(connGiven).filter(([, ids]) => ids.includes(id)).map(([m]) => nameOf(m)),
    }));
    const groups = {};
    for (const [gid, g] of Object.entries(CONN_GROUPS)) {
      const users = [...new Set([...config.data.modules.map((m) => m.id), ...Object.keys(DEFAULT_USES)])]
        .filter((id) => infoOf(id).uses.includes(gid)).map(nameOf);
      groups[gid] = { ids: g.ids, order: conns.order(gid), users };
    }
    return { services, groups };
  };
  // The office mic's speech service (CONTRACT §1, 127.0.0.1:3110, no keys, no patient data). null when it
  // doesn't answer. Only Settings → Dictation uses it (/health, /model, /test); audio never goes here.
  const speechUrl = String(opts.speechUrl || process.env.SPEECH_URL || 'http://127.0.0.1:3110').replace(/\/+$/, '');
  async function speechCall(method, p, body, timeoutMs = 4000) {
    try {
      const r = await fetch(speechUrl + p, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
      const j = await r.json().catch(() => null);
      if (!j) return null;
      return r.ok || r.status === 202 ? j : { error: j.error || `answered ${r.status}` };
    } catch { return null; }
  }
  // people.json for HR Portal (CONTRACT #578, Ryan OK 2026-12-23): who has a login, only while HR is on.
  // Never hashes, PINs, pay or provider numbers. HR never decides access from it (signed headers do).
  const writePeople = () => {
    if (!shared) return;
    const file = path.join(shared.dir, 'hr', 'people.json');
    const hr = config.data.modules.find((m) => m.id === 'hr' && !m.builtIn);
    if (!hr || hr.enabled === false) { try { fs.unlinkSync(file); } catch { /* none */ } return; }
    const people = users.list().map((u) => ({
      login: u.username, name: u.name, roles: u.roles, on: !u.disabled && !u.archived, hr: u.roles.includes('owner') || (Array.isArray(u.modules) && u.modules.includes('hr')), works: u.kind || '',
      ...(u.ref ? { ref: u.ref } : {}), ...(u.pending ? { asking: true } : {}),
    }));
    const body = `${JSON.stringify({ people, invite: '/settings/staff/invite', add: '/settings/staff/add-person' }, null, 2)}\n`;
    try { if (fs.readFileSync(file, 'utf8') === body) return; } catch { /* new */ }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body, { mode: 0o640 });
    fs.renameSync(tmp, file);
  };
  const syncShared = () => {
    if (!shared) return;
    shared.sync(config.data.modules);
    try { writePeople(); } catch (e) { log(JSON.stringify({ time: new Date().toISOString(), event: 'people-json-error', error: e.code || 'error' })); }
    connGiven = conns.sync(shared, config.data.modules, infoOf);
    officeShared.sync(shared, config.data.modules, config, infoOf); // CONTRACT §8 shared office settings, FLEX_URL
  };
  directory.onChange = () => { try { syncShared(); } catch { /* logged at start */ } };
  if (conns) {
    try {
      if (conns.migrate(shared) && config.data.claudeTest) config.setConnTest('claude', config.data.claudeTest);
    } catch { /* the folder error is logged just below */ }
  }
  try { syncShared(); } catch (e) { log(JSON.stringify({ time: new Date().toISOString(), event: 'modules-folder-error', error: e.code || 'error' })); }
  // Tooth numbers follow Open Dental (#436): the gateway rewrites office.json hourly; check every 5 minutes.
  if (shared) setInterval(() => { try { syncShared(); } catch { /* logged at start */ } }, 5 * 60000).unref();
  // Ryan 2026-12-24: follow Anthropic's newest model of each family. The key's model list is free and cached
  // 30 minutes; when a family's newest model changes, every module gets it on the next write.
  const refreshAi = async () => {
    if (!conns) return null;
    const ids = await keyModels.get(conns.key('claude'));
    if (!ids) return null;
    const next = Object.fromEntries(AIM.FAMILIES.map((f) => [f.id, AIM.newest(f.id, ids)]).filter(([, v]) => v));
    const before = config.aiModelId();
    if (JSON.stringify(next) !== JSON.stringify(config.aiResolved())) {
      config.data.aiResolved = next; config.save();
      if (config.aiModelId() !== before) { history.add('system', 'connections', `Claude model moved to ${AIM.nameOf(config.aiModelId())}, the newest ${AIM.nameOf(config.aiModelId()).split(' ')[0]}.`); syncShared(); }
    }
    return ids;
  };
  if (shared) { setTimeout(() => refreshAi().catch(() => {}), 2000).unref(); setInterval(() => refreshAi().catch(() => {}), 5 * 60000).unref(); }

  // First-run setup code: from SETUP_CODE, or made up and saved to a file.
  const setupCodeFile = path.join(dataDir, 'SETUP-CODE.txt');
  function currentSetupCode() {
    if (setupCode) return setupCode;
    try { return fs.readFileSync(setupCodeFile, 'utf8').trim(); } catch { /* make one */ }
    const code = crypto.randomBytes(6).toString('hex');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(setupCodeFile, code + '\n', { mode: 0o600 });
    return code;
  }
  if (users.count() === 0 && !setupCode) currentSetupCode();

  const isHttps = (req) => tls || (trustProxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
  const ownOrigin = (req) => (publicUrl ? new URL(publicUrl).origin : `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`);
  const clientIp = (req) => {
    if (trustProxy && req.headers['x-forwarded-for']) {
      const parts = String(req.headers['x-forwarded-for']).split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
    return req.socket.remoteAddress || 'unknown';
  };

  // CONTRACT §3: for anything other than GET/HEAD, Origin must be this site.
  function originOk(req) {
    const want = ownOrigin(req);
    const origin = req.headers.origin;
    if (origin) return origin === want;
    const ref = req.headers.referer;
    if (ref) { try { return new URL(ref).origin === want; } catch { return false; } }
    return false;
  }

  // Shared files. CSS and JS must re-check on every load (with an ETag, so an
  // unchanged file is a tiny 304), otherwise after an update a browser or
  // Hostinger's cache can mix a new shell.js with an old tdc.css for minutes.
  const fileCache = new Map(); // path → { mtime, buf, etag }
  function staticFile(req, res, dir, name) {
    if (!/^[A-Za-z0-9._-]+$/.test(name) || name.startsWith('.')) return false;
    const file = path.join(PUBLIC_DIR, dir, name);
    let st;
    try { st = fs.statSync(file); } catch { return false; }
    if (!st.isFile()) return false;
    let c = fileCache.get(file);
    if (!c || c.mtime !== st.mtimeMs) {
      const buf = fs.readFileSync(file);
      c = { mtime: st.mtimeMs, buf, etag: `"${crypto.createHash('sha256').update(buf).digest('base64url').slice(0, 22)}"` };
      fileCache.set(file, c);
    }
    const ext = path.extname(name);
    res.setHeader('Content-Type', STATIC_TYPES[ext] || 'application/octet-stream');
    res.setHeader('ETag', c.etag);
    res.setHeader('Cache-Control', ext === '.woff2' ? 'public, max-age=604800' : (ext === '.css' || ext === '.js' || LOGO_FILES[name]) ? 'no-cache' : 'public, max-age=3600');
    if (req.headers['if-none-match'] === c.etag) { res.statusCode = 304; res.end(); return true; }
    res.statusCode = 200;
    res.end(req.method === 'HEAD' ? undefined : c.buf);
    return true;
  }

  // Logo and icon files: the practice's own upload when there is one (#12),
  // otherwise the built-in TDC file. Always re-checked (ETag), so a new logo
  // shows at once.
  function logoFile(req, res, name) {
    const c = branding.resolve(name);
    if (!c) return staticFile(req, res, 'shared', name);
    res.setHeader('Content-Type', c.type);
    res.setHeader('ETag', c.etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === c.etag) { res.statusCode = 304; res.end(); return true; }
    res.statusCode = 200;
    res.end(req.method === 'HEAD' ? undefined : c.buf);
    return true;
  }

  // The home-screen app manifest, named after the practice.
  function manifest(req, res) {
    const name = String(config.data.practiceName || '').trim();
    const body = JSON.stringify({
      name: name ? `Office — ${name}` : 'Dental Office Suite',
      short_name: 'Office',
      start_url: '/', scope: '/', display: 'standalone',
      background_color: '#F4F4EF', theme_color: '#23333D',
      icons: [
        { src: '/shared/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/shared/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    }, null, 2);
    res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  }

  // The office certificate's download address, for the QR code: the address this
  // page was opened with. `local` when that's this server only (an iPad can't reach it).
  function officeCaLink(req) {
    const host = String(req.headers.host || '');
    if (!/^([a-z0-9.-]+|\[[0-9a-f:]+\])(:\d{1,5})?$/i.test(host)) return { url: '', local: false };
    const name = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
    const local = name === 'localhost' || name === '::1' || name.startsWith('127.');
    return { url: `https://${host}/office-ca.crt`, local };
  }

  // Who is this? → { session, user, state: 'ok' | 'locked' | 'out' }
  function auth(req) {
    const id = H.parseCookies(req.headers.cookie)[H.COOKIE];
    const session = id ? sessions.get(id) : null;
    if (!session) return { state: 'out' };
    const user = users.get(session.username);
    if (!user || user.disabled) { sessions.destroy(session.id); return { state: 'out' }; }
    const state = sessions.check(session, config.policyFor(user));
    if (state === 'expired') return { state: 'out' };
    // Owner unlock (#441) travels with the person to the module headers; a copy, never saved.
    return { session, user: { ...user, unlockedUntil: session.unlockedUntil || 0 }, state };
  }

  const isSettingsUser = (user) => user.roles.some((r) => SETTINGS_ROLES.includes(r));
  // Which modules a person can open (CONTRACT "Users and module access", #210; Ryan 2026-12-17). A person with
  // apps chosen in Settings → People opens just those; anyone else keeps the role rules. Owners open everything
  // their role allows, so nobody can lock the office out.
  const opens = (user, id, roles) => {
    if (user.roles.includes('owner')) return canSee(user.roles, roles);
    if (Array.isArray(user.modules)) return user.modules.includes(id);
    return !OPT_IN_MODULES.includes(id) && canSee(user.roles, roles); // HR: only when given (#559)
  };
  // Calm home (2026-12-12): a tile shows to a person when it isn't hidden for everyone, the
  // module allows their role, and Settings → Home tiles gives it to one of their roles
  // (no entry = the module's own roles; an empty list = nobody).
  const tileFor = (key, modRoles, user) => {
    const roles = user.roles;
    if (config.data.hiddenTiles.includes(key) || !canSee(roles, modRoles) || !opens(user, key.split('/')[0], null)) return false;
    const pick = config.data.tileRoles[key];
    return !pick || pick.some((r) => roles.includes(r));
  };

  function errorOut(req, res, a, status, title, text) {
    if (H.isNavigation(req)) H.send(res, status, P.errorPage({ status, title, text, loggedIn: a && a.state === 'ok' }));
    else H.json(res, status, { error: text });
  }

  function flashOf(session) {
    const f = session && session.flash;
    if (session) session.flash = null;
    return f;
  }
  function flashAndGo(res, session, kind, text, where) {
    session.flash = { kind, text };
    H.redirect(res, where);
  }

  function startSession(res, user, oldId) {
    if (oldId) sessions.destroyToken(oldId);
    const s = sessions.create(user.username);
    res.setHeader('Set-Cookie', H.sessionCookie(s.token));
    return s;
  }

  // ---------- Module views, filtered by role ----------

  // The modules and apps a person can be given in Settings → People (#210), with the roles each allows.
  async function appsForPeople() {
    const all = await directory.all();
    const mods = all.filter((e) => !e.mod.builtIn && e.mod.enabled !== false).map((e) => ({ id: e.mod.id, name: e.mod.name || e.manifest?.name || e.mod.id, roles: e.manifest?.roles || [], optIn: OPT_IN_MODULES.includes(e.mod.id) }));
    const links = config.activeLinks().filter((l) => l.url).map((l) => ({ id: l.id, name: l.name, roles: l.roles || [] }));
    return [...mods, ...links.filter((l) => !mods.some((m) => m.id === l.id))];
  }

  async function visibleModules(user) {
    const all = await directory.all();
    return all.map((e) => ({
      mod: e.mod, manifest: e.manifest, error: e.error,
      visible: e.manifest ? opens(user, e.mod.id, e.manifest.roles) : true,
    })).filter((e) => e.visible);
  }

  async function navFor(user) {
    const mods = await visibleModules(user);
    return {
      modules: mods.filter((e) => e.manifest).map((e) => ({
        id: e.mod.id, name: e.manifest.name, icon: e.manifest.icon,
        href: e.manifest.nav[0]?.href || `/m/${e.mod.id}/`, nav: e.manifest.nav, up: !e.error,
        // CONTRACT §4 patients (2026-12-22): the patient menu and Go to's patient search.
        ...(e.manifest.patients ? { patients: e.manifest.patients } : {}),
      })),
      // Standalone apps (DESIGN.md: Supply Room, Office Tasks).
      // id doubles as the accent name, so cards and menus get each app's colour.
      // Flex (CONTRACT §8, #358): an outside app in the module bar (last), Go to and Switch to…, in a
      // new tab, when its address is set (Ryan, 2026-12-16: "flex as a web app in the navigation bar").
      links: [...config.activeLinks().filter((l) => l.url).map((l) => ({ id: l.id, name: l.name, url: l.url, icon: LINK_ICONS[l.id] || l.icon })), ...(config.flexUrl() ? [{ id: 'flex', name: 'Flex', url: config.flexUrl(), icon: 'flex' }] : [])],
      settings: isSettingsUser(user),
      // DESIGN.md §5: the office's module order; a module's Alt number is its place here (Home 1).
      order: ['dashboard', ...orderIds(), ...(config.flexUrl() ? ['flex'] : [])],
      canLock: !!user.pinHash,
      // Owner numbers shown right now (#441): the initials menu offers Lock owner numbers.
      ownerUnlocked: user.roles.includes('owner') && user.unlockedUntil > Date.now(),
      width: config.pageWidth(), // DESIGN.md §5 Page width: shell.js applies it on every suite page
      practice: String(config.data.practiceName || '').trim() || 'Dental Office Suite', // #40: neutral until set
      practiceLogo: branding.custom(), // the header shows it in the middle (Ryan, 2026-12-14)
      // CONTRACT §6: the shared header shows a Demo data badge on every page.
      demo: !!(shared && shared.gatewayStatus()?.demo),
    };
  }

  // DESIGN.md §5 module bar (#289): the number on another module's pill, from its red or amber
  // tile (the same tiles as the home page). One per module; cached a minute per person and tile.
  const countCache = new Map();
  async function countsFor(user) {
    const t0 = now ? now() : Date.now();
    const one = async (key, fetchIt) => {
      const hit = countCache.get(key);
      if (hit && t0 - hit.at < 60000) return hit.tile;
      let tile = null;
      try { const r = await fetchIt(); tile = r && r.ok ? r.tile : null; } catch { tile = null; }
      countCache.set(key, { at: t0, tile });
      if (countCache.size > 2000) countCache.delete(countCache.keys().next().value);
      return tile;
    };
    const jobs = [];
    for (const e of await visibleModules(user)) {
      if (!e.manifest || e.error) continue;
      for (const t of e.manifest.tiles) {
        if (!tileFor(`${e.mod.id}/${t.id}`, t.roles, user)) continue;
        jobs.push(one(`${user.username}:${e.mod.id}/${t.id}`, () => directory.tile(e.mod, t, user)).then((tile) => [e.mod.id, tile]));
      }
    }
    for (const l of config.activeLinks()) {
      if (!l.url || !l.token || !opens(user, l.id, l.roles)) continue;
      for (const d of appTiles.defs(l.id)) {
        if (!tileFor(`${l.id}/${d.id}`, null, user)) continue;
        jobs.push(one(`app:${l.id}/${d.id}`, () => appTiles.tile(l.id, d.id)).then((tile) => [l.id, tile]));
      }
    }
    const rank = { alert: 2, warn: 1 };
    const out = {};
    for (const [id, tile] of await Promise.all(jobs)) {
      if (!tile || !rank[tile.status] || !String(tile.value || '').trim()) continue;
      if (!out[id] || rank[tile.status] > rank[out[id].status]) out[id] = { value: String(tile.value).slice(0, 8), status: tile.status };
    }
    return out;
  }

  async function tilesFor(user) {
    const mods = await visibleModules(user);
    const tiles = [];
    for (const e of mods) {
      if (!e.manifest) {
        tiles.push({ module: e.mod.id, moduleName: e.mod.name, icon: 'home', id: null, title: e.mod.name, down: true });
        continue;
      }
      for (const t of e.manifest.tiles) {
        if (!tileFor(`${e.mod.id}/${t.id}`, t.roles, user)) continue;
        tiles.push({
          module: e.mod.id, moduleName: e.manifest.name, icon: e.manifest.icon, id: t.id, title: t.title, key: `${e.mod.id}/${t.id}`, headline: t.headline,
          refreshSeconds: t.refreshSeconds, url: `/api/tiles/${e.mod.id}/${t.id}`, down: !!e.error,
        });
      }
    }
    // CONTRACT §5b: standalone apps, for the roles chosen in Settings → Other apps.
    for (const l of config.activeLinks()) {
      if (!l.url || !l.token || !opens(user, l.id, l.roles)) continue;
      for (const d of appTiles.defs(l.id)) {
        if (!tileFor(`${l.id}/${d.id}`, null, user)) continue;
        tiles.push({
          module: l.id, moduleName: l.name, icon: LINK_ICONS[l.id] || l.icon, id: d.id, title: d.title, key: `${l.id}/${d.id}`,
          refreshSeconds: 120, url: `/api/apptiles/${l.id}/${d.id}`, app: true,
        });
      }
    }
    // Calm home (Ryan, 2026-12-13): one lab tile. When the Lab module shows a tile here, the
    // Daysheet's "Lab cases due" tile steps aside (same cases, two places).
    if (tiles.some((t) => t.module === 'lab' && !t.down)) return tiles.filter((t) => t.key !== 'daysheet/lab-due');
    return tiles;
  }

  // ---------- Request handler ----------

  async function handle(req, res) {
    H.securityHeaders(res, { https: isHttps(req) });
    let pathname;
    try { pathname = new URL(req.url, 'http://x').pathname; } catch { H.send(res, 400, 'Bad request', 'text/plain'); return; }
    const method = req.method;

    if (pathname === '/health' && (method === 'GET' || method === 'HEAD')) {
      H.json(res, 200, { ok: true, version, contract: 1 }); return;
    }
    // The office's own certificate authority (OFFICE_CERT=on), for staff to trust
    // once on each device (TDC-Office-Installer INSTALL.md, "Trust the office certificate on each device"). It's a public certificate, no login.
    if (officeCaFile && pathname === '/office-ca.crt' && (method === 'GET' || method === 'HEAD')) {
      let pemText;
      try { pemText = fs.readFileSync(officeCaFile); } catch { H.send(res, 404, 'Not found', 'text/plain'); return; }
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="Office-CA.crt"',
        'Cache-Control': 'no-cache',
        'Content-Length': pemText.length,
      });
      res.end(method === 'HEAD' ? undefined : pemText);
      return;
    }
    if (method === 'GET' || method === 'HEAD') {
      let m;
      if ((m = pathname.match(/^\/shared\/([^/]+)$/)) && LOGO_FILES[m[1]] && logoFile(req, res, m[1])) return;
      if (pathname === '/shared/manifest.webmanifest' && manifest(req, res)) return;
      if ((m = pathname.match(/^\/shared\/([^/]+)$/)) && staticFile(req, res, 'shared', m[1])) return;
      if ((m = pathname.match(/^\/shared\/fonts\/([^/]+)$/)) && staticFile(req, res, path.join('shared', 'fonts'), m[1])) return;
      if ((m = pathname.match(/^\/js\/([^/]+)$/)) && staticFile(req, res, 'js', m[1])) return;
      if (pathname === '/favicon.ico' && logoFile(req, res, 'icon-64.png')) return;
      // Home-screen app icon and manifest (DESIGN.md §10). Browsers ask for these at the site root.
      if (pathname === '/apple-touch-icon.png' && logoFile(req, res, 'apple-touch-icon.png')) return;
      if (pathname === '/manifest.webmanifest' && manifest(req, res)) return;
      if (pathname === '/robots.txt') { H.send(res, 200, 'User-agent: *\nDisallow: /\n', 'text/plain'); return; }
    }
    if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      H.send(res, 405, 'Method not allowed', 'text/plain'); return;
    }
    if (method !== 'GET' && method !== 'HEAD' && !originOk(req)) {
      req.resume();
      errorOut(req, res, null, 403, 'Blocked', 'This request did not come from the Office Dashboard page, so it was blocked.');
      return;
    }

    // First run: nothing works until the owner account exists.
    if (users.count() === 0) {
      if (pathname === '/setup') { await setupRoute(req, res); return; }
      if (pathname === '/setup/restore' && method === 'POST') { await restoreRoute(req, res); return; }
      if (H.isNavigation(req)) H.redirect(res, '/setup', 302);
      else H.json(res, 503, { error: 'Setup needed' });
      return;
    }
    if (pathname === '/setup') { H.redirect(res, '/login', 302); return; }

    if (pathname.startsWith('/join/')) { await joinRoute(req, res, pathname); return; }
    if (pathname === '/login') { await loginRoute(req, res); return; }
    if (pathname === '/logout' && method === 'POST') {
      const a = auth(req);
      if (a.session) sessions.destroy(a.session.id);
      res.setHeader('Set-Cookie', H.sessionCookie('', { clear: true }));
      H.redirect(res, '/login');
      return;
    }

    const a = auth(req);
    req.tdcUser = a.user ? a.user.username : '-';

    if (pathname === '/api/session') { H.json(res, 200, { state: a.state }); return; }
    // Owner unlock (CONTRACT §3, #441; Ryan 2026-12-17: his login password, 15 minutes, owner logins only).
    // Lock owner numbers (DESIGN §5 Show owner numbers, #441): hides them again without locking the screen.
    if (pathname === '/auth/relock') {
      if (method !== 'POST') { H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
      const f = await H.readForm(req);
      if (a.state === 'ok') sessions.ownerUnlock(a.session, -Date.now());
      H.redirect(res, H.safeNext(f.next), 303);
      return;
    }
    if (pathname === '/auth/unlock') {
      if (method !== 'POST') { H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
      if (a.state !== 'ok') { req.resume(); H.json(res, 401, { ok: false, error: 'Please sign in again.' }); return; }
      if (!a.user.roles.includes('owner')) { req.resume(); H.json(res, 403, { ok: false, error: 'Only an owner can show owner numbers.' }); return; }
      const f = await H.readForm(req);
      const err = await passwordAgain(a.user, f);
      if (err) { H.json(res, 400, { ok: false, error: err.replace(', so nothing was saved', '') }); return; }
      sessions.ownerUnlock(a.session, OWNER_UNLOCK_MS);
      H.json(res, 200, { ok: true, until: Math.floor((Date.now() + OWNER_UNLOCK_MS) / 1000) });
      return;
    }
    if (pathname === '/lock' || pathname === '/unlock') { await lockRoute(req, res, a, pathname); return; }

    if (a.state !== 'ok') {
      req.resume();
      // The session cookie is SameSite=Strict, so a page reached from another site (the
      // QuickBooks sign-in sending the owner back to /m/numbers/qbo/callback, #391) arrives
      // without it. Reload the same address once from this site; the cookie comes along then.
      // If there's still no session, that second request is same-origin and goes to the login.
      if (method === 'GET' && H.isNavigation(req) && req.headers['sec-fetch-site'] === 'cross-site' && !H.parseCookies(req.headers.cookie)[H.COOKIE]) {
        H.send(res, 200, P.sameSiteReload(H.safeNext(req.url)));
        return;
      }
      if (H.isNavigation(req)) {
        const next = encodeURIComponent(H.safeNext(req.url));
        H.redirect(res, a.state === 'locked' ? `/lock?next=${next}` : `/login?next=${next}`, 302);
      } else {
        H.json(res, a.state === 'locked' ? 423 : 401, { error: a.state === 'locked' ? 'Locked' : 'Not logged in' });
      }
      return;
    }

    const background = req.headers['x-tdc-background'] === '1' || BACKGROUND_PATHS.has(pathname) || pathname.startsWith('/api/tiles/');
    if (!background) sessions.touch(a.session);

    // First login with the office starting password (Ryan 2026-12-23): pick your own before anything else.
    if (a.user.mustChange && pathname !== '/account/first' && pathname !== '/logout') {
      req.resume();
      if (H.isNavigation(req)) H.redirect(res, '/account/first', 302);
      else H.json(res, 403, { error: 'Choose your own password first' });
      return;
    }
    if (pathname === '/account/first') {
      if (!a.user.mustChange) { req.resume(); H.redirect(res, '/', 302); return; }
      if (method === 'GET') { H.send(res, 200, P.firstPasswordPage({ name: a.user.name, flash: flashOf(a.session) })); return; }
      if (method !== 'POST') { req.resume(); H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
      const f = await H.readForm(req);
      const again = (text) => flashAndGo(res, a.session, 'error', text, '/account/first');
      if (!f.password || f.password !== f.password2) { again('The two passwords are different. Type the same one twice.'); return; }
      if (config.data.startingPasswordHash && await verifySecret(String(f.password), config.data.startingPasswordHash)) { again('Pick a password of your own, not the starting password.'); return; }
      try { await users.setPassword(a.user.username, f.password); } catch (err) { if (err instanceof UserError) { again(err.message); return; } throw err; }
      flashAndGo(res, a.session, 'ok', 'Password saved. Use it from now on.', '/');
      return;
    }

    // Pass-through to modules (CONTRACT §2).
    // Old bookmarks: Voice Charting is Treatment Planner now (2026-12-12). Pages only (GET).
    if (req.method === 'GET' && /^\/m\/voice(\/|$)/.test(pathname) && !config.data.modules.some((m) => m.id === 'voice')) {
      H.redirect(res, req.url.replace(/^\/m\/voice/, '/m/planner'), 301); return;
    }
    const pm = req.url.match(/^\/m\/([a-z][a-z0-9-]{1,30})(\/[^?#]*)?(\?[^#]*)?$/);
    if (pm) { await moduleRoute(req, res, a, pm); return; }
    if (pathname.startsWith('/m/')) { errorOut(req, res, a, 404, 'Not found', 'There is no such page.'); return; }

    if (pathname === '/api/activity' && method === 'POST') { req.resume(); res.statusCode = 204; res.end(); return; }
    if (pathname === '/api/me') { H.json(res, 200, { user: a.user.username, name: a.user.name, roles: a.user.roles }); return; }
    if (pathname === '/api/nav') { H.json(res, 200, await navFor(a.user)); return; }
    if (pathname === '/api/tiles') { const u = users.get(a.user.username); H.json(res, 200, { tiles: await tilesFor(a.user), home: (u && u.home) || { order: [], hidden: [] } }); return; }
    if (pathname === '/api/counts') { H.json(res, 200, { counts: await countsFor(a.user) }); return; }
    const tm = pathname.match(/^\/api\/tiles\/([a-z][a-z0-9-]{1,30})\/([A-Za-z0-9_-]{1,40})$/);
    if (tm) { await tileRoute(res, a.user, tm[1], tm[2]); return; }
    const am = pathname.match(/^\/api\/apptiles\/([a-z]+)\/([a-z0-9-]{1,40})$/);
    if (am) {
      const l = config.link(am[1]);
      if (!l || !l.url || !l.token || !opens(a.user, l.id, l.roles) || !tileFor(`${am[1]}/${am[2]}`, null, a.user) || !appTiles.defs(am[1]).some((d) => d.id === am[2])) {
        H.json(res, 404, { ok: false, error: 'No such tile' }); return;
      }
      const r = await appTiles.tile(am[1], am[2]);
      // DESIGN.md: a tile that can't be fetched just says "Not responding".
      H.json(res, 200, r.ok ? r : { ok: false, error: 'Not responding' });
      return;
    }

    if (pathname === '/' && method === 'GET') {
      const w = config.data.wizard;
      const setupLeft = w && !w.done && a.user.roles.includes('owner') ? WIZARD_STEPS.filter((x) => !w.finished.includes(x)) : [];
      // #40: owners and admins see a warn item when the settings backup is missing or old.
      const backupWarn = isSettingsUser(a.user) && backupStale() ? (config.data.lastBackup ? `The last settings backup was ${backupAgo()}.` : 'There is no settings backup yet.') : '';
      H.send(res, 200, P.homePage({ name: a.user.name, flash: flashOf(a.session), setupLeft, backupWarn }));
      return;
    }
    if (pathname === '/account' || pathname.startsWith('/account/')) { await accountRoute(req, res, a, pathname); return; }
    if (pathname === '/settings' || pathname.startsWith('/settings/')) {
      if (!isSettingsUser(a.user)) { req.resume(); errorOut(req, res, a, 403, 'Not allowed', 'Only an owner or admin can open Settings.'); return; }
      await settingsRoute(req, res, a, pathname);
      return;
    }
    req.resume();
    errorOut(req, res, a, 404, 'Not found', 'There is no such page.');
  }

  // ---------- Setup / login / lock ----------

  async function setupRoute(req, res) {
    const needsCode = true;
    const codeWhere = setupCode ? 'The SETUP_CODE value from the settings (.env)' : `In the Dashboard's log (on TrueNAS: Apps → the Dashboard → Logs), or in the file ${path.join(path.basename(dataDir), 'SETUP-CODE.txt')} on the server`;
    if (req.method === 'GET') { H.send(res, 200, P.setupPage({ needsCode, codeWhere })); return; }
    if (req.method !== 'POST') { H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
    const f = await H.readForm(req);
    const values = { name: f.name, username: f.username };
    const fail = (text) => H.send(res, 400, P.setupPage({ needsCode, codeWhere, values, flash: { kind: 'error', text } }));
    const ip = clientIp(req);
    if (limitIp.blockedFor(ip)) { fail('Too many tries. Please wait 15 minutes.'); return; }
    const want = Buffer.from(currentSetupCode());
    const got = Buffer.from(String(f.code || '').trim());
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) { limitIp.fail(ip); fail('The setup code is not right.'); return; }
    if (f.password !== f.password2) { fail('The two passwords are different.'); return; }
    if (users.count() !== 0) { H.redirect(res, '/login'); return; }
    try {
      const user = await users.create({ username: f.username, name: f.name, roles: ['owner'], password: f.password, pin: f.pin || null });
      try { fs.unlinkSync(setupCodeFile); } catch { /* fine */ }
      const s = startSession(res, user);
      config.setWizard({ done: false, finished: [], skipped: [] });
      s.flash = { kind: 'ok', text: 'Welcome! Your owner account is ready. A few more steps set up the rest; skip any of them and finish later.' };
      H.redirect(res, `/settings/wizard/${WIZARD_STEPS[0]}`);
    } catch (err) {
      if (err instanceof UserError) fail(err.message); else throw err;
    }
  }

  // Restore from a backup (#13, TDC-Office-Plan #77): only on an empty Dashboard,
  // with the setup code, never over a running office.
  async function restoreRoute(req, res) {
    const codeWhere = setupCode ? 'The SETUP_CODE value from the settings (.env)' : `In the Dashboard's log (on TrueNAS: Apps → the Dashboard → Logs), or in the file ${path.join(path.basename(dataDir), 'SETUP-CODE.txt')} on the server`;
    const fail = (text) => H.send(res, 400, P.setupPage({ needsCode: true, codeWhere, restoreError: text }));
    const ip = clientIp(req);
    if (limitIp.blockedFor(ip)) { fail('Too many tries. Please wait 15 minutes.'); return; }
    let form;
    try { form = await readMultipart(req, backup.MAX_FILE + 64 * 1024); } catch { fail('That file is too big to be a settings backup.'); return; }
    const want = Buffer.from(currentSetupCode());
    const got = Buffer.from(String(form.fields.code || '').trim());
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) { limitIp.fail(ip); fail('The setup code is not right.'); return; }
    if (users.count() !== 0) { H.redirect(res, '/login'); return; }
    const text = form.files.backup ? form.files.backup.data.toString('utf8') : '';
    let opened;
    let parsed0 = null;
    try {
      const parsed = backup.parseFile(text, { dashboardVersion: version });
      parsed0 = parsed.file;
      opened = await backup.openFile(parsed, String(form.fields.passphrase || ''));
    } catch (err) {
      if (err instanceof backup.BackupError) { if (/passphrase/.test(err.message)) limitIp.fail(ip); fail(err.message); return; }
      throw err;
    }
    backup.restoreDashboard(opened.dashboard, { dataDir, certsDir });
    branding.restore(opened.dashboard.logos);
    users.store.data = null; config.store.data = null; history.lines = null; // read the restored files
    // Module secrets are made fresh; the gateway issues fresh keys for modules that are on.
    for (const m of config.data.modules) m.secret = newSecret();
    config.store.save();
    let gatewayId = null;
    if (shared) {
      backup.restoreModules(opened.modules, shared, conns);
      syncShared();
      if (opened.gatewayPart) gatewayId = backup.gatewayRestore(shared, opened.gatewayPart, opened.gatewayKey);
    }
    config.data.lastRestore = { at: new Date(now ? now() : Date.now()).toISOString(), gatewayId, gatewayIncluded: !!opened.gatewayPart };
    config.setWizard({ done: true, finished: [], skipped: [] });
    try { fs.unlinkSync(setupCodeFile); } catch { /* fine */ }
    history.add('(setup code)', 'backup', 'Restored from a backup.');
    log(JSON.stringify({ time: new Date().toISOString(), event: 'restore', parts: ['dashboard', opened.modules ? 'modules' : null, gatewayId ? 'gateway' : null].filter(Boolean) }));
    // #77: say so when the backup was made on the other kind of Open Dental. Not refused:
    // the Dashboard's part holds no Open Dental data; the gateway decides for its own part.
    const madeOn = backup.backupOpenDental(parsed0);
    const gsNow = shared ? shared.gatewayStatus() : null;
    const nowOn = !gsNow ? null : gsNow.demo ? 'demo' : ['ok', 'wrong-key', 'unreachable'].includes(gsNow.opendental) ? 'real' : null;
    const odDiffers = madeOn && nowOn && madeOn !== 'not-set' && madeOn !== nowOn ? { madeOn, nowOn } : null;
    H.send(res, 200, P.restoredPage({ staff: users.count(), gateway: !!gatewayId, shared: !!shared, gatewayIncluded: !!opened.gatewayPart, odDiffers }));
  }

  // Names on the login page (Ryan, 2026-12-17): everyone who can log in, by name; null when turned off.
  function loginPeople() {
    if (!config.loginList()) return null;
    const ROLE = { owner: 'Owner', admin: 'Admin', doctor: 'Doctor', hygienist: 'Hygienist', assistant: 'Assistant', front: 'Front desk' };
    return users.list().filter((u) => !u.disabled && !u.archived)
      .map((u) => ({ username: u.username, name: u.name || u.username, role: [(u.roles || []).filter((r) => r !== 'admin' || u.roles.length === 1).map((r) => ROLE[r] || r)[0] || '', ({ prn: 'PRN', temp: 'Temp' })[u.kind] || ''].filter(Boolean).join(' · ') }))
      .sort((x, y) => x.name.localeCompare(y.name));
  }

  async function loginRoute(req, res) {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      const a = auth(req);
      if (a.state === 'ok') { H.redirect(res, H.safeNext(url.searchParams.get('next')), 302); return; }
      const as = url.searchParams.get('as') || '';
      const people = loginPeople();
      const chosen = people && as && as !== '-' ? people.find((p) => p.username === as) || null : null;
      H.send(res, 200, P.loginPage({ next: H.safeNext(url.searchParams.get('next')), people, chosen, typed: as === '-' }));
      return;
    }
    if (req.method !== 'POST') { H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
    const f = await H.readForm(req);
    const username = String(f.username || '').trim().toLowerCase().slice(0, 64);
    const next = H.safeNext(f.next);
    const ip = clientIp(req);
    const people = loginPeople();
    const chosen = f.picked === '1' && people ? people.find((p) => p.username === username) || null : null;
    const fail = (text, status = 401) => H.send(res, status, P.loginPage({ next, username: chosen ? '' : username, typed: !chosen, people, chosen, flash: { kind: 'error', text } }));

    const blocked = Math.max(limitIp.blockedFor(ip), limitUser.blockedFor(`user:${username}`));
    if (blocked) { fail(`Too many wrong tries. Please wait ${Math.ceil(blocked / 60000)} minutes, or ask an owner or admin to clear the lockout.`, 429); return; }

    const user = await users.checkPassword(username, String(f.password || ''));
    if (!user) {
      limitIp.fail(ip);
      limitUser.fail(`user:${username}`);
      // Why, never which name (Ryan, 2026-12-17: new staff "password is wrong" was an unknown login name).
      const known = users.get(username);
      const reason = !known ? 'unknown-login-name' : known.archived ? 'archived' : known.disabled ? 'turned-off' : 'wrong-password';
      log(JSON.stringify({ time: new Date().toISOString(), event: 'login-failed', reason, ip }));
      fail('Login name or password is wrong.');
      return;
    }
    limitUser.reset(`user:${username}`);
    const old = H.parseCookies(req.headers.cookie)[H.COOKIE];
    startSession(res, user, old);
    log(JSON.stringify({ time: new Date().toISOString(), event: 'login', user: user.username, ip }));
    // First login after an invite (#580): straight to HR Portal's "Set up my record".
    if (user.firstStop && !user.mustChange) { const to = user.firstStop; users.update(user.username, { firstStop: null }); H.redirect(res, to); return; }
    H.redirect(res, next);
  }

  // The invite link (#580): no login needed. The new person picks a login name and password; the login is
  // made switched off and waits for an owner's or admin's approval.
  async function joinRoute(req, res, pathname) {
    const ip = clientIp(req);
    const token = pathname.slice('/join/'.length);
    if (limitIp.blockedFor(ip)) { req.resume(); H.send(res, 429, P.joinPage({ error: 'Too many tries. Please wait 15 minutes.', gone: true })); return; }
    const inv = invites.find(token);
    if (!inv) { req.resume(); limitIp.fail(ip); H.send(res, 404, P.joinPage({ gone: true })); return; }
    if (req.method === 'GET') { H.send(res, 200, P.joinPage({ name: inv.name, action: pathname })); return; }
    if (req.method !== 'POST') { req.resume(); H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
    const f = await H.readForm(req);
    const again = (error) => H.send(res, 400, P.joinPage({ name: inv.name, action: pathname, error, username: f.username }));
    if (!f.password || f.password !== f.password2) { again('The two passwords are different. Type the same one twice.'); return; }
    try {
      const u = await users.create({ username: f.username, name: inv.name, roles: inv.roles, password: f.password, kind: inv.kind, pending: true, ref: inv.ref,
        firstStop: config.data.modules.some((m) => m.id === 'hr' && !m.builtIn) ? '/m/hr/welcome' : null });
      invites.use(inv, u.username);
      try { writePeople(); } catch { /* best effort */ }
      log(JSON.stringify({ time: new Date().toISOString(), event: 'invite-used', user: u.username }));
      H.send(res, 200, P.joinPage({ done: true, name: inv.name, username: u.username }));
    } catch (err) {
      if (err instanceof UserError) { again(err.message); return; }
      throw err;
    }
  }

  async function lockRoute(req, res, a, pathname) {
    const url = new URL(req.url, 'http://x');
    if (a.state === 'out') {
      req.resume();
      if (H.isNavigation(req) || req.method === 'POST') H.redirect(res, '/login');
      else H.json(res, 401, { error: 'Not logged in' });
      return;
    }
    const { session, user } = a;
    if (pathname === '/lock' && req.method === 'GET') {
      const next = H.safeNext(url.searchParams.get('next'));
      if (a.state === 'ok') { H.redirect(res, next, 302); return; }
      H.send(res, 200, P.lockPage({ name: user.name, next, hasPin: !!user.pinHash, flash: flashOf(session) }));
      return;
    }
    if (req.method !== 'POST') { H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
    const f = await H.readForm(req);
    const next = H.safeNext(f.next);
    if (pathname === '/lock') {
      if (user.pinHash) sessions.lock(session);
      else { sessions.destroy(session.id); res.setHeader('Set-Cookie', H.sessionCookie('', { clear: true })); H.redirect(res, '/login'); return; }
      H.redirect(res, `/lock?next=${encodeURIComponent(next)}`);
      return;
    }
    // /unlock
    if (a.state !== 'locked') { H.redirect(res, next); return; }
    if (await users.checkPin(user.username, String(f.pin || ''))) {
      sessions.unlock(session);
      H.redirect(res, next);
      return;
    }
    if (sessions.pinFailed(session)) {
      res.setHeader('Set-Cookie', H.sessionCookie('', { clear: true }));
      H.send(res, 401, P.loginPage({ next, username: user.username, flash: { kind: 'error', text: 'Too many wrong PINs. Please log in with your password.' } }));
      return;
    }
    session.flash = { kind: 'error', text: 'Wrong PIN. Please try again.' };
    H.redirect(res, `/lock?next=${encodeURIComponent(next)}`);
  }

  // ---------- Modules ----------

  async function moduleRoute(req, res, a, pm) {
    const [, id, rest, query] = pm;
    const mod = config.module(id);
    if (!mod || mod.enabled === false) {
      req.resume();
      // #74: a link to a suite module that's off or not added yet (Daysheet → /m/lab/case/…)
      // gets a plain explanation, not "Not found". Unknown ids keep the 404.
      const known = KNOWN_MODULES[id] || (mod && { name: mod.name });
      if (known && H.isNavigation(req)) {
        const name = (mod && mod.name) || known.name;
        const link = config.link(id);
        const ref = (() => { try { const r = new URL(req.headers.referer || ''); return r.host === req.headers.host ? r.pathname + r.search : ''; } catch { return ''; } })();
        H.send(res, 404, P.moduleOffPage({
          name, added: !!mod, canTurnOn: isSettingsUser(a.user),
          back: ref && !ref.startsWith(`/m/${id}/`) ? H.safeNext(ref) : '',
          appUrl: link && link.url && !(mod && mod.enabled !== false) ? link.url : '',
        }));
        return;
      }
      errorOut(req, res, a, 404, 'Not found', 'There is no module with that name.');
      return;
    }
    if (rest === undefined) { req.resume(); H.redirect(res, `/m/${id}/${query || ''}`, 302); return; }
    if (!mod.secret) { req.resume(); errorOut(req, res, a, 503, 'Not set up', 'This module has no secret yet. An owner or admin can set one in Settings → Modules.'); return; }
    // A person not given this module (People, #210/#559) is told so before the module is even asked.
    if (!opens(a.user, mod.id, null)) {
      req.resume(); errorOut(req, res, a, 403, 'Not allowed', 'You don\'t have this module. An owner or admin can give it to you in Settings → People.'); return;
    }
    const entry = await directory.manifest(mod);
    if (entry.manifest && !opens(a.user, mod.id, entry.manifest.roles)) {
      req.resume(); errorOut(req, res, a, 403, 'Not allowed', 'You don\'t have this module. An owner or admin can give it to you in Settings → People.'); return;
    }
    passThrough(req, res, {
      mod, user: a.user, pathAndQuery: rest + (query || ''), clientIp: clientIp(req), https: isHttps(req),
      onError: (status, text) => {
        const t = status === 413 ? 'Too large' : 'Not responding';
        errorOut(req, res, a, status, t, text || `${mod.name} is not responding right now. Please try again in a minute.`);
      },
    });
  }

  async function tileRoute(res, user, modId, tileId) {
    const mod = config.module(modId);
    if (!mod || mod.enabled === false) { H.json(res, 404, { ok: false, error: 'No such module' }); return; }
    const entry = await directory.manifest(mod);
    const def = entry.manifest && entry.manifest.tiles.find((t) => t.id === tileId);
    if (!def || !opens(user, modId, entry.manifest.roles) || !tileFor(`${modId}/${tileId}`, def.roles, user)) {
      H.json(res, 404, { ok: false, error: 'No such tile' }); return;
    }
    H.json(res, 200, await directory.tile(mod, def, user));
  }

  // ---------- My account ----------

  async function accountRoute(req, res, a, pathname) {
    const { session, user } = a;
    if (pathname === '/account' && req.method === 'GET') { H.send(res, 200, P.accountPage({ user, flash: flashOf(session) })); return; }
    if (req.method !== 'POST') { req.resume(); errorOut(req, res, a, 404, 'Not found', 'There is no such page.'); return; }
    const f = await H.readForm(req);
    // Calm home (2026-12-12): Customize my home. Only this person's own order and hidden tiles.
    if (pathname === '/account/home') {
      const keys = (v) => String(v || '').split(',').map((k) => k.trim()).filter(Boolean);
      users.update(user.username, { home: f.reset === '1' ? null : { order: keys(f.order), hidden: keys(f.hidden) } });
      H.json(res, 200, { ok: true }); return;
    }
    const back = (kind, text) => flashAndGo(res, session, kind, text, '/account');
    // Checking the current password is rate-limited like a login.
    const key = `user:${user.username}`;
    if (limitUser.blockedFor(key)) { back('error', 'Too many wrong passwords. Please wait 15 minutes.'); return; }
    if (!(await users.checkPassword(user.username, String(f.current || '')))) { limitUser.fail(key); back('error', 'Your current password is not right.'); return; }
    try {
      if (pathname === '/account/password') {
        if (f.password !== f.password2) { back('error', 'The two new passwords are different.'); return; }
        await users.setPassword(user.username, f.password);
        // Log out this user's other sessions, keep this one.
        for (const [id, s] of sessions.map) if (s.username === user.username && id !== session.id) sessions.destroy(id);
        back('ok', 'Password changed.');
      } else if (pathname === '/account/pin') {
        await users.setPin(user.username, String(f.pin || '').trim() || null);
        back('ok', f.pin ? 'PIN saved.' : 'PIN removed.');
      } else back('error', 'Unknown action.');
    } catch (err) {
      if (err instanceof UserError) back('error', err.message); else throw err;
    }
  }

  // ---------- Settings ----------

  async function settingsRoute(req, res, a, pathname) {
    const { session, user: me } = a;
    const meOwner = me.roles.includes('owner');
    const parts = pathname.split('/').filter(Boolean); // ['settings', tab, ...]
    const tab = parts[1] || '';
    // Every successful change goes in the settings history (the message names what
    // changed, never a value).
    const go = (where, kind, text) => {
      if (kind === 'ok' && text && req.method === 'POST') history.add(me.username, tab, text);
      if (tab === 'staff' && req.method === 'POST') { try { writePeople(); } catch { /* best effort */ } }
      return text ? flashAndGo(res, session, kind, text, where) : H.redirect(res, where);
    };

    if (req.method === 'GET') {
      if (!tab) {
        // DESIGN.md §5: the Settings list page, with one line of status per section.
        const ago = (iso) => {
          const mins = Math.round(((now ? now() : Date.now()) - Date.parse(iso)) / 60000);
          return mins < 60 ? `${Math.max(1, mins)} min ago` : mins < 2880 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`;
        };
        // Dashboard #52 (Ryan, 2026-12-01): tiles in four groups, each with a status badge
        // (.tdc-sbadge: ok | info | new | warn | alert, DESIGN.md §5), and "Things need you" above them.
        const gw = shared ? shared.gatewayStatus() : null;
        const linksSet = config.data.links.filter((l) => l.url);
        const lastChange = history.recent(1)[0];
        const mods = config.data.modules;
        const onMods = mods.filter((m) => m.enabled !== false);
        const running = (await Promise.all(onMods.map((m) => health(m)))).filter(Boolean).length;
        const ctrl = updateParts().map((u) => updates.readControl(u.dir));
        const held = ctrl.filter((c) => !c.autoUpdate || c.pin).length;
        // #273: one badge per Connections group: which services are set and how their tests went.
        const tests = config.data.connTests || {};
        const groupBadge = (group) => {
          if (!shared) return ['In the one-file install only', 'new'];
          const set = CONN_GROUPS[group].ids.filter((id) => conns.has(id));
          if (!set.length) return ['Not set', 'new'];
          if (set.every((id) => CONN[id].noTest)) return [`${set.map((id) => CONN[id].short).join(', ')} · set`, 'ok'];
          const failed = set.filter((id) => tests[id] && !tests[id].ok);
          if (failed.length) return [`${failed.map((id) => CONN[id].short).join(', ')}: last test failed`, 'alert'];
          const names = set.map((id) => CONN[id].short).join(', ');
          return set.every((id) => tests[id]?.ok) ? [`${names} · working`, 'ok'] : [`${names} · not tested`, 'info'];
        };
        const connFailed = shared ? Object.keys(CONN).filter((id) => conns.has(id) && tests[id] && !tests[id].ok) : [];
        const days = config.data.office?.days || [];
        const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const dayText = days.length && days.every((d, i) => i === 0 || d === days[i - 1] + 1) && days.length > 2 ? `${DAY[days[0]]}–${DAY[days[days.length - 1]]}` : days.map((d) => DAY[d]).join(', ');
        const odBadge = !shared ? ['In the one-file install only', 'new'] : !gw ? ['Gateway not reporting', 'warn'] : ({
          ok: ['Your Open Dental · connected', 'ok'], demo: ['Demo database', 'warn'], 'wrong-key': ['Keys not accepted', 'alert'],
          unreachable: ['Not reachable', 'alert'], 'not-set': ['Not set up', 'warn'],
        }[gw.opendental] || ['Gateway not reporting', 'warn']);
        const backupBadge = !config.data.lastBackup ? ['None yet', 'warn'] : backupStale() ? [`Last backup ${backupAgo()}`, 'warn'] : [`Last backup ${backupAgo()}`, 'ok'];
        const wiz = config.data.wizard;
        const badges = {
          office: config.data.office ? [`${dayText}${config.data.office.tz ? ` · ${String(config.data.office.tz).split('/').pop().replace(/_/g, ' ')}` : ''}`, 'ok'] : ['Not set yet', 'warn'],
          people: [`${users.count()} ${users.count() === 1 ? 'login' : 'logins'} · ${providerList().length ? `${providerList().length} provider${providerList().length === 1 ? '' : 's'}` : 'no providers yet'}`, providerList().length ? 'ok' : 'new'],
          opendental: odBadge,
          ai: groupBadge('ai'),
          scrapers: groupBadge('scrapers'),
          quickbooks: groupBadge('quickbooks'),
          links: linksSet.length ? [`${linksSet.filter((l) => l.token).length} of ${linksSet.length} connected`, linksSet.every((l) => l.token) ? 'ok' : 'warn'] : ['Not set', 'new'],
          modules: held ? [`${held} paused or pinned`, 'warn'] : mods.length ? [`${onMods.length} of ${mods.length} on · ${Object.keys(config.data.tileRoles).length ? 'tiles set per role' : config.data.hiddenTiles.length ? `${config.data.hiddenTiles.length} tiles hidden` : 'all tiles shown'}`, 'ok'] : ['None yet', 'new'],
          address: (() => {
            const ad = publicCert.status(dataDir, certsDir || dataDir);
            if (ad.running) return ['Working on it…', 'info'];
            if (ad.active) return [ad.name, 'ok'];
            if (ad.last && !ad.last.ok) return ['Last try failed', 'alert'];
            return ad.name ? ['No certificate yet', 'warn'] : ['Not set', 'new'];
          })(),
          status: !onMods.length && !gw ? ['Nothing to check yet', 'new'] : running === onMods.length && (!shared || gw) ? ['All running', 'ok'] : [`${onMods.length - running + (shared && !gw ? 1 : 0)} not responding`, 'alert'],
          updates: held ? [`${held} paused or pinned`, 'warn'] : ['Nightly · automatic', 'ok'],
          backup: backupBadge,
          history: lastChange ? [`Last change ${ago(lastChange.time)}`, 'info'] : ['No changes yet', 'new'],
          wizard: wiz?.done ? null : [`${(wiz?.finished || []).length + 1} of ${WIZARD_STEPS.length + 1} steps done`, 'warn'], // the owner account is step 1
        };
        // "Things need you": only what someone should act on, most urgent first.
        const needs = [];
        if (shared && gw && ['wrong-key', 'unreachable'].includes(gw.opendental)) needs.push({ kind: 'alert', text: gw.opendental === 'wrong-key' ? 'Open Dental doesn\'t accept the keys' : 'Open Dental isn\'t reachable', href: '/settings/connections#od' });
        for (const id of connFailed) needs.push({ kind: 'alert', text: `${CONN[id].short}'s last test failed`, href: `/settings/connections#${id}` });
        if (badges.status[1] === 'alert') needs.push({ kind: 'alert', text: `${badges.status[0]}`, href: '/settings/status' });
        if (badges.address[1] === 'alert') needs.push({ kind: 'alert', text: 'The office address certificate failed', href: '/settings/address' });
        if (backupStale()) needs.push({ kind: 'warn', text: config.data.lastBackup ? `The last settings backup was ${backupAgo()}` : 'No settings backup yet', href: '/settings/backup' });
        if (shared && !gw) needs.push({ kind: 'warn', text: 'The gateway isn\'t reporting', href: '/settings/status' });
        // One Settings door (Ryan, 2026-12-12): each switched-on module with its own settings
        // page is a tile in the Apps group, in the office's module order.
        const order = orderIds();
        const apps = (await directory.all())
          .filter((e) => e.manifest?.settings && canSee(me.roles, e.manifest.settings.roles) && opens(me, e.mod.id, e.manifest.roles))
          .sort((x, y) => (order.indexOf(x.mod.id) + 1 || 99) - (order.indexOf(y.mod.id) + 1 || 99))
          .map((e) => ({ id: e.mod.id, name: e.manifest.name, icon: e.manifest.icon, href: e.manifest.settings.href, description: e.manifest.settings.description }));
        H.send(res, 200, P.settingsIndexPage({ flash: flashOf(session), badges, needs, apps }));
        return;
      }
      if (tab === 'people' && parts.length === 2) { H.redirect(res, '/settings/staff'); return; }
      if (parts.length !== 2 && !(tab === 'wizard' && parts.length === 3)) { errorOut(req, res, a, 404, 'Not found', 'There is no such page.'); return; }
      const flash = flashOf(session);
      // Module tabs on shared Settings pages (CONTRACT §4 settingsIn), for this person's roles.
      {
        const extra = {};
        if (['staff', 'providers', 'sessions', 'office', 'connections'].includes(tab)) {
          for (const e of await directory.all()) {
            if (!e.manifest || !opens(me, e.mod.id, e.manifest.roles)) continue;
            for (const x of e.manifest.settingsIn || []) if (canSee(me.roles, x.roles)) (extra[x.group] ||= []).push({ href: x.href, title: x.title });
          }
        }
        P.setExtraTabs(extra);
      }
      if (tab === 'staff') {
        H.send(res, 200, P.staffPage({ users: users.list(), me, lockouts: limitUser.list(), flash, providers: providerList(), apps: await appsForPeople(), startingSet: !!config.data.startingPasswordHash, invites: invites.list() })); return;
      }
      if (tab === 'modules') {
        const newSecretShown = session.newSecret; session.newSecret = null;
        const mods = await Promise.all(config.modules().map(async (m) => {
          const [h, e] = await Promise.all([health(m), directory.manifest(m)]);
          return { ...m, health: h, manifestError: e.error, opendental: e.manifest?.opendental || KNOWN_MODULES[m.id]?.opendental || 'read' };
        }));
        const withFiles = mods.map((m) => ({ ...m, files: shared && !m.builtIn ? shared.state(m.id) : null }));
        advanceUpdateAll();
        const upd = await updateState();
        H.send(res, 200, P.modulesPage({ updates: upd, meOwner, self: version, tz: config.data.office?.tz || '', progress: updateAllProgress(), checkedAt: releases.checkedAt, modules: withFiles, flash, newSecret: newSecretShown, shared: !!shared, known: KNOWN_MODULES, ready: await readyMap(), order: orderIds().map((id) => ({ id, name: orderName(id), icon: directory.cache.get(id)?.manifest?.icon || LINK_ICONS[id] || ({ daysheet: 'calendar', finder: 'search', planner: 'clipboard', notes: 'note', numbers: 'chart', insurance: 'shield' })[id] || 'grid', state: config.data.modules.find((m) => m.id === id) ? (config.data.modules.find((m) => m.id === id).enabled === false ? 'Off' : '') : config.link(id)?.url ? 'Separate app' : 'Not added' })) })); return;
      }
      if (tab === 'links') {
        const newToken = session.newToken; session.newToken = null;
        const apps = await Promise.all(config.data.links.map(async (l) => ({
          id: l.id, name: l.name, url: l.url, roles: l.roles, hasToken: !!l.token,
          checks: l.url && l.token ? await Promise.all(appTiles.defs(l.id).map(async (d) => ({ ...d, result: await appTiles.tile(l.id, d.id) }))) : [],
          tileIds: appTiles.defs(l.id).map((d) => d.id),
        })));
        const active = new Set(config.activeLinks().map((l) => l.id));
        H.send(res, 200, P.linksPage({ apps, flash, newToken, replaced: config.data.links.filter((l) => !active.has(l.id)).map((l) => l.name) })); return;
      }
      if (tab === 'tiles') {
        const all = await directory.all();
        const groups = all.map((e) => ({ id: e.mod.id, name: e.manifest?.name || e.mod.name, error: e.manifest ? null : e.error, tiles: e.manifest?.tiles || [] }));
        for (const l of config.activeLinks()) {
          if (l.url && l.token) groups.push({ id: l.id, name: l.name, error: null, tiles: appTiles.defs(l.id).map((d) => ({ ...d, roles: l.roles })) });
        }
        H.send(res, 200, P.tilesPage({ groups, hidden: config.data.hiddenTiles, tileRoles: config.data.tileRoles, flash })); return;
      }
      if (tab === 'sessions') { H.send(res, 200, P.sessionsPage({ sessions: config.data.sessions, flash })); return; }
      if (tab === 'connections') {
        const keyIds = await refreshAi().catch(() => null);
        H.send(res, 200, P.connectionsPage({
          shared: !!shared, meOwner,
          gateway: shared ? shared.gatewayStatus() : null,
          odWaiting: shared ? shared.waiting('opendental.env') : false,
          testWaiting: shared ? shared.waiting('test-now') : false,
          ...connView(),
          odAddress: config.data.odAddress || '',
          onDemo: onDemo(), resetWaiting: shared ? shared.waiting('demo-reset') : false,
          recheck: recheckState(),
          aiModel: config.aiModel(), aiChoices: AIM.choices(config.aiResolved(), keyIds), aiProblem: AIM.problem(config.aiModel(), keyIds), meAdmin: me.roles.includes('admin'),
          flex: { url: config.flexUrl(), test: config.data.flexTest && config.data.flexTest.url === config.flexUrl() ? { ...config.data.flexTest, when: new Date(config.data.flexTest.at).toLocaleString('en-US', { timeZone: config.data.office?.tz || 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) } : null, modules: config.data.modules.filter((m) => !m.builtIn && m.enabled !== false && infoOf(m.id).uses.includes('flex')).map((m) => orderName(m.id)) },
          links: { set: config.data.links.filter((l) => l.url && l.token).length, total: config.data.links.filter((l) => l.url).length },
          tz: config.data.office?.tz || '', flash,
          qboRedirects: (() => {
            // #391: the address Intuit sends the owner back to, on each name the Dashboard answers to.
            const ad = publicCert.status(dataDir, certsDir || dataDir);
            const host = String(req.headers.host || '').toLowerCase();
            const port = host.includes(':') ? host.slice(host.lastIndexOf(':')) : '';
            const names = ad.active ? [ad.name, ad.remoteActive ? ad.remote : ''].filter(Boolean) : [host.replace(/:\d+$/, '')].filter(Boolean);
            return names.map((n) => `https://${n}${port === ':443' ? '' : port}/m/numbers/qbo/callback`);
          })(),
        }));
        return;
      }
      if (tab === 'status') {
        const t = now ? now() : Date.now();
        const mods = await Promise.all(config.modules().map(async (m) => ({
          id: m.id, name: m.name, enabled: m.enabled !== false, builtIn: !!m.builtIn,
          health: m.enabled === false ? null : await health(m),
          update: shared && !m.builtIn ? shared.versionInfo(m.id) : null,
        })));
        const apps = await Promise.all(config.activeLinks().filter((l) => l.url).map(async (l) => {
          const first = appTiles.defs(l.id)[0];
          const r = l.token && first ? await appTiles.tile(l.id, first.id) : null;
          return { id: l.id, name: l.name, token: !!l.token, ok: r ? r.ok : null, error: r && !r.ok ? r.error : '' };
        }));
        H.send(res, 200, P.statusPage({
          aiProblem: AIM.problem(config.aiModel(), await refreshAi().catch(() => null)),
          backup: { last: config.data.lastBackup, reminder: backupReminder(), restore: config.data.lastRestore ? { ...config.data.lastRestore, gateway: (() => { const r = shared ? shared.gatewayStatus()?.restore : null; return r && r.id === config.data.lastRestore.gatewayId ? r : null; })() } : null },
          officeCa: officeCaFile ? officeCaLink(req) : null,
          dashboard: { version, startedAt, cert: certInfo(), update: selfUpdateDir ? updates.readVersion(selfUpdateDir) : null },
          gateway: shared ? { status: shared.gatewayStatus(), update: shared.versionInfo('gateway') } : null,
          modules: mods, apps, shared: !!shared, now: t, tz: config.data.office?.tz || '', flash,
        }));
        return;
      }
      if (tab === 'address') {
        const hostIp = String(req.headers.host || '').replace(/:\d+$/, '');
        H.send(res, 200, P.addressPage({ st: publicCert.status(dataDir, certsDir), meOwner, suggestIp: require('node:net').isIPv4(hostIp) && !hostIp.startsWith('127.') ? hostIp : '', port: String(req.socket.localPort || ''), flash }));
        return;
      }
      if (tab === 'backup') {
        H.send(res, 200, P.backupPage({ last: config.data.lastBackup, lastAgo: backupAgo(), reminder: backupReminder(), meOwner, shared: !!shared, tz: config.data.office?.tz || '', flash }));
        return;
      }
      if (tab === 'wizard') {
        if (!meOwner) { errorOut(req, res, a, 403, 'Owners only', 'Only an owner can run the setup wizard.'); return; }
        const w = config.data.wizard || { done: false, finished: [], skipped: [] };
        const step = parts[2] && (WIZARD_STEPS.includes(parts[2]) || parts[2] === 'done') ? parts[2] : (WIZARD_STEPS.find((x) => !w.finished.includes(x) && !w.skipped.includes(x)) || 'done');
        if (parts[2] !== step) { H.redirect(res, `/settings/wizard/${step}`, 302); return; }
        if (step === 'done' && !w.done) config.setWizard({ ...w, done: true });
        H.send(res, 200, P.wizardPage({
          step, steps: WIZARD_STEPS, wizard: config.data.wizard || w, shared: !!shared, flash,
          office: config.data.office, practiceName: config.data.practiceName || '',
          gateway: shared ? shared.gatewayStatus() : null, odAddress: config.data.odAddress || '',
          known: KNOWN_MODULES, modules: config.data.modules, ready: step === 'modules' ? await readyMap() : {},
          staff: users.list(), cert: certInfo(), officeCa: officeCaFile ? officeCaLink(req) : null,
        }));
        return;
      }
      if (tab === 'updates') {
        // Ryan, 2026-12-14: Updates is part of Modules and updates now; old links land there.
        if (flash) session.flash = flash;
        H.redirect(res, '/settings/modules#update-all');
        return;
      }
      if (tab === 'providers') {
        H.send(res, 200, P.providersPage({ providers: providerList(), fromGateway: !!(shared && shared.providers()), colours: PROV_COLOURS, flash }));
        return;
      }
      if (tab === 'dictation') {
        H.send(res, 200, P.dictationPage({ health: await speechCall('GET', '/health'), words: config.officeWords(), canEdit: meOwner || me.roles.includes('admin'), flash })); return;
      }
      if (tab === 'office') { H.send(res, 200, P.officePage({ office: config.data.office, loginList: config.loginList(), homeNames: config.data.homeNames, isOwner: me.roles.includes('owner'), header: officeHeaderNow(), practiceName: config.data.practiceName || '', logos: branding.state(), slots: LOGO_SLOTS, flash, pageWidth: config.pageWidth(), teeth: { now: officeShared.teethFrom(shared), od: shared ? shared.officeInfo() : null } })); return; }
      if (tab === 'history') { H.send(res, 200, P.historyPage({ entries: history.recent(200), names: Object.fromEntries(users.list().map((u) => [u.username, u.name])), tz: config.data.office?.tz || '', flash })); return; }
      errorOut(req, res, a, 404, 'Not found', 'There is no such page.');
      return;
    }

    if (req.method !== 'POST') { req.resume(); H.send(res, 405, 'Method not allowed', 'text/plain'); return; }
    // Logo upload (#12): a file, so it's multipart, not a plain form.
    if (tab === 'office' && parts[2] === 'logo' && parts.length === 3) {
      let form;
      try { form = await readMultipart(req, 4 * LOGO_MAX + 64 * 1024); } catch { go('/settings/office', 'error', 'That picture is bigger than 1 MB. Please use a smaller one.'); return; }
      // The main logo first, so the others can follow it in the same upload.
      const chosen = Object.keys(LOGO_SLOTS).filter((s) => form.files[s] && form.files[s].data.length);
      if (!chosen.length) { go('/settings/office', 'error', 'Choose a picture first.'); return; }
      try {
        for (const s of chosen) branding.set(s, form.files[s].data);
      } catch (err) {
        if (err instanceof BrandingError) { go('/settings/office', 'error', err.message); return; }
        throw err;
      }
      go('/settings/office', 'ok', chosen.length === 1 ? `Logo saved: ${LOGO_SLOTS[chosen[0]].toLowerCase()}.` : 'Logos saved.');
      return;
    }
    const f = await H.readForm(req);
    const list = (v) => (v === undefined ? [] : [].concat(v));

    try {
      if (tab === 'staff') {
        const back = (kind, text) => go('/settings/staff', kind, text);
        // "This is a provider" + the pick (#210). → ProvNum, null (not a provider) or false (ticked, none picked).
        const provOf = (cur) => {
          if (f.isProv !== '1') return null;
          const n = Number(f.prov);
          if (!Number.isInteger(n) || n < 1) return false;
          return providerList().some((p) => p.provNum === n) || n === cur ? n : false;
        };
        // One login per provider (CONTRACT §3 "one per user, unique").
        const provTaken = (n, self) => (n ? users.list().find((u) => u.username !== self && u.prov === n) : null);
        // Invite (#580): the form (from People or HR Portal's Invite button), then the one-time link.
        if (parts[2] === 'invite') {
          if (parts.length === 3) {
            H.send(res, 200, P.invitePage({ name: f.name, ref: /^[a-f0-9]{20}$/.test(f.ref || '') ? f.ref : '', roles: INVITE_ROLES })); return;
          }
          if (parts[3] === 'make' && parts.length === 4) {
            let made;
            try { made = invites.make({ name: f.name, roles: list(f.roles), kind: f.kind, ref: f.ref }, me.username); } catch (e) {
              H.send(res, 400, P.invitePage({ name: f.name, ref: /^[a-f0-9]{20}$/.test(f.ref || '') ? f.ref : '', roles: INVITE_ROLES, error: e.message })); return;
            }
            const url = `https://${String(req.headers.host || '').replace(/[^A-Za-z0-9.:[\]-]/g, '')}/join/${made.token}`;
            history.add(me.username, 'staff', `Made an invite link for ${made.invite.name}.`);
            H.send(res, 200, P.inviteLinkPage({ name: made.invite.name, url, practice: config.data.office?.name || 'the office', qr: require('./qr').qrSvg(url, { px: 220, label: 'QR code: the invite link' }) }));
            return;
          }
          if (parts[4] === 'cancel' && parts.length === 5) { invites.cancel(parts[3]); back('ok', 'Invite link cancelled.'); return; }
        }
        // The office starting password (Ryan 2026-12-23): owners set it; kept only as a hash.
        if (parts[2] === 'starting' && parts.length === 3) {
          if (!meOwner) { back('error', 'Only an owner can set the starting password.'); return; }
          if (f.clear === '1') { delete config.data.startingPasswordHash; config.save(); back('ok', 'Starting password removed. New people need a password typed for them.'); return; }
          const pw = String(f.password || '');
          if (!pw) { back('error', 'Type the starting password.'); return; }
          config.data.startingPasswordHash = await hashSecret(pw);
          config.save();
          back('ok', 'Starting password set. New people use it once, then pick their own.');
          return;
        }
        // HR Portal's "Make a login" (#580, #589): opens the Add form filled in from HR's record. The owner or an
        // admin picks the roles and presses Save; that press is the approval (Ryan 2026-12-23).
        if (parts[2] === 'add-person' && parts.length === 3) {
          const login = String(f.login || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32);
          H.send(res, 200, P.addPersonPage({ name: String(f.name || '').slice(0, 80), login, ref: /^[a-f0-9]{20}$/.test(f.ref || '') ? f.ref : '', meIsOwner: meOwner, startingSet: !!config.data.startingPasswordHash, taken: !!(login && users.get(login)) }));
          return;
        }
        if (parts[2] === 'add' && parts.length === 3) {
          let roles = list(f.roles);
          if (!meOwner) roles = roles.filter((r) => r !== 'owner');
          const pv = provOf(null);
          if (pv === false) { back('error', 'Pick which provider they are, or untick This is a provider.'); return; }
          const takenA = provTaken(pv, null);
          if (takenA) { back('error', `That provider is already linked to ${takenA.name}. Untick it there first.`); return; }
          const u = await users.create({ username: f.username, name: f.name, roles, password: f.password, pin: f.pin || null, startingHash: config.data.startingPasswordHash || null, kind: f.kind, ref: f.ref });
          if (pv) users.update(u.username, { prov: pv });
          back('ok', u.mustChange ? `Added ${u.name} with the starting password. They pick their own at first login.` : `Added ${u.name}.`);
          return;
        }
        const target = users.get(parts[2]);
        if (!target) { back('error', 'No such staff member.'); return; }
        if (target.roles.includes('owner') && !meOwner) { back('error', 'Only an owner can change an owner account.'); return; }
        const action = parts[3] || 'edit';
        const ownersAfter = (roles, disabled) => users.activeOwners().filter((o) => o.username !== target.username).length
          + (roles.includes('owner') && !disabled ? 1 : 0);

        if (action === 'edit' && parts.length === 3) {
          let roles = list(f.roles);
          if (!meOwner) roles = roles.filter((r) => r !== 'owner');
          const disabled = !!target.disabled; // the switch beside the name changes this (Ryan, 2026-12-17)
          if (target.username === me.username && disabled) { back('error', 'You cannot turn off your own account.'); return; }
          if (ownersAfter(roles, disabled) === 0) { back('error', 'There must always be at least one owner who can log in.'); return; }
          const pv = provOf(Number.isInteger(target.prov) ? target.prov : null);
          if (pv === false) { back('error', 'Pick which provider they are, or untick This is a provider.'); return; }
          const takenE = provTaken(pv, target.username);
          if (takenE) { back('error', `That provider is already linked to ${takenE.name}. Untick it there first.`); return; }
          users.update(target.username, { name: f.name, roles, disabled, prov: pv, ...(f.appsShown === '1' ? { modules: list(f.apps) } : {}), ...(f.kindShown === '1' ? { kind: f.kind } : {}) });
          if (disabled) sessions.destroyUser(target.username);
          back('ok', `Saved ${target.name}.`);
        } else if (action === 'archive' || action === 'restore') {
          // Archive (Ryan 2026-12-23): can't log in, off the login list, kept in People's Archived section.
          const arch = action === 'archive';
          if (arch && target.username === me.username) { back('error', 'You cannot archive your own account.'); return; }
          if (arch && ownersAfter(target.roles, true) === 0) { back('error', 'There must always be at least one owner who can log in.'); return; }
          users.update(target.username, arch ? { archived: true } : { archived: false, disabled: false });
          if (arch) sessions.destroyUser(target.username);
          back('ok', arch ? `${target.name} is archived.` : `${target.name} is back and can log in.`);
        } else if (action === 'switch') {
          const off = f.on !== '1';
          if (target.username === me.username && off) { back('error', 'You cannot turn off your own account.'); return; }
          if (off && ownersAfter(target.roles, true) === 0) { back('error', 'There must always be at least one owner who can log in.'); return; }
          users.update(target.username, { disabled: off });
          if (off) sessions.destroyUser(target.username);
          back('ok', off ? `${target.name} is off: they can't log in.` : target.pending ? `${target.name} is approved: they can log in.` : `${target.name} is on: they can log in.`);
        } else if (action === 'password') {
          await users.setPassword(target.username, f.password);
          limitUser.reset(`user:${target.username}`);
          if (target.username !== me.username) sessions.destroyUser(target.username);
          back('ok', `New password set for ${target.name}.`);
        } else if (action === 'pin') {
          await users.setPin(target.username, String(f.pin || '').trim() || null);
          back('ok', f.pin ? `PIN set for ${target.name}.` : `PIN removed for ${target.name}.`);
        } else if (action === 'unblock') {
          limitUser.reset(`user:${target.username}`);
          back('ok', `Lockout cleared for ${target.name}.`);
        } else if (action === 'delete') {
          if (target.username === me.username) { back('error', 'You cannot delete your own account.'); return; }
          if (ownersAfter([], true) === 0) { back('error', 'There must always be at least one owner who can log in.'); return; }
          users.remove(target.username);
          sessions.destroyUser(target.username);
          back('ok', `Deleted ${target.name}.`);
        } else back('error', 'Unknown action.');
        return;
      }

      if (tab === 'modules') {
        const back = (kind, text) => go('/settings/modules', kind, text);
        // DESIGN.md §5 (Ryan, 2026-12-02): Move up / Move down, or back to the standard order.
        if (parts[2] === 'order' && parts.length === 3) {
          if (f.move === 'reset') { config.setModuleOrder(null); back('ok', 'Module order: back to the standard order.'); return; }
          // Drag to reorder (Ryan, 2026-12-15): the whole new order at once. It must be the same modules, just moved.
          if (typeof f.order === 'string') {
            const now = orderIds();
            const next = f.order.split(',').map((x) => x.trim()).filter(Boolean);
            if (next.length !== now.length || new Set(next).size !== next.length || next.some((x) => !now.includes(x))) { back('error', 'That order didn\'t match the modules. Reload and try again.'); return; }
            config.setModuleOrder(next);
            back('ok', 'Module order saved.');
            return;
          }
          const list = orderIds();
          const i = list.indexOf(String(f.id || ''));
          const j = f.move === 'up' ? i - 1 : f.move === 'down' ? i + 1 : -1;
          if (i < 0 || j < 0 || j >= list.length) { back('error', 'That module can\'t move that way.'); return; }
          [list[i], list[j]] = [list[j], list[i]];
          config.setModuleOrder(list);
          back('ok', `Module order: ${orderName(list[j])} moved ${f.move}${j + 2 <= 9 ? `, now Alt + ${j + 2}` : ''}.`);
          return;
        }
        if (parts[2] === 'add' && parts.length === 3) {
          const given = shared ? '' : String(f.secret || '').trim();
          const secret = given || newSecret();
          const id = String(f.id || '').trim().toLowerCase();
          const known = KNOWN_MODULES[id];
          if (known && !String(f.baseUrl || '').trim() && !config.data.modules.some((x) => x.id === id) && !(await moduleReady(id))) { back('error', comingSoon(id)); return; }
          const baseUrl = String(f.baseUrl || '').trim() || (known ? `http://127.0.0.1:${known.port}` : '');
          const startsOff = OPT_IN_MODULES.includes(id); // #559: HR starts off
          const m = config.saveModule({ id, name: f.name || known?.name, baseUrl, secret, enabled: !startsOff }, { isNew: true });
          if (shared) syncShared();
          else if (!given) session.newSecret = { id: m.id, secret };
          back('ok', startsOff ? `Added ${m.name}, switched off. Switch it on when you're ready, then give it to people in People.` : shared ? `Added ${m.name}. Its settings file is written; the module picks it up within 30 seconds.` : `Added ${m.name}.`);
          return;
        }
        const id = parts[2];
        const m = config.data.modules.find((x) => x.id === id);
        if (!m) { back('error', 'That module can\'t be changed here.'); return; }
        const action = parts[3] || 'edit';
        // #39: the on/off switch on the module's row.
        if (action === 'switch' && parts.length === 4) {
          const on = f.on === '1';
          if (on && m.enabled === false && !(await moduleReady(id))) { back('error', comingSoon(id)); return; }
          config.saveModule({ ...m, secret: undefined, enabled: on }, { isNew: false });
          directory.forget(id);
          syncShared();
          back('ok', `${m.name} turned ${on ? 'on' : 'off'}.`);
          return;
        }
        if (action === 'edit' && parts.length === 3) {
          const wasOn = m.enabled !== false;
          if (f.enabled === '1' && !wasOn && !(await moduleReady(id))) { back('error', comingSoon(id)); return; }
          config.saveModule({ id, name: f.name, baseUrl: f.baseUrl, secret: shared ? undefined : f.secret, enabled: f.enabled === '1' }, { isNew: false });
          directory.forget(id);
          syncShared();
          const on = f.enabled === '1';
          back('ok', wasOn === on ? `Saved ${m.name}.` : `${m.name} turned ${on ? 'on' : 'off'}.`);
        } else if (action === 'secret') {
          const secret = newSecret();
          config.saveModule({ ...m, secret }, { isNew: false });
          directory.forget(id);
          if (shared) {
            syncShared();
            back('ok', `New secret made for ${m.name}. The module picks it up within 30 seconds.`);
          } else {
            session.newSecret = { id, secret };
            back('ok', `New secret made for ${m.name}. The module won't work until you put it in its .env and restart it.`);
          }
        } else if (action === 'gateway-key' && shared) {
          if (!GATEWAY_KEY_RE.test(String(f.gatewayKey || '').trim())) { back('error', 'That doesn\'t look like a gateway key: paste the whole key, with no spaces.'); return; }
          shared.setGatewayKey(id, f.gatewayKey);
          back('ok', `Gateway key saved for ${m.name}.`);
        } else if (action === 'gateway-key-clear' && shared) {
          shared.clearGatewayKey(id);
          back('ok', `Gateway key removed for ${m.name}.`);
        } else if (action === 'delete') {
          config.removeModule(id);
          directory.forget(id);
          if (shared) { shared.forget(id); syncShared(); }
          back('ok', `Removed ${m.name}.`);
        } else back('error', 'Unknown action.');
        return;
      }

      if (tab === 'links' && parts.length === 2) {
        config.saveLinks(f);
        for (const id of list(f.apps)) {
          if (!config.link(id)) continue;
          config.setLinkRoles(id, list(f[`roles_${id}`]));
          appTiles.forget(id);
        }
        go('/settings/links', 'ok', 'Saved.');
        return;
      }
      if (tab === 'links' && parts.length === 4 && config.link(parts[2])) {
        const l = config.link(parts[2]);
        const action = parts[3];
        if (action === 'token-new') {
          const token = newSecret();
          config.setLinkToken(l.id, token);
          session.newToken = { id: l.id, name: l.name, token };
          appTiles.forget(l.id);
          go('/settings/links', 'ok', `New tile token made for ${l.name}.`);
        } else if (action === 'token-set') {
          if (!String(f.token || '').trim()) { go('/settings/links', 'error', 'Paste the token first.'); return; }
          config.setLinkToken(l.id, f.token);
          appTiles.forget(l.id);
          go('/settings/links', 'ok', `Tile token saved for ${l.name}.`);
        } else if (action === 'token-clear') {
          config.setLinkToken(l.id, '');
          appTiles.forget(l.id);
          go('/settings/links', 'ok', `${l.name} tiles turned off.`);
        } else go('/settings/links', 'error', 'Unknown action.');
        return;
      }
      if (tab === 'tiles' && parts.length === 2) {
        // Calm home: which roles see each tile by default. Nobody ticked = hidden for everyone.
        const map = {};
        for (const k of list(f.all)) map[k] = list(f[`roles_${k}`]);
        config.setHiddenTiles([]);
        config.setTileRoles(map);
        go('/settings/tiles', 'ok', 'Tiles saved.');
        return;
      }
      if (tab === 'connections' && parts.length === 3) {
        // CONTRACT §8 (issue #70): owner only, password typed again, keys write-only.
        const back = (kind, text) => go('/settings/connections', kind, text);
        if (!shared) { back('error', 'Connections are set here only in the one-file install (the shared folder isn\'t set up).'); return; }
        const action = parts[2];
        // Flex (CONTRACT §8, #358; Ryan 2026-12-16): the address, and a test that this server reaches it.
        if (action === 'flex' || action === 'flex-test') {
          if (!meOwner && !me.roles.includes('admin')) { back('error', 'Only an owner or admin can change this.'); return; }
          if (action === 'flex') {
            const raw = String(f.flexUrl || '').trim();
            if (raw && !cleanFlexUrl(raw)) { back('error', 'That doesn\'t look like a Flex address. It looks like https://yourpractice.myflex.app:45622'); return; }
            config.setFlexUrl(raw);
            syncShared();
            back('ok', raw ? 'Flex address saved. Modules show Open in Flex within a minute.' : 'Flex address removed: no Flex links.');
            return;
          }
          const url = config.flexUrl();
          if (!url) { back('error', 'Save the Flex address first.'); return; }
          const { ok, text } = await flexCheck.check(url, opts.flexCheck || (opts.flexFetch ? { fetchFn: opts.flexFetch, lookupFn: async () => null } : {}));
          config.data.flexTest = { url, ok, text, at: Date.now() };
          config.save();
          back(ok ? 'ok' : 'error', ok ? 'Flex test: the office server reaches Flex.' : 'Flex test: the office server can\'t reach Flex.');
          return;
        }
        // Claude model (CONTRACT §8 TDC_AI_MODEL, Ryan 2026-12-15): owner or admin, no password (not a key).
        if (action === 'ai-model') {
          if (!meOwner && !me.roles.includes('admin')) { back('error', 'Only an owner or admin can change this.'); return; }
          // #598 + Ryan 2026-12-24: a family; only one the key has a model of, its newest tried once before saving.
          const fam = AIM.normalize(f.model);
          if (!fam) { back('error', 'Pick one of the Claude model buttons.'); return; }
          const key = conns.key('claude');
          const ids = await refreshAi().catch(() => null);
          const id = (ids && AIM.newest(fam, ids)) || (!ids ? AIM.FAMILIES.find((x) => x.id === fam).fallback : '');
          if (!id) { back('error', 'The Anthropic key can\'t use that kind of model, so it wasn\'t saved. Pick another.'); return; }
          if (key && fam !== config.aiModel()) {
            const r = await testService('claude', { key, zone: conns.zone('claude'), model: id }, claudeFetch ? { fetchImpl: claudeFetch } : {});
            if (!r.ok) { config.setConnTest('claude', { at: new Date(now ? now() : Date.now()).toISOString(), ok: false, status: r.status || null, reason: r.reason, note: '', by: me.username }); back('error', 'Claude didn\'t answer with that model, so it wasn\'t saved. See Test Claude for the reason.'); return; }
          }
          config.setAiModel(fam);
          syncShared();
          back('ok', `Claude model saved: always the newest ${AIM.FAMILIES.find((x) => x.id === fam).name} (now ${AIM.nameOf(config.aiModelId())}).`);
          return;
        }
        // #52, #273: Test, owner or admin. One tiny request; the result is kept, never the key.
        const testId = /^test-([a-z]+)$/.exec(action)?.[1];
        if (testId && CONN[testId]) {
          const sv = CONN[testId];
          if (sv.noTest) { back('error', `${sv.short} is checked when you connect it in the module that uses it.`); return; }
          if (!conns.has(testId)) { back('error', `Add the ${sv.short} key first.`); return; }
          const r = await testService(testId, { key: conns.key(testId), zone: conns.zone(testId), model: testId === 'claude' ? (config.aiResolved()[config.aiModel()] || '') : '' }, claudeFetch ? { fetchImpl: claudeFetch } : {});
          config.setConnTest(testId, { at: new Date(now ? now() : Date.now()).toISOString(), ok: r.ok, status: r.status || null, reason: r.ok ? '' : r.reason, note: r.ok ? r.note || '' : '', by: me.username });
          back(r.ok ? 'ok' : 'error', r.ok ? `${sv.short} works: the test request was answered.` : `${sv.short} test failed. See the reason on this page.`);
          return;
        }
        // CONTRACT §8 (#145): owner or admin, after a confirm; only while on the demo.
        if (action === 'demo-reset') {
          if (f.confirm !== 'yes') { back('error', 'Tick the box to confirm the reset.'); return; }
          if (!shared.gatewayStatus()?.demo) { back('error', 'The gateway isn\'t connected to the demo database, so there is nothing to reset.'); return; }
          shared.drop('demo-reset', '');
          back('ok', 'Asked the gateway to reset the demo data. The result shows here within a minute.');
          return;
        }
        if (!meOwner) { back('error', 'Only an owner can change connections.'); return; }
        if (action === 'test') {
          shared.drop('test-now', '');
          back('ok', 'Asked the gateway to test the Open Dental connection. The result shows here within a minute.');
          return;
        }
        const pwErr = await passwordAgain(me, f);
        if (pwErr) { back('error', pwErr); return; }
        // #52 / DESIGN.md §5: "Which Open Dental?" radio cards, switched from one dialog.
        if (action === 'which') {
          if (f.db === 'demo') {
            if (onDemo()) { back('ok', 'Already using the demo database.'); return; }
            useDemo();
            back('ok', 'Switched to the demo database: the gateway connects to it within a minute.');
          } else if (f.db === 'real') {
            if (!onDemo()) { back('ok', 'Already using your Open Dental.'); return; }
            if (String(f.odAddress || '').trim() && String(f.odAddress).trim() !== config.data.odAddress) {
              const aerr = dropOdAddress(f.odAddress);
              if (aerr) { back('error', aerr); return; }
            }
            const kerr = dropOdKeys(f);
            if (kerr) { back('error', kerr); return; }
            back('ok', 'Switched to your Open Dental: keys handed to the gateway. The Dashboard keeps no copy.');
          } else back('error', 'Choose your Open Dental or the demo database.');
          return;
        }
        if (action === 'use-demo') {
          useDemo();
          back('ok', 'Switched to the demo database: the gateway connects to it within a minute.');
        } else if (action === 'opendental') {
          const err = dropOdKeys(f);
          if (err) { back('error', err); return; }
          back('ok', 'Open Dental keys handed to the gateway. The Dashboard keeps no copy.');
        } else if (action === 'od-address') {
          const err = dropOdAddress(f.odAddress);
          if (err) { back('error', err); return; }
          back('ok', 'Open Dental address handed to the gateway.');
        } else if (/^(key-[a-z]+|anthropic|anthropic-clear)$/.test(action)) {
          // #273: one card per service; Replace and Remove share one password prompt.
          // ("anthropic" is the address from before #273.)
          const id = action.startsWith('key-') ? action.slice(4) : 'claude';
          const sv = CONN[id];
          if (!sv) { back('error', 'Unknown service.'); return; }
          const giving = () => {
            const to = Object.entries(connGiven).filter(([, ids]) => ids.includes(id)).map(([m]) => KNOWN_MODULES[m]?.name || m);
            return to.length ? ` Given to ${to.join(' and ')}.` : ' No module that uses it is switched on yet; it will be given out when one is.';
          };
          if (f.do === 'remove' || action === 'anthropic-clear') {
            conns.setKey(id, '');
            config.setConnTest(id, null);
            syncShared();
            back('ok', `${sv.short} key removed. Modules that had it no longer do.`);
            return;
          }
          const key = String(f.key ?? f.anthropicKey ?? '').trim();
          if (!sv.shape.test(key)) { back('error', `That doesn't look like a ${sv.short} ${(sv.keyLabel || 'key').toLowerCase()} (${sv.hint.charAt(0).toLowerCase() + sv.hint.slice(1)}).`); return; }
          let zone = '';
          if (sv.zoneEnv) {
            zone = String(f.zone || '').trim();
            if (!sv.zoneShape.test(zone)) { back('error', sv.zoneSecret ? `Paste the ${sv.zoneLabel.toLowerCase()} too (letters and numbers).` : `Enter the ${sv.zoneLabel.toLowerCase()} too (lowercase letters, numbers, _ or -).`); return; }
          }
          conns.setKey(id, key, zone);
          config.setConnTest(id, null); // a new key hasn't been tested yet
          syncShared();
          back('ok', `${sv.short} key saved.${giving()}`);
        } else if (/^baa-[a-z]+$/.test(action) && CONN[action.slice(4)]?.group === 'ai') {
          // CONTRACT §8 (#273): only AI keys ticked here reach modules that use Open Dental.
          const id = action.slice(4);
          const on = f.baa === 'yes';
          conns.setBaa(id, on);
          syncShared();
          back('ok', on ? `${CONN[id].short} marked OK for patient information (BAA signed).` : `${CONN[id].short} no longer marked OK for patient information; modules with patient data stop using it.`);
        } else if (/^order-(ai|scrapers)$/.test(action)) {
          const group = action.slice(6);
          if (!CONN_GROUPS[group].ids.includes(f.first)) { back('error', 'Choose which service to use first.'); return; }
          conns.setFirst(group, f.first);
          syncShared();
          back('ok', `${CONN_GROUPS[group].name}: ${CONN[f.first].short} is used first, the others if it can't answer.`);
        } else back('error', 'Unknown action.');
        return;
      }
      if (tab === 'backup' && parts[2] === 'make' && parts.length === 3) {
        const back = (kind, text) => go('/settings/backup', kind, text);
        if (!meOwner) { back('error', 'Only an owner can make a backup.'); return; }
        const pwErr = await passwordAgain(me, f);
        if (pwErr) { back('error', pwErr); return; }
        const pass = String(f.passphrase || '');
        if (pass.length < backup.MIN_PASSPHRASE) { back('error', `The passphrase must be at least ${backup.MIN_PASSPHRASE} characters.`); return; }
        if (pass !== String(f.passphrase2 || '')) { back('error', 'The two passphrases are different.'); return; }
        const k = await backup.newKeys(pass);
        let gatewayPart = null;
        if (shared) {
          gatewayPart = await backup.gatewayBackup(shared, k.keys.gateway, { timeoutMs: backupGatewayWaitMs });
          if (!gatewayPart) { back('error', 'The gateway didn\'t answer, so no backup was made. Check Settings → Status, then try again.'); return; }
        }
        const t = now ? now() : Date.now();
        const file = backup.makeFile({
          keys: k.keys, salt: k.salt, kdf: k.kdf, gatewayPart,
          parts: { dashboard: { ...backup.dashboardContents({ dataDir, certsDir, version }), logos: branding.contents() }, modules: shared ? backup.modulesContents(shared, conns) : null },
          versions: { dashboard: version, ...(shared && shared.gatewayStatus()?.version ? { gateway: shared.gatewayStatus().version } : {}) },
          ...(() => {
            // #77 after #140: label the file with the Open Dental the gateway is on.
            const gs = shared ? shared.gatewayStatus() : null;
            const od = !gs ? 'not-set' : gs.demo ? 'demo' : ['ok', 'wrong-key', 'unreachable'].includes(gs.opendental) ? 'real' : 'not-set';
            return { opendental: od, stage: od === 'demo' ? 'design' : stage };
          })(),
          createdAt: new Date(t).toISOString(),
        });
        config.data.lastBackup = { at: new Date(t).toISOString(), by: me.username };
        config.store.save();
        history.add(me.username, 'backup', 'Backup made.');
        const short = (config.data.practiceName || 'dental-office-suite').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'dental-office-suite';
        const day = dateIn(config.data.office?.tz || 'America/Los_Angeles', t);
        res.setHeader('Content-Disposition', `attachment; filename="office-backup-${short}-${day}.tdcbak"`);
        H.send(res, 200, JSON.stringify(file, null, 1), 'application/octet-stream');
        return;
      }
      if (tab === 'wizard' && parts.length === 3) {
        // Ryan 2026-11-29: every step after the owner account can be skipped.
        if (!meOwner) { go('/settings/staff', 'error', 'Only an owner can run the setup wizard.'); return; }
        const step = parts[2];
        if (step === 'restart') {
          config.setWizard({ done: false, finished: [], skipped: [] });
          go(`/settings/wizard/${WIZARD_STEPS[0]}`, 'ok', 'Setup wizard restarted.');
          return;
        }
        if (!WIZARD_STEPS.includes(step)) { go('/settings/wizard', 'error', 'Unknown step.'); return; }
        const here = `/settings/wizard/${step}`;
        const w = config.data.wizard || { done: false, finished: [], skipped: [] };
        const nextStep = WIZARD_STEPS[WIZARD_STEPS.indexOf(step) + 1] || 'done';
        const mark = (list) => {
          const other = list === 'finished' ? 'skipped' : 'finished';
          config.setWizard({ ...w, [list]: [...new Set([...w[list], step])], [other]: w[other].filter((x) => x !== step) });
        };
        if (f.action === 'skip') { mark('skipped'); H.redirect(res, `/settings/wizard/${nextStep}`); return; }
        if (step === 'practice') {
          config.setPracticeName(f.practiceName);
          config.setOffice({ tz: f.tz, days: list(f.days), closed: f.closed });
          mark('finished');
          go(`/settings/wizard/${nextStep}`, 'ok', 'Practice and office settings saved.');
        } else if (step === 'opendental') {
          if (!shared) { mark('skipped'); H.redirect(res, `/settings/wizard/${nextStep}`); return; }
          const pwErr = await passwordAgain(me, f);
          if (pwErr) { go(here, 'error', pwErr); return; }
          const mode = f.db || f.mode || (f.developerKey ? 'real' : ''); // Option 1 / Option 2 (Ryan, 2026-12-02)
          if (mode !== 'demo' && mode !== 'real') { go(here, 'error', 'Choose Option 1 (demo database) or Option 2 (your Open Dental).'); return; }
          if (mode === 'demo') {
            useDemo();
            mark('finished');
            go(`/settings/wizard/${nextStep}`, 'ok', 'Switched to the demo database. You can connect your own Open Dental later in Settings → Connections.');
            return;
          }
          if (String(f.odAddress || '').trim()) {
            const aErr = dropOdAddress(f.odAddress);
            if (aErr) { go(here, 'error', aErr); return; }
          }
          const err = dropOdKeys(f);
          if (err) { go(here, 'error', err); return; }
          shared.drop('test-now', '');
          mark('finished');
          go(`/settings/wizard/${nextStep}`, 'ok', 'Open Dental keys handed to the gateway. The Dashboard keeps no copy.');
        } else if (step === 'modules') {
          const on = new Set(list(f.on).flatMap((v) => String(v).split(',')));
          // #39: modules that aren't on this server yet stay off ("Coming soon").
          const notYet = [];
          for (const id of [...on]) {
            const m = config.data.modules.find((x) => x.id === id);
            if (KNOWN_MODULES[id] && !(m && m.enabled !== false) && !(await moduleReady(id))) { on.delete(id); notYet.push(KNOWN_MODULES[id].name); }
          }
          for (const [id, k] of Object.entries(KNOWN_MODULES)) {
            const m = config.data.modules.find((x) => x.id === id);
            if (on.has(id) && !m) config.saveModule({ id, name: k.name, baseUrl: `http://127.0.0.1:${k.port}`, secret: newSecret(), enabled: true }, { isNew: true });
            else if (m && (m.enabled !== false) !== on.has(id)) config.saveModule({ ...m, secret: undefined, enabled: on.has(id) }, { isNew: false });
          }
          for (const id of Object.keys(KNOWN_MODULES)) directory.forget(id);
          syncShared();
          mark('finished');
          go(`/settings/wizard/${nextStep}`, 'ok', `Modules saved: ${[...on].filter((id) => KNOWN_MODULES[id]).map((id) => KNOWN_MODULES[id].name).join(', ') || 'none on'}.${notYet.length ? ` Not installed yet, so left off: ${notYet.join(', ')}.` : ''}`);
        } else if (step === 'staff') {
          if (f.action === 'add') {
            const roles = list(f.roles).filter((r) => r !== 'owner' || meOwner);
            const u = await users.create({ username: f.username, name: f.name, roles, password: f.password, pin: f.pin || null });
            go(here, 'ok', `Added ${u.name}.`);
            return;
          }
          mark('finished');
          H.redirect(res, `/settings/wizard/${nextStep}`);
        } else if (step === 'https') {
          mark('finished');
          H.redirect(res, `/settings/wizard/${nextStep}`);
        }
        return;
      }
      // "Check for updates" (Ryan, 2026-12-16): ask GitHub again now instead of waiting up to 30 minutes.
      if (tab === 'updates' && parts.length === 3 && parts[2] === 'check') {
        if (!meOwner && !me.roles.includes('admin')) { go('/settings/modules', 'error', 'Only an owner or admin can check for updates.'); return; }
        releases.clear();
        const st = await updateState();
        const n = st.filter((u) => u.eligible).length;
        go('/settings/modules#update-all', 'ok', n ? `Checked: ${n === 1 ? '1 update' : `${n} updates`} available.` : 'Checked: everything is up to date.');
        return;
      }
      // #55: Update all. Every part with a newer release that isn't pinned, held or off; the
      // Dashboard last (advanceUpdateAll). Owner only, like the other update buttons.
      if (tab === 'updates' && parts.length === 3 && parts[2] === 'all') {
        if (!meOwner) { go('/settings/modules', 'error', 'Only an owner can change updates.'); return; }
        const list = (await updateState()).filter((u) => u.eligible);
        const prog = updateAllProgress();
        if (prog && prog.rows.some((r) => r.state === 'working' || r.state === 'waiting')) { go('/settings/modules', 'ok', 'Update all is already running; this page shows its progress.'); return; }
        if (!list.length) { go('/settings/modules', 'ok', 'Everything is up to date.'); return; }
        const at = new Date(now ? now() : Date.now()).toISOString();
        for (const u of list) if (u.id !== 'dashboard') updates.writeControl(u.dir, { request: 'update-now' });
        const self = list.some((u) => u.id === 'dashboard');
        config.setUpdateAll({ at, by: me.username, ids: list.map((u) => u.id), dashboard: self ? 'waiting' : null, from: Object.fromEntries(list.map((u) => [u.id, u.running])) });
        if (self) advanceUpdateAll();
        go('/settings/modules', 'ok', `Update all: asked ${list.length === 1 ? '1 part' : `${list.length} parts`} to update${self ? ', the Dashboard last' : ''}.`);
        return;
      }
      if (tab === 'updates' && parts.length === 4) {
        // CONTRACT §10, Ryan 2026-11-29: only an owner updates, rolls back or switches auto-update.
        const back = (kind, text) => go('/settings/modules', kind, text);
        if (!meOwner) { back('error', 'Only an owner can change updates.'); return; }
        const u = updateParts().find((x) => x.id === parts[2]);
        if (!u) { back('error', 'That part can\'t be updated from here.'); return; }
        const action = parts[3];
        if (action === 'auto') {
          const on = f.autoUpdate === '1';
          updates.writeControl(u.dir, { autoUpdate: on });
          back('ok', `Automatic updates ${on ? 'on' : 'off'} for ${u.name}.`);
        } else if (action === 'update-now' || action === 'roll-back') {
          updates.writeControl(u.dir, { request: action });
          back('ok', action === 'update-now'
            ? `Asked ${u.name} to update now. It checks within 15 seconds; this page shows the result.`
            : `Asked ${u.name} to go back to its previous version. It switches within 15 seconds.`);
        } else back('error', 'Unknown action.');
        return;
      }
      if (tab === 'providers') {
        const back = (kind, text) => go('/settings/providers', kind, text);
        if (parts.length === 2) {
          const chosen = {};
          for (const [k, v] of Object.entries(f)) if (k.startsWith('c_')) chosen[k.slice(2)] = String(v);
          config.setProviderColours(chosen);
          back('ok', 'Provider colours saved.');
        } else if (parts[2] === 'add' && parts.length === 3) {
          config.addManualProvider({ provNum: f.provNum, abbr: f.abbr, name: f.name });
          back('ok', `Added provider ${String(f.abbr || f.name || '').trim().slice(0, 40)}.`);
        } else if (parts[3] === 'delete' && parts.length === 4) {
          config.removeManualProvider(parts[2]);
          back('ok', 'Removed a provider.');
        } else back('error', 'Unknown action.');
        return;
      }
      if (tab === 'office' && parts[2] === 'logo-remove' && parts.length === 3) {
        if (f.slot === 'all' || f.slot === 'wide') { branding.clear(); go('/settings/office', 'ok', 'Logo removed: back to the Dental Office Suite logo.'); return; }
        if (!LOGO_SLOTS[f.slot]) { go('/settings/office', 'error', 'Unknown logo.'); return; }
        branding.remove(f.slot);
        go('/settings/office', 'ok', `Logo removed: ${LOGO_SLOTS[f.slot].toLowerCase()}.`);
        return;
      }
      // Settings → Dictation (CONTRACT §8, §1; Ryan 2026-12-15): the Dashboard alone sets the speech model.
      if (tab === 'dictation' && parts.length === 2) {
        const back = (kind, text) => go('/settings/dictation', kind, text);
        if (!meOwner && !me.roles.includes('admin')) { back('error', 'Only an owner or admin can change this.'); return; }
        if (f.what === 'words') {
          config.setOfficeWords(f.words);
          if (shared) syncShared();
          back('ok', 'Office words saved.');
          return;
        }
        if (f.what === 'mic') {
          const choice = ['off', 'fast', 'accurate'].includes(f.mic) ? f.mic : 'off';
          const threads = [2, 4, 8, 12].includes(Number(f.threads)) ? Number(f.threads) : null;
          const r = await speechCall('POST', '/model', { choice, threads });
          if (!r) { back('error', 'The office mic service isn\'t answering, so nothing changed. Check Settings → Status.'); return; }
          config.setMic(choice);
          if (shared) syncShared();
          back('ok', choice === 'off' ? 'Office mic turned off.' : 'Office mic saved. The first time, the speech model downloads; this page shows when it\'s ready.');
          return;
        }
        if (f.what === 'test') {
          const r = await speechCall('POST', '/test', {}, 60000);
          if (!r || r.error) { back('error', `The office mic test didn't work${r && r.error ? `: ${String(r.error).slice(0, 120)}` : '.'}`); return; }
          back('ok', `The office mic works: the 11-second sample took ${Math.round((Number(r.seconds) || 0) * 10) / 10} s.`);
          return;
        }
        back('error', 'Unknown action.');
        return;
      }
      if (tab === 'office' && parts.length === 2) {
        if (f.practiceName !== undefined) {
          if (!String(f.practiceName).trim()) throw new UserError('Please enter the practice name.');
          config.setPracticeName(f.practiceName);
        }
        config.setOffice({ tz: f.tz, days: list(f.days), closed: f.closed });
        if (meOwner && f.namesSeen === '1') config.setHomeNames(f.homeNames === '1');
        if (meOwner && f.loginListSeen === '1') config.setLoginList(f.loginList === '1');
        const widthBefore = config.pageWidth();
        if (f.pageWidth === 'full' || f.pageWidth === 'standard') config.setPageWidth(f.pageWidth);
        if (shared) syncShared(); // practice name and tooth numbers reach every module (TDC_PRACTICE, TDC_TEETH)
        go('/settings/office', 'ok', config.pageWidth() !== widthBefore ? `Office settings saved. Page width: ${config.pageWidth() === 'full' ? 'Full width' : 'Standard'}.` : 'Office settings saved.');
        return;
      }
      if (tab === 'address' && parts.length === 2) {
        if (!meOwner) { go('/settings/address', 'error', 'Only an owner can change the office address.'); return; }
        if (!certsDir) { go('/settings/address', 'error', 'This copy of the Dashboard has no certificate folder.'); return; }
        const start = (force) => {
          publicCert.run({ ...(opts.addressRun || {}), dataDir, certsDir, force, log: (m) => log(JSON.stringify({ time: new Date().toISOString(), event: 'office-address', message: m })) })
            .then((r) => { log(JSON.stringify({ time: new Date().toISOString(), event: 'office-address', ok: r.ok })); if (api.onCertificate) api.onCertificate(); });
        };
        if (f.action === 'clear') {
          publicCert.clear(dataDir, certsDir);
          if (api.onCertificate) api.onCertificate();
          go('/settings/address', 'ok', 'Office address removed. The Dashboard uses the office certificate again.');
          return;
        }
        if (f.action === 'renew') { start(false); go('/settings/address', 'ok', 'Checking the office address and certificate.'); return; }
        try { publicCert.saveSettings(dataDir, { name: f.name, ip: f.ip, email: f.email, token: f.token, remote: f.remote, remoteIp: f.remoteIp }); } catch (err) {
          if (err instanceof publicCert.AddressError) { go('/settings/address', 'error', err.message); return; }
          throw err;
        }
        start(true);
        go('/settings/address', 'ok', 'Office address saved. Getting the certificate now.');
        return;
      }
      if (tab === 'sessions' && parts.length === 2) {
        const idleMinutes = {};
        for (const k of Object.keys(f)) if (k.startsWith('idle_')) idleMinutes[k.slice(5)] = f[k];
        config.setSessionTimes({ idleMinutes, lockMinutes: f.lockMinutes });
        go('/settings/sessions', 'ok', 'Login times saved.');
        return;
      }
      errorOut(req, res, a, 404, 'Not found', 'There is no such page.');
    } catch (err) {
      // The wizard stays on the step that went wrong (#39: an error used to look like success).
      if (err instanceof UserError || err instanceof ConfigError) go(tab === 'wizard' && WIZARD_STEPS.includes(parts[2]) ? `/settings/wizard/${parts[2]}` : `/settings/${tab}`, 'error', err.message);
      else throw err;
    }
  }

  // ---------- Wrapper: logging and crash safety ----------

  function handler(req, res) {
    const start = process.hrtime.bigint();
    P.setBrand(config.data.practiceName);
    res.on('finish', () => {
      let p = req.url;
      try { p = new URL(req.url, 'http://x').pathname; } catch { /* keep raw */ }
      // CONTRACT §8: no query strings (they can hold patient names), no bodies.
      log(JSON.stringify({
        time: new Date().toISOString(), user: req.tdcUser || '-', method: req.method, path: p.slice(0, 200),
        status: res.statusCode, ms: Number((process.hrtime.bigint() - start) / 1000000n),
      }));
    });
    handle(req, res).catch((err) => {
      log(JSON.stringify({ time: new Date().toISOString(), event: 'error', message: String(err && err.message) }));
      if (err && err.status === 413) { H.send(res, 413, 'Too large', 'text/plain'); return; }
      if (!res.headersSent) H.send(res, 500, P.errorPage({ status: 500, title: 'Something went wrong', text: 'Please try again. If it keeps happening, tell Ryan.', loggedIn: false }));
      else res.destroy();
    });
  }

  const sweeper = setInterval(() => {
    sessions.sweep((u) => config.policyFor(users.get(u)));
    limitUser.sweep(); limitIp.sweep();
  }, 60000);
  sweeper.unref();

  const api = { handler, users, sessions, config, directory, limitUser, limitIp, onCertificate: null, firstRunCode: () => (users.count() === 0 ? currentSetupCode() : ''), close: () => { clearInterval(sweeper); sessions.close(); } };
  return api;
}

module.exports = { createApp };
