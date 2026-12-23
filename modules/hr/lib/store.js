'use strict';
// HR's own data, on the office server only:
//   people.json          team members and applicants (name, job title, Dashboard login)
//   settings.json        this module's settings
//   docs/<id>.json       one file per form: the form as it was worded, the answers, signatures, history
//   files/<id>/<n>       scans attached to a form
//   seals.log            one line per signature, only ever added to (the check copy of each seal)
// Files are written to a temporary name and renamed, so a crash never leaves half a file.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ID = /^[a-f0-9]{20}$/;
const newId = () => crypto.randomBytes(10).toString('hex');
const clone = (v) => JSON.parse(JSON.stringify(v));

function createStore({ dir }) {
  const docsDir = path.join(dir, 'docs'); const filesDir = path.join(dir, 'files');
  for (const d of [dir, docsDir, filesDir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const write = (file, obj) => {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const read = (file, dflt) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : dflt);
  const peopleFile = path.join(dir, 'people.json'); const settingsFile = path.join(dir, 'settings.json'); const sealFile = path.join(dir, 'seals.log');
  let people = read(peopleFile, []); let settings = read(settingsFile, {});
  const docs = new Map();
  for (const n of fs.readdirSync(docsDir)) if (/^[a-f0-9]{20}\.json$/.test(n)) { const d = read(path.join(docsDir, n)); docs.set(d.id, d); }

  return {
    dir, newId,
    people: () => clone(people),
    person: (id) => { const x = people.find((q) => q.id === id); return x ? clone(x) : null; },
    savePerson(x) {
      const i = people.findIndex((q) => q.id === x.id); const next = clone(people);
      if (i < 0) next.push(clone(x)); else next[i] = clone(x);
      write(peopleFile, next); people = next; return x;
    },
    settings: () => clone(settings),
    saveSettings(s) { write(settingsFile, s); settings = clone(s); },
    docs: () => [...docs.values()], // read-only use: callers must not change these
    doc: (id) => (ID.test(String(id)) && docs.has(id) ? clone(docs.get(id)) : null),
    saveDoc(d) { d.rev = (d.rev || 0) + 1; write(path.join(docsDir, `${d.id}.json`), d); docs.set(d.id, clone(d)); return d; },
    deleteDoc(id) { if (!ID.test(id)) return; fs.rmSync(path.join(docsDir, `${id}.json`), { force: true }); fs.rmSync(path.join(filesDir, id), { recursive: true, force: true }); docs.delete(id); },
    logSeal(line) { fs.appendFileSync(sealFile, `${JSON.stringify(line)}\n`, { mode: 0o600 }); },
    seals(docId) {
      if (!fs.existsSync(sealFile)) return [];
      return fs.readFileSync(sealFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.doc === docId);
    },
    saveFile(docId, n, buf) { const d = path.join(filesDir, docId); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(d, String(n)), buf, { mode: 0o600, flag: 'wx' }); },
    readFile: (docId, n) => fs.readFileSync(path.join(filesDir, docId, String(Number(n)))),
  };
}
module.exports = { createStore, ID };
