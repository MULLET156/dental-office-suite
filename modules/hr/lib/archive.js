'use strict';
// Ordinary, readable copies of finished forms in the owner's own folder (Ryan, 2026-12-23): one folder
// per person (Last, First), a PDF per form; people who left are under _Archived (#612). NOT encrypted: whoever can open the folder can read them.
// Off when the folder isn't there. HR never opens these copies again; its own records stay the original.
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
    /** Moves one person's folder, also the files HR didn't put there. A half-finished move carries on next time. */
    move(from, to) {
      const abs = (r) => path.join(dir, ...r.split('/').map(clean)); const a = abs(from); const z = abs(to); if (!fs.existsSync(a)) return;
      const walk = (x, y) => { if (!fs.existsSync(y)) { fs.mkdirSync(path.dirname(y), { recursive: true }); fs.renameSync(x, y); return; } if (fs.statSync(x).isDirectory()) { for (const n of fs.readdirSync(x)) walk(path.join(x, n), path.join(y, n)); fs.rmdirSync(x); } else fs.renameSync(x, y); };
      walk(a, z);
    },
    has: (rel) => fs.existsSync(path.join(dir, rel)), drop: (rel) => fs.rmSync(path.join(dir, rel), { force: true }),
  };
}
module.exports = { createArchive, clean };
