'use strict';
// HR's records, all encrypted (vault.js):
//   people.enc        one record per person         licenses.enc   licenses and certificates
//   medical.enc       the owner-only part          settings.enc   the kinds of license
//   files/<id>.enc    pictures and PDFs            history.log    who did what (one encrypted line each)
const crypto = require('node:crypto'); const { createVault } = require('./vault');
const newId = () => crypto.randomBytes(10).toString('hex'); const clone = (v) => JSON.parse(JSON.stringify(v));

// The starting list. `medical` kinds are owner-only. `adds`: each entry stands on its own (hours), it doesn't replace the last one.
const KINDS = [
  { id: 'cpr', name: 'CPR / BLS' }, { id: 'dental', name: 'Oregon dental license' }, { id: 'hygiene', name: 'Oregon dental hygiene license' },
  { id: 'dea', name: 'DEA registration' }, { id: 'radiography', name: 'Radiography certificate' }, { id: 'efda', name: 'EFDA certificate' },
  { id: 'anesthesia', name: 'Local anesthesia permit' }, { id: 'nitrous', name: 'Nitrous oxide permit' }, { id: 'ce', name: 'Continuing education hours', adds: true, hours: true },
  { id: 'hepb', name: 'Hepatitis B vaccination', medical: true },
].map((k) => ({ on: true, ...k }));

function createStore({ dir, key }) {
  const v = createVault(dir, key);
  const part = (name) => { let list = v.readJson(name, []); return {
    all: () => clone(list), get: (id) => { const x = list.find((q) => q.id === id); return x ? clone(x) : null; },
    save(x) { const next = clone(list); const i = next.findIndex((q) => q.id === x.id); const y = { ...clone(x), rev: (x.rev || 0) + 1 }; if (i < 0) next.push(y); else next[i] = y; v.writeJson(name, next); list = next; return clone(y); },
    remove(id) { const next = list.filter((q) => q.id !== id); v.writeJson(name, next); list = next; },
  }; };
  let settings = v.readJson('settings.enc', { kinds: KINDS, seen: {} }); const history = v.readLines('history.log');
  return {
    newId, people: part('people.enc'), licenses: part('licenses.enc'), medical: part('medical.enc'),
    settings: () => clone(settings), saveSettings(s) { v.writeJson('settings.enc', s); settings = clone(s); },
    kind: (id) => settings.kinds.find((k) => k.id === id) || null,
    saveFile(buf) { const id = newId(); v.write(`files/${id}.enc`, buf); return id; }, readFile: (id) => v.read(`files/${id}.enc`), removeFile: (id) => v.remove(`files/${id}.enc`),
    log(e) { v.appendLine('history.log', e); history.push(e); }, history: () => history,
  };
}
module.exports = { createStore, KINDS, ID: /^[a-f0-9]{20}$/ };
