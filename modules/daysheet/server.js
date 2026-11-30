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

loadEnv(process.env.TDC_CONFIG ? path.join(process.env.TDC_CONFIG, '.env') : path.join(__dirname, '.env'));
const env = process.env;

const stage = String(env.TDC_STAGE || '').trim().toLowerCase();
if (stage !== 'design' && stage !== 'live') {
  console.error('Cannot start: TDC_STAGE must be "design" or "live". Copy .env.example to .env and fill it in.');
  process.exit(1);
}
const port = Number(env.PORT || 3101);
// CONTRACT §1: in the live stage the module listens on 127.0.0.1 only.
const host = stage === 'live' ? '127.0.0.1' : env.HOST || '127.0.0.1';
const log = (o) => console.log(JSON.stringify(o));

// CONTRACT §8: the Dashboard's module.env, if this copy has one (TrueNAS: /config/shared).
const sharedFile = env.TDC_SHARED_ENV || (env.TDC_CONFIG ? path.join(env.TDC_CONFIG, 'shared', 'module.env') : null);
const managed = Boolean(sharedFile && fs.existsSync(path.dirname(sharedFile)));
let app; let data;
const settings = createModuleSettings({
  env,
  file: managed ? sharedFile : null,
  onChange: (v) => {
    if (!data) return;
    // Never log the values: only what changed.
    if (data.setGatewayKey(v.gatewayKey)) {
      log({ time: new Date().toISOString(), event: 'settings_changed', gateway_key: v.gatewayKey ? 'set' : 'none' });
      if (v.gatewayKey) data.checkNow().then((g) => g.ok && log({ time: new Date().toISOString(), event: 'stage_ok', stage, gateway_version: g.gateway.version, fake: g.gateway.fake }));
    } else log({ time: new Date().toISOString(), event: 'settings_changed' });
  },
});
try {
  data = createData({ gatewayUrl: env.GATEWAY_URL || 'http://127.0.0.1:8787', gatewayKey: settings.gatewayKey(), stage, log });
  // Managed by the Dashboard: the secret may arrive (or change) later, so don't refuse to start.
  app = createApp({ secret: managed ? settings.secret : settings.secret(), stage, data, log });
} catch (err) {
  console.error(`Cannot start: ${err.message}\nCheck .env: MODULE_SECRET comes from Dashboard → Settings → Modules; GATEWAY_URL and GATEWAY_KEY from the gateway.`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log(`Dental Daysheet ${VERSION}: settings OK (${stage} stage${managed ? ', settings from the Dashboard' : ''}).`);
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

// CONTRACT §1: check the gateway's stage at startup and every 5 minutes. If it
// doesn't match TDC_STAGE (or can't be reached), patient pages stop and show
// "Paused"; /health keeps answering so the host doesn't restart-loop.
data.checkNow().then((g) => {
  if (data.isOff()) return;
  if (g.ok) log({ time: new Date().toISOString(), event: 'stage_ok', stage, gateway_version: g.gateway.version, fake: g.gateway.fake });
  else console.error(`Gateway check failed: ${g.reason} Patient pages are paused until it passes (checked again every 5 minutes).`);
});
setInterval(() => data.checkNow(), 5 * 60 * 1000).unref();

app.listen(port, host, () => {
  console.log(`Dental Daysheet ${VERSION} (${stage} stage) listening on http://${host}:${port}/`);
});
