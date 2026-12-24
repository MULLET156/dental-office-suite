'use strict';
// Ordinary, readable copies of finished forms in the owner's own folder (Ryan, 2026-12-23): one folder
// per person, a PDF per form. NOT encrypted: whoever can open the folder can read them.
// Off when the folder isn't there. HR never reads these copies back; its own records stay the original.
const fs = require('node:fs'); const path = require('node:path');
const clean = (x) => String(x).normalize('NFC').replace(/[^\p{L}\p{N} .,_()-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 90) || 'Unnamed';

function createArchive(dir) {
  const on = () => { try { return Boolean(dir) && fs.statSync(dir).isDirectory(); } catch { return false; } };
  return {
    on,
    /** parts: folders. Returns the path inside the archive. Only ever replaces the same form's older copy. */
    save(parts, name, buf) {
      const d = path.join(dir, ...parts.map(clean)); fs.mkdirSync(d, { recursive: true });
      const dot = name.lastIndexOf('.'); const file = path.join(d, `${clean(name.slice(0, dot))}${name.slice(dot)}`); const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, buf); fs.renameSync(tmp, file); return path.relative(dir, file).split(path.sep).join('/');
    },
    has: (rel) => fs.existsSync(path.join(dir, rel)), drop: (rel) => fs.rmSync(path.join(dir, rel), { force: true }),
  };
}
module.exports = { createArchive, clean };
