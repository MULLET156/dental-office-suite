'use strict';
// HR's records, all encrypted (vault.js):
//   people.enc        one record per person         licenses.enc   licenses and certificates
//   medical.enc       the owner-only part          settings.enc   the kinds of license
//   files/<id>.enc    pictures and PDFs            history.log    who did what (one encrypted line each)
//   papers.enc        manual, policies, job descriptions with every version, and files waiting to be filed
//   laws.enc          law updates, suggested wording, and the office's own wording (laws.js)
//   docs/<id>.enc     one file per form: its wording, answers, signatures and history
//   seals.log         one line per signature, only ever added to (the check copy of each seal)
const crypto = require('node:crypto'); const { createVault } = require('./vault');
const newId = () => crypto.randomBytes(10).toString('hex'); const clone = (v) => JSON.parse(JSON.stringify(v));

// The starting list. `medical` kinds are owner-only. `adds`: each entry stands on its own (hours), it doesn't replace the last one.
const KINDS = [
  { id: 'cpr', name: 'CPR / BLS' }, { id: 'dental', name: 'Oregon dental license' }, { id: 'hygiene', name: 'Oregon dental hygiene license' },
  { id: 'dea', name: 'DEA registration' }, { id: 'radiography', name: 'Radiography certificate' }, { id: 'efda', name: 'EFDA certificate' },
  { id: 'anesthesia', name: 'Local anesthesia permit' }, { id: 'nitrous', name: 'Nitrous oxide permit' }, { id: 'ce', name: 'Continuing education hours', adds: true, hours: true },
  { id: 'hepb', name: 'Hepatitis B vaccination', medical: true },
].map((k) => ({ on: true, ...k }));

const ID = /^[a-f0-9]{20}$/;
/** A record the way the forms see it. */
const asSigner = (x) => x && { ...x, user: x.login || null, left: x.status === 'former', kind: x.status === 'applicant' ? 'applicant' : x.temp ? 'temp' : 'employee' };

function createStore({ dir, key }) {
  const v = createVault(dir, key);
  const part = (name) => { let list = v.readJson(name, []); return {
    all: () => clone(list), get: (id) => { const x = list.find((q) => q.id === id); return x ? clone(x) : null; },
    save(x) { const next = clone(list); const i = next.findIndex((q) => q.id === x.id); const y = { ...clone(x), rev: (x.rev || 0) + 1 }; if (i < 0) next.push(y); else next[i] = y; v.writeJson(name, next); list = next; return clone(y); },
    remove(id) { const next = list.filter((q) => q.id !== id); v.writeJson(name, next); list = next; },
  }; };
  let settings = v.readJson('settings.enc', { kinds: KINDS, seen: {} }); const history = v.readLines('history.log'); const people = part('people.enc');
  const docs = new Map(v.list('docs').map((n) => { const d = v.readJson(`docs/${n}`); return [d.id, d]; })); const seals = v.readLines('seals.log'); let laws = v.readJson('laws.enc', {}); let papers = v.readJson('papers.enc', {}); let signups = v.readJson('signups.enc', { list: [] });
  return {
    newId, people, licenses: part('licenses.enc'), medical: part('medical.enc'),
    settings: () => clone(settings), saveSettings(s) { v.writeJson('settings.enc', s); settings = clone(s); },
    signups: () => clone(signups), saveSignups(x) { v.writeJson('signups.enc', x); signups = clone(x); },
    kind: (id) => settings.kinds.find((k) => k.id === id) || null,
    saveFile(buf) { const id = newId(); v.write(`files/${id}.enc`, buf); return id; }, readFile: (id) => v.read(`files/${id}.enc`), removeFile: (id) => v.remove(`files/${id}.enc`),
    // ---------- forms (flow.js) ----------
    forms: {
      newId, person: (id) => asSigner(people.get(id)), people: () => people.all().map(asSigner), settings: () => clone(settings), saveSettings(x) { v.writeJson('settings.enc', x); settings = clone(x); },
      papers: () => clone(papers), savePapers(x) { v.writeJson('papers.enc', x); papers = clone(x); },
      laws: () => clone(laws), saveLaws(x) { v.writeJson('laws.enc', x); laws = clone(x); },
      docs: () => [...docs.values()], // read-only use: callers must not change these
      doc: (id) => (ID.test(String(id)) && docs.has(id) ? clone(docs.get(id)) : null),
      saveDoc(d) { d.rev = (d.rev || 0) + 1; v.writeJson(`docs/${d.id}.enc`, d); docs.set(d.id, clone(d)); return d; },
      deleteDoc(id) { const d = docs.get(id); if (!d) return; v.remove(`docs/${id}.enc`); d.files.forEach((f) => v.remove(`files/${id}-${f.n}.enc`)); docs.delete(id); },
      logSeal(l) { v.appendLine('seals.log', l); seals.push(l); }, seals: (id) => seals.filter((l) => l.doc === id),
      saveFile: (id, n, buf) => v.write(`files/${id}-${n}.enc`, buf), readFile: (id, n) => v.read(`files/${id}-${Number(n)}.enc`),
    },
    log(e) { v.appendLine('history.log', e); history.push(e); }, history: () => history,
  };
}
module.exports = { createStore, KINDS, ID };
