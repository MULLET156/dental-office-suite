'use strict';
// Everything HR keeps is encrypted on disk: AES-256-GCM with HR_KEY, from the Dashboard (module.env).
// Each file is bound to its own name, so one file can't be swapped for another. A wrong key opens nothing.
const crypto = require('node:crypto'); const fs = require('node:fs'); const path = require('node:path');
const MAGIC = Buffer.from('HRv1');
const goodKey = (k) => /^[0-9a-f]{64}$/i.test(String(k || ''));

function createVault(dir, hexKey) {
  if (!goodKey(hexKey)) throw new Error('HR_KEY must be 64 hex characters.');
  const key = Buffer.from(hexKey, 'hex');
  for (const d of ['files', 'docs']) fs.mkdirSync(path.join(dir, d), { recursive: true, mode: 0o700 });
  const seal = (name, data) => {
    const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(name));
    const body = Buffer.concat([c.update(data), c.final()]); return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
  };
  const open = (name, buf) => {
    if (buf.length < 32 || !buf.subarray(0, 4).equals(MAGIC)) throw new Error('Not an HR file');
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(4, 16), { authTagLength: 16 }); d.setAAD(Buffer.from(name)); d.setAuthTag(buf.subarray(16, 32));
    return Buffer.concat([d.update(buf.subarray(32)), d.final()]);
  };
  const at = (name) => path.join(dir, name);
  const write = (name, data) => {
    const file = at(name); const tmp = `${file}.tmp`; const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeSync(fd, seal(name, data)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  };
  const read = (name) => open(name, fs.readFileSync(at(name)));
  // The first file made. If it won't open, this key isn't the one the records were saved with.
  if (fs.existsSync(at('key-check.enc'))) { try { read('key-check.enc'); } catch { const e = new Error('HR_KEY doesn’t match the saved files.'); e.code = 'WRONG_KEY'; throw e; } } else {
    if (fs.readdirSync(dir).some((n) => n.endsWith('.enc') || n.endsWith('.log'))) { const e = new Error('Records are here but key-check.enc is missing.'); e.code = 'WRONG_KEY'; throw e; }
    write('key-check.enc', Buffer.from('ok'));
  }
  // A crash can cut the last line of a log short. End it, so the next line starts clean.
  for (const n of ['history.log', 'seals.log']) if (fs.existsSync(at(n))) { const t = fs.readFileSync(at(n)); if (t.length && t[t.length - 1] !== 10) fs.appendFileSync(at(n), '\n'); }
  return {
    list: (d) => fs.readdirSync(at(d)).filter((n) => /^[a-f0-9]{20}\.enc$/.test(n)),
    write, read, exists: (n) => fs.existsSync(at(n)), remove: (n) => fs.rmSync(at(n), { force: true }),
    writeJson: (n, o) => write(n, Buffer.from(JSON.stringify(o))), readJson: (n, dflt) => (fs.existsSync(at(n)) ? JSON.parse(read(n).toString('utf8')) : dflt),
    appendLine: (n, o) => fs.appendFileSync(at(n), `${seal(n, Buffer.from(JSON.stringify(o))).toString('base64')}\n`, { mode: 0o600 }),
    // A line cut short by a crash is skipped, not fatal.
    readLines: (n) => (fs.existsSync(at(n)) ? fs.readFileSync(at(n), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(open(n, Buffer.from(l, 'base64')).toString('utf8'))]; } catch { return []; } }) : []),
  };
}
module.exports = { createVault, goodKey };
