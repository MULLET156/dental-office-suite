'use strict';
// Office Tasks' own data: one JSON file, data/tasks.json (TrueNAS: /config/data/tasks.json).
// The same three collections as the Hostinger app, so its Full backup imports as it is:
//   tasks     the checklist: name, frequency, days, quarters, due-by date, subtasks and their ticks,
//             order, on/off, the last time it was done
//   log       one entry per completion: date, who (initials and login name), optional note
//   settings  rules (due soon windows), resets (when a list was last reset), clinic (days, only
//             used when the Dashboard doesn't send its office days), tiles (not used here)
// No patient data. Writes go to a temporary file that is then renamed over the old one, so a crash
// never leaves half a file; the previous copy is kept as tasks.json.bak.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const COLLECTIONS = ['tasks', 'log', 'settings'];
const MAX_DOC = 262144; // 256 KB per document, as on Hostinger
const ID_RE = /^[A-Za-z0-9_\-.~:@+]{1,191}$/;

class Refused extends Error {
  constructor(message) { super(message); this.code = 'invalid_argument'; }
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (d) => d !== null && typeof d === 'object' && !Array.isArray(d);

function colOk(c) {
  if (!COLLECTIONS.includes(c)) throw new Refused('Unknown collection.');
  return c;
}
function idOk(id) {
  if (typeof id !== 'string' || !ID_RE.test(id) || id === '.' || id === '..') throw new Refused('Bad document id.');
  return id;
}
function dataOk(d) {
  if (!isObj(d)) throw new Refused('Document must be an object.');
  if (Buffer.byteLength(JSON.stringify(d)) > MAX_DOC) throw new Refused('Document too large.');
  return d;
}

function createStore({ dir, file: fileName = 'tasks.json' }) {
  const file = path.join(dir, fileName);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let db = { version: 1, rev: 0, docs: { tasks: {}, log: {}, settings: {} } };
  if (fs.existsSync(file)) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || parsed.version !== 1 || !isObj(parsed.docs)) throw new Error(`${file} is not an Office Tasks data file.`);
    db = { version: 1, rev: Number(parsed.rev) || 0, docs: { tasks: {}, log: {}, settings: {}, ...parsed.docs } };
  }

  function save() {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
    fs.renameSync(tmp, file);
  }

  const rev = () => db.rev;
  function get(col, id) {
    const d = db.docs[colOk(col)][idOk(id)];
    return d === undefined ? null : clone(d);
  }
  /**
   * The documents of one collection, as [{id, data}]. Like the Hostinger app, only "at" (an ISO
   * time) can be filtered or sorted on; without an order they come sorted by id.
   */
  function query(col, { where = [], orderBy = null, limit = 1000 } = {}) {
    const docs = db.docs[colOk(col)];
    let out = Object.keys(docs).map((id) => ({ id, data: docs[id] }));
    for (const w of where || []) {
      if (!Array.isArray(w) || w.length !== 3 || w[0] !== 'at' || typeof w[1] !== 'string' || typeof w[2] !== 'string') throw new Refused('Unsupported filter.');
      const [, op, v] = w;
      const test = { '<': (a) => a < v, '<=': (a) => a <= v, '>': (a) => a > v, '>=': (a) => a >= v, '==': (a) => a === v }[op];
      if (!test) throw new Refused('Unsupported filter.');
      out = out.filter((d) => typeof d.data.at === 'string' && test(d.data.at.slice(0, 64)));
    }
    if (orderBy) {
      if (!Array.isArray(orderBy) || orderBy[0] !== 'at') throw new Refused('Unsupported order.');
      const dir = orderBy[1] === 'desc' ? -1 : 1;
      const at = (d) => (typeof d.data.at === 'string' ? d.data.at.slice(0, 64) : null);
      out.sort((a, b) => {
        const x = at(a); const y = at(b);
        // SQL sorts NULL first going up, last going down.
        if (x !== y) { if (x === null) return -dir; if (y === null) return dir; return x < y ? -dir : dir; }
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    } else out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const n = Math.max(1, Math.min(1000, Number(limit) || 1000));
    return out.slice(0, n).map((d) => ({ id: d.id, data: clone(d.data) }));
  }

  // Writes. Each returns the new rev; apply() runs several and saves once.
  function applyOne(w) {
    const col = colOk(w.col);
    if (w.op === 'set') { db.docs[col][idOk(w.id)] = clone(dataOk(w.data)); return true; }
    if (w.op === 'update') {
      const id = idOk(w.id); const patch = dataOk(w.data);
      const cur = db.docs[col][id];
      if (cur === undefined) return false;
      const next = { ...cur, ...clone(patch) }; // top-level fields replace, as on Hostinger
      dataOk(next);
      db.docs[col][id] = next;
      return true;
    }
    if (w.op === 'delete') { delete db.docs[col][idOk(w.id)]; return true; }
    throw new Refused('Bad write.');
  }
  /** Several writes at once: all are checked first, then written and saved together. */
  function apply(writes) {
    if (!Array.isArray(writes) || !writes.length) throw new Refused('Bad write list.');
    for (const w of writes) {
      if (!w || !['set', 'update', 'delete'].includes(w.op)) throw new Refused('Bad write.');
      colOk(w.col); idOk(w.id); if (w.op !== 'delete') dataOk(w.data);
    }
    const before = JSON.stringify(db.docs);
    const results = [];
    try {
      for (const w of writes) results.push(applyOne(w));
    } catch (err) { db.docs = JSON.parse(before); throw err; }
    db.rev += 1;
    save();
    return { rev: db.rev, results };
  }
  const set = (col, id, data) => apply([{ op: 'set', col, id, data }]).rev;
  function update(col, id, data) { const r = apply([{ op: 'update', col, id, data }]); return r.results[0] ? r.rev : null; }
  const del = (col, id) => apply([{ op: 'delete', col, id }]).rev;
  function add(col, data) {
    const id = crypto.randomBytes(10).toString('hex');
    return { id, rev: set(col, id, data) };
  }
  const count = (col) => Object.keys(db.docs[colOk(col)]).length;
  /** Everything, for tiles and the sched code (copies). */
  const all = (col) => Object.entries(db.docs[colOk(col)]).map(([id, data]) => ({ id, ...clone(data) }));

  return { file, rev, get, query, apply, set, update, delete: del, add, count, all };
}

module.exports = { createStore, Refused, COLLECTIONS, ID_RE, isObj };
