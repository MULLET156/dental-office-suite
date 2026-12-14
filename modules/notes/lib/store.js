'use strict';
// The module's own records (CONTRACT §8): drafts waiting for Confirm, the
// history of what was written (who dictated, who confirmed, PatNum, ProcNums,
// codes; never note text or names), and settings. Nothing copied from Open
// Dental is kept here. Files live in DATA_DIR (default ./data), never committed.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_SETTINGS = { model: '', words: '' };
const MAX_HISTORY = 2000;

function createStore({ dir, draftHours = 72, now = () => Date.now() }) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const files = {
    drafts: path.join(dir, 'drafts.json'),
    history: path.join(dir, 'history.json'),
    settings: path.join(dir, 'settings.json'),
    // Signing record (dental-office-suite#5): who tapped Sign, when, which note, a fingerprint
    // (SHA-256) of the exact text they saw, and Open Dental's answer. Never trimmed. No note
    // text: the signed note itself, and its earlier versions, stay in Open Dental.
    signatures: path.join(dir, 'signatures.json'),
    // Learning usuals (Ryan, 2026-12-13): per login, which option was in confirmed notes for each
    // pick (label, option, time) and the usuals the provider said Yes to. No patients, no text.
    learning: path.join(dir, 'learning.json'),
  };

  function read(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
  }
  function write(file, data) {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  let drafts = read(files.drafts, {});
  let history = read(files.history, []);
  let settings = { ...DEFAULT_SETTINGS, ...read(files.settings, {}) };
  let signatures = read(files.signatures, []);
  let learning = read(files.learning, { picks: {}, usuals: {}, kept: {} });
  for (const k of ['picks', 'usuals', 'kept']) if (!learning[k] || typeof learning[k] !== 'object') learning[k] = {};

  // Drafts that nobody confirmed are deleted after draftHours.
  function prune() {
    const cutoff = now() - draftHours * 3600 * 1000;
    let changed = false;
    for (const [id, d] of Object.entries(drafts)) {
      if (Date.parse(d.updatedAt || d.createdAt) < cutoff) { delete drafts[id]; changed = true; }
    }
    if (changed) write(files.drafts, drafts);
  }
  prune();

  const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : x);

  return {
    newId: () => crypto.randomBytes(9).toString('base64url'),
    listDrafts() { prune(); return Object.values(drafts).map(clone).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))); },
    getDraft(id) { prune(); return typeof id === 'string' && Object.hasOwn(drafts, id) ? clone(drafts[id]) : null; },
    saveDraft(d) { drafts[d.id] = clone(d); write(files.drafts, drafts); return clone(d); },
    deleteDraft(id) { if (Object.hasOwn(drafts, id)) { delete drafts[id]; write(files.drafts, drafts); } },
    addHistory(entry) {
      history.unshift(clone(entry));
      if (history.length > MAX_HISTORY) history = history.slice(0, MAX_HISTORY);
      write(files.history, history);
    },
    listHistory({ user, limit = 100 } = {}) { return history.filter((h) => !user || h.dictatedBy?.user === user || h.confirmedBy?.user === user).slice(0, limit).map(clone); },
    addSignature(entry) { signatures.unshift(clone(entry)); write(files.signatures, signatures); },
    listSignatures({ limit = 200 } = {}) { return signatures.slice(0, limit).map(clone); },
    getLearning: (user) => ({ picks: clone(learning.picks[user] || []), usuals: { ...(learning.usuals[user] || {}) }, kept: { ...(learning.kept[user] || {}) } }),
    addPicks(user, picks, at = now()) {
      const cutoff = at - 60 * 86400 * 1000;
      const list = (learning.picks[user] || []).filter((x) => x.at >= cutoff);
      for (const p of picks) list.push({ label: String(p.label).slice(0, 80), choice: String(p.choice).slice(0, 200), at });
      learning.picks[user] = list.slice(-2000);
      write(files.learning, learning);
    },
    setUsual(user, label, choice) {
      learning.usuals[user] = { ...(learning.usuals[user] || {}), [label]: choice };
      if (learning.kept[user]) delete learning.kept[user][label];
      write(files.learning, learning);
    },
    keepUsual(user, label, choice) {
      learning.kept[user] = { ...(learning.kept[user] || {}), [label]: choice };
      write(files.learning, learning);
    },
    getSettings: () => ({ ...settings }),
    saveSettings(s) { settings = { ...settings, ...s }; write(files.settings, settings); return { ...settings }; },
    prune,
  };
}

module.exports = { createStore };
