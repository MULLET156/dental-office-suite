'use strict';
// Dental Daysheet — starts the module.
//   npm start   (or double-click start.cmd on Windows)
// Settings come from .env next to this file, or from $TDC_CONFIG/.env (the
// TrueNAS container's /config folder). Settings already set in the real
// environment win. See .env.example, README.md and docs/truenas.md.
// In the one-file install the Dashboard manages MODULE_SECRET and GATEWAY_KEY in
// $TDC_CONFIG/shared/module.env (CONTRACT §8), checked every 30 seconds (lib/settings.js).
//   node server.js --check   checks the settings and exits (used by the updater)

const fs = require('node:fs');
const path = require('node:path');
const { loadEnv } = require('./lib/env');
const { createApp, VERSION } = require('./lib/app');
const { createData } = require('./lib/data');
const { createModuleSettings } = require('./lib/settings');
const { demoOnlyFrom } = require('./lib/demo');

loadEnv(process.env.TDC_CONFIG ? path.join(process.env.TDC_CONFIG, '.env') : path.join(__dirname, '.env'));
const env = process.env;

// CONTRACT §1: TDC_DEMO_ONLY=on on laptops, in tests and CI (old: TDC_STAGE=design); unset in
// the office, where demo or real both work.
let demoOnly;
try { demoOnly = demoOnlyFrom(env); } catch (err) {
  console.error(`Cannot start: ${err.message}`);
  process.exit(1);
}
const mode = demoOnly ? 'demo only' : 'demo or real';
const port = Number(env.PORT || 3101);
// CONTRACT §1: modules listen on 127.0.0.1 only.
const host = '127.0.0.1';
const log = (o) => console.log(JSON.stringify(o));

// CONTRACT §8: the Dashboard's module.env, if this copy has one (TrueNAS: /config/shared).
const sharedFile = env.TDC_SHARED_ENV || (env.TDC_CONFIG ? path.join(env.TDC_CONFIG, 'shared', 'module.env') : null);
const managed = Boolean(sharedFile && fs.existsSync(path.dirname(sharedFile)));
let app; let data;
const settings = createModuleSettings({
  env,
  file: managed ? sharedFile : null,
  onRecheck: () => data && data.recheck().then((g) => log({ time: new Date().toISOString(), event: 'recheck', ok: g.ok, opendental: g.gateway ? g.gateway.opendental : 'none' })),
  onChange: (v) => {
    if (!data) return;
    // Never log the values: only what changed.
    if (data.setGatewayKey(v.gatewayKey)) {
      log({ time: new Date().toISOString(), event: 'settings_changed', gateway_key: v.gatewayKey ? 'set' : 'none' });
      if (v.gatewayKey) data.checkNow(); // logs opendental_ok when it passes
    } else log({ time: new Date().toISOString(), event: 'settings_changed' });
  },
});
try {
  data = createData({ gatewayUrl: env.GATEWAY_URL || 'http://127.0.0.1:8787', gatewayKey: settings.gatewayKey(), demoOnly, log });
  // Managed by the Dashboard: the secret may arrive (or change) later, so don't refuse to start.
  // To do ticks survive a restart in the suite (TDC_CONFIG = the module's own /config folder).
  const tickFile = env.TDC_CONFIG ? path.join(env.TDC_CONFIG, 'data', 'todo-ticks.json') : null;
  app = createApp({ secret: managed ? settings.secret : settings.secret(), data, log, tickFile, flexUrl: () => settings.flexUrl(), teeth: () => settings.teeth() });
} catch (err) {
  console.error(`Cannot start: ${err.message}\nCheck .env: MODULE_SECRET comes from Dashboard → Settings → Modules; GATEWAY_URL and GATEWAY_KEY from the gateway.`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log(`Dental Daysheet ${VERSION}: settings OK (${mode}${managed ? ', settings from the Dashboard' : ''}).`);
  process.exit(0);
}
settings.start();
if (managed && !settings.get().fromFile) console.log('Waiting for the Dashboard to write its module settings (checked every 30 seconds).');
else if (managed && !settings.gatewayKey()) console.log('Switched off in the Dashboard (no gateway key): pages say so until it is switched on.');

// Started by the TrueNAS updater (scripts/runner.js): stop if it goes away, so a
// leftover copy can never hold the port.
const parent = Number(env.TDC_PARENT_PID || 0);
if (parent) {
  setInterval(() => {
    try { process.kill(parent, 0); } catch { process.exit(0); }
  }, 5000).unref();
}

// CONTRACT §1: ask the gateway at startup and every 5 minutes whether it's connected to the
// demo or a real Open Dental. Real while TDC_DEMO_ONLY=on (or none, or unreachable): patient pages stop and show
// "Paused"; /health keeps answering so the host doesn't restart-loop.
// The first check often runs before the gateway listens (the suite starts every part at once):
// data.js then retries every 5 seconds for 2 minutes and logs opendental_ok when it passes, or
// opendental_check_failed only if it still fails after that (#47).
data.checkNow();
setInterval(() => data.checkNow(), 5 * 60 * 1000).unref();

app.listen(port, host, () => {
  console.log(`Dental Daysheet ${VERSION} (${mode}) listening on http://${host}:${port}/`);
});
