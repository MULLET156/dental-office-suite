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
const { createModuleSettings } = require('./lib/settings');

loadEnv(process.env.TDC_CONFIG ? path.join(process.env.TDC_CONFIG, '.env') : path.join(__dirname, '.env'));
const env = process.env;
if (!env.TZ) env.TZ = env.OFFICE_TZ || 'America/Los_Angeles';
const port = Number(env.PORT || 3111);
const host = '127.0.0.1'; // CONTRACT §1
const log = (o) => console.log(JSON.stringify(o));

const sharedFile = env.TDC_SHARED_ENV || (env.TDC_CONFIG ? path.join(env.TDC_CONFIG, 'shared', 'module.env') : null);
const managed = Boolean(sharedFile && fs.existsSync(path.dirname(sharedFile)));
const settings = createModuleSettings({ env, file: managed ? sharedFile : null, onChange: () => log({ time: new Date().toISOString(), event: 'settings_changed' }) });

let app; let store;
try {
  store = createStore({ dir: env.DATA_DIR || path.join(env.TDC_CONFIG || __dirname, 'data'), archiveDir: env.HR_ARCHIVE_DIR || null });
  if (!managed && settings.secret().length < 64) throw new Error('MODULE_SECRET must be at least 64 hex characters (32 random bytes).');
  app = createApp({ secret: settings.secret, practice: settings.practice, store, log });
} catch (err) {
  console.error(`Cannot start: ${err.message}\nCheck .env: MODULE_SECRET comes from Dashboard → Settings → Modules.`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log(`HR ${VERSION}: settings OK${managed ? ' (settings from the Dashboard)' : ''}.`);
  process.exit(0);
}
settings.start();

// Started by the updater (scripts/runner.js): stop if it goes away, so a leftover copy can't hold the port.
const parent = Number(env.TDC_PARENT_PID || 0);
if (parent) setInterval(() => { try { process.kill(parent, 0); } catch { process.exit(0); } }, 5000).unref();

// Any finished form without its PDF gets one now, and once a day (say the archive folder was away).
const sweep = () => { const n = app.sweepArchive(); if (n.failed) log({ time: new Date().toISOString(), event: 'archive', ...n }); };
setTimeout(sweep, 5000).unref(); setInterval(sweep, 24 * 3600 * 1000).unref();

app.listen(port, host, () => console.log(`HR ${VERSION} listening on http://${host}:${port}/`));
