'use strict';
// Office Tasks (TDC Office module) — starts the module.
//   npm start   (or double-click start.cmd on Windows)
// Settings come from .env next to this file, or from $TDC_CONFIG/.env (the TrueNAS
// container's /config folder). Settings already set in the real environment win.
// In the one-file install the Dashboard writes MODULE_SECRET to $TDC_CONFIG/shared/module.env
// (CONTRACT §8), checked every 30 seconds (lib/settings.js).
// Office Tasks doesn't use Open Dental (manifest "opendental": "none"): no gateway, no demo check.
//   node server.js --check   checks the settings and exits (used by the updater)

const fs = require('node:fs');
const path = require('node:path');
const { loadEnv } = require('./lib/env');
const { createApp, VERSION } = require('./lib/app');
const { createStore } = require('./lib/store');
const { createModuleSettings } = require('./lib/settings');

loadEnv(process.env.TDC_CONFIG ? path.join(process.env.TDC_CONFIG, '.env') : path.join(__dirname, '.env'));
const env = process.env;
// "Today" is the office's day. The Dashboard sends its time zone with each request (CONTRACT §3);
// until then, OFFICE_TZ or the container's TZ.
if (!env.TZ) env.TZ = env.OFFICE_TZ || 'America/Los_Angeles';

const port = Number(env.PORT || 3107);
const host = '127.0.0.1'; // CONTRACT §1: modules listen on 127.0.0.1 only
const log = (o) => console.log(JSON.stringify(o));

const sharedFile = env.TDC_SHARED_ENV || (env.TDC_CONFIG ? path.join(env.TDC_CONFIG, 'shared', 'module.env') : null);
const managed = Boolean(sharedFile && fs.existsSync(path.dirname(sharedFile)));
const settings = createModuleSettings({
  env,
  file: managed ? sharedFile : null,
  // Never log the values: only that something changed.
  onChange: () => log({ time: new Date().toISOString(), event: 'settings_changed' }),
});

let app;
let store;
try {
  // The checklist and log: data/ here, /config/data on TrueNAS.
  const dataDir = env.DATA_DIR || path.join(env.TDC_CONFIG || __dirname, 'data');
  store = createStore({ dir: dataDir });
  if (!managed && settings.secret().length < 64) throw new Error('MODULE_SECRET must be at least 64 hex characters (32 random bytes).');
  app = createApp({ secret: managed ? settings.secret : settings.secret(), store, log });
} catch (err) {
  console.error(`Cannot start: ${err.message}\nCheck .env: MODULE_SECRET comes from Dashboard → Settings → Modules.`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log(`Office Tasks ${VERSION}: settings OK${managed ? ' (settings from the Dashboard)' : ''}.`);
  process.exit(0);
}
settings.start();
if (managed && !settings.get().fromFile) console.log('Waiting for the Dashboard to write its module settings (checked every 30 seconds).');

// Started by the TrueNAS updater (scripts/runner.js): stop if it goes away, so a leftover copy
// can never hold the port.
const parent = Number(env.TDC_PARENT_PID || 0);
if (parent) {
  setInterval(() => {
    try { process.kill(parent, 0); } catch { process.exit(0); }
  }, 5000).unref();
}

app.listen(port, host, () => {
  console.log(`Office Tasks ${VERSION} listening on http://${host}:${port}/ (${store.count('tasks')} tasks, data in ${path.dirname(store.file)})`);
});
