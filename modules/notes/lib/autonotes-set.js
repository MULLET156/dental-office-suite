'use strict';
// The office's reviewed Auto Notes (lib/tdc-autonotes.json) as the gateway's autonotes_install
// wants them (opendental-claude#138): only the Open Dental fields; prompts marked od:false
// (Smart Notes only) are left out; every Auto Note goes into Ryan's "Smart Notes" folder.
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = 'Smart Notes';
const FILE = path.join(__dirname, 'tdc-autonotes.json');

function installSet(file = FILE) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const prompts = d.prompts.filter((p) => p.od !== false).map((p) => ({
    Descript: p.Descript, ControlType: p.ControlType, ControlLabel: p.ControlLabel, ControlOptions: p.ControlOptions || '',
  }));
  const autonotes = d.autonotes.map((a) => ({ AutoNoteName: a.AutoNoteName, MainText: a.MainText, folder: FOLDER }));
  return { prompts, autonotes, version: d.version };
}

/** The gateway's answer in plain words for the Settings card. */
function describe(r) {
  const p = (r && r.autonotes) || r || {};
  const c = p.counts || {};
  const list = (x) => (Array.isArray(x) ? x.map((y) => (typeof y === 'string' ? y : y.name)) : []);
  return {
    mode: p.mode || 'dry_run',
    add: { folders: c.folders || 0, prompts: c.prompts || 0, autonotes: c.autonotes || 0 },
    same: { prompts: list(p.prompts && p.prompts.same).length, autonotes: list(p.autonotes && p.autonotes.same).length },
    differs: [...list(p.prompts && p.prompts.differs), ...list(p.autonotes && p.autonotes.differs)].slice(0, 30),
    // An older gateway (before 0.51.0) ignores update: it says nothing about it, and leaves them as they are.
    canUpdate: p.update === true,
    updated: p.updated ? { prompts: list(p.updated.prompts).length, autonotes: list(p.updated.autonotes).length } : { prompts: 0, autonotes: 0 },
    created: p.created || null,
  };
}

module.exports = { installSet, describe, FOLDER };
