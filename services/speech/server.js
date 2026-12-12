#!/usr/bin/env node
'use strict';
// The speech service: `npm start` (Windows: `node server.js`). See lib/service.js.
const path = require('node:path');
const configDir = process.env.TDC_CONFIG_DIR || __dirname;
require('./lib/env').loadEnv(path.join(configDir, '.env'));
if (process.argv.includes('--check')) { console.log('ok'); process.exit(0); } // nothing to set up
const { createWhisper } = require('./lib/engine');
const { createService } = require('./lib/service');

const dataDir = path.join(configDir, 'data');
const engine = createWhisper({ dir: path.join(dataDir, 'models'), log: (l) => console.log(l) });
const service = createService({ engine, dataDir, version: require('./package.json').version });
const port = Number(process.env.PORT || 3110);
service.listen(port, process.env.HOST || '127.0.0.1').then(() => {
  console.log(JSON.stringify({ time: new Date().toISOString(), event: 'listening', port }));
  service.resume();
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { engine.stop(); process.exit(0); });
