#!/usr/bin/env node
'use strict';
/**
 * Makes the Office Tasks settings file for the office server (TrueNAS).
 *
 *   node scripts/init.js /config            writes /config/.env (office: demo or real)
 *   node scripts/init.js /config --force    replaces an existing one
 *
 * It fills in a new random MODULE_SECRET; enter the same secret in the Dashboard
 * (Settings -> Modules -> tasks) so the two match. Office Tasks doesn't use
 * Open Dental, so there is no gateway key. Nothing is printed except the file's path.
 * In the one-file install the Dashboard writes the secret itself (CONTRACT §8).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function settingsText(secret) {
  return `# Office Tasks settings on the office server. Only the owner can read this file.
# Never paste its values into GitHub, email or chat.
# Office Tasks doesn't use Open Dental, so it needs no gateway key (CONTRACT §1).
PORT=3107

# Shared with the Dashboard (Settings -> Modules -> tasks -> Secret). Made for you.
MODULE_SECRET=${secret}
`;
}

function init(dir, { force = false } = {}) {
  const file = path.join(dir, '.env');
  if (fs.existsSync(file) && !force) throw new Error(`${file} already exists. Add --force to replace it (this makes a new MODULE_SECRET).`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, settingsText(crypto.randomBytes(32).toString('hex')), { mode: 0o600 });
  fs.chmodSync(file, 0o600);
  return file;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) { console.error('Usage: node scripts/init.js <config folder> [--force]'); process.exit(1); }
  try {
    const file = init(path.resolve(dir), { force: args.includes('--force') });
    console.log(`Wrote ${file}. Next: enter the same secret in the Dashboard (Settings -> Modules -> tasks).`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { init, settingsText };
