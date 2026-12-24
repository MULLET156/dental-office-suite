'use strict';
// HR (Dental Office Suite module): starts the module.
//   npm start   (or double-click start.cmd on Windows)
//   node server.js --check   checks the settings and exits (used by the updater)
// Settings: .env next to this file, or $TDC_CONFIG/.env; in the one-file install the Dashboard
// writes $TDC_CONFIG/shared/module.env (CONTRACT §8). No Open Dental, no gateway.
const fs = require('node:fs');
const path = require('node:path');
const { loadEnv } = require('./lib/env');
const { createApp, VERSION } = require('./lib/app');
const { createStore } = require('./lib/store');
const { createArchive } = require('./lib/archive');
const { createClaude } = require('./lib/claude');
const { createPeople } = require('./lib/people');
const { createModuleSettings } = require('./lib/settings');
const { goodKey } = require('./lib/vault');

loadEnv(process.env.TDC_CONFIG ? path.join(process.env.TDC_CONFIG, '.env') : path.join(__dirname, '.env'));
const env = process.env;
if (!env.TZ) env.TZ = env.OFFICE_TZ || 'America/Los_Angeles';
const port = Number(env.PORT || 3111);
const host = '127.0.0.1'; // CONTRACT §1
const log = (o) => console.log(JSON.stringify(o));

const sharedFile = env.TDC_SHARED_ENV || (env.TDC_CONFIG ? path.join(env.TDC_CONFIG, 'shared', 'module.env') : null);
const managed = Boolean(sharedFile && fs.existsSync(path.dirname(sharedFile)));
const settings = createModuleSettings({ env, file: managed ? sharedFile : null, onChange: () => { log({ time: new Date().toISOString(), event: 'settings_changed' }); openStore(); } });

if (!managed && settings.secret().length < 64) {
  console.error('Cannot start: MODULE_SECRET must be at least 64 hex characters (32 random bytes).\nCheck .env: MODULE_SECRET comes from Dashboard → Settings → Modules.');
  process.exit(1);
}
if (process.argv.includes('--check')) { // never opens the records
  console.log(`HR ${VERSION}: settings OK${managed ? ' (settings from the Dashboard)' : ''}.`);
  process.exit(0);
}

// The records open once HR_KEY is there, and stay with that key: a different key never touches them.
const dir = env.DATA_DIR || path.join(env.TDC_CONFIG || __dirname, 'data');
let store = null; let trouble = 'no-key'; let openedWith = null;
function openStore() {
  const key = settings.key();
  if (store) { if (key && key !== openedWith) log({ time: new Date().toISOString(), event: 'key_changed_ignored' }); return; }
  if (!goodKey(key)) { trouble = 'no-key'; return; }
  try { store = createStore({ dir, key }); openedWith = key; trouble = null; log({ time: new Date().toISOString(), event: 'records_open' }); } catch (e) { trouble = e.code === 'WRONG_KEY' ? 'wrong-key' : 'no-key'; log({ time: new Date().toISOString(), event: 'records_locked', reason: e.code || 'error' }); }
}
openStore();
// Ordinary PDF copies for the owner's own folder: the install mounts it at /archive. Off when it isn't there.
const archive = createArchive(env.HR_ARCHIVE_DIR || (env.TDC_CONFIG ? '/archive' : null));
const app = createApp({ secret: settings.secret, store: () => store, problem: () => trouble, practice: settings.practice, suite: createPeople(managed ? path.join(path.dirname(sharedFile), 'people.json') : null), archive, claude: createClaude({ getApiKey: settings.ai }), model: settings.model, log, signup: { local: env.HR_SIGNUP_LOCAL || '', dir: env.HR_SIGNUP_DIR || '' } });
const sweep = () => { try { app.sweep(); } catch (e) { log({ time: new Date().toISOString(), event: 'sweep_failed', code: e.code || e.name }); } };
setTimeout(sweep, 60000).unref(); setInterval(sweep, 3600000).unref(); // copies that are missing, and the monthly law check
setTimeout(() => { app.signups().catch(() => {}); }, 2000).unref(); // also writes the public key the sign-up page needs
setInterval(() => { app.signups().catch(() => {}); }, 15000).unref(); // sign-ups from home: nothing is called unless a link is out
settings.start();

// Started by the updater (scripts/runner.js): stop if it goes away, so a leftover copy can't hold the port.
const parent = Number(env.TDC_PARENT_PID || 0);
if (parent) setInterval(() => { try { process.kill(parent, 0); } catch { process.exit(0); } }, 5000).unref();

app.listen(port, host, () => console.log(`HR ${VERSION} listening on http://${host}:${port}/`));
