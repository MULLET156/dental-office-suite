'use strict';
// A module's id changed (Ryan, 2026-12-12: Voice Charting → Treatment Planner, `voice` →
// `planner`). Once, at start: everything the office saved under the old id moves to the new
// one, so nothing has to be set up again:
//   config.json    the module's entry (name too, if it still had the old one), module order,
//                  per-role home tiles and hidden tiles
//   users.json     each person's own home order and hidden tiles
//   module-settings/<old>/   → <new>/  (module.env with its secret and gateway key, update.json)
// The office installer's setup does the same for the module's own data folder. Nothing is
// logged but the two ids.
const fs = require('node:fs');
const path = require('node:path');

const RENAMES = [
  { from: 'voice', to: 'planner', oldName: 'Voice Charting', name: 'Treatment Planner' },
  // Office Tasks (Ryan, 2026-12-12, #56/#102): the module and its standalone-app link. The link
  // keeps its address, tile token and roles; the app's tiles keep who sees them.
  { from: 'maintenance', to: 'tasks', oldName: 'Maintenance Tracker', name: 'Office Tasks' },
];

function renameKey(k, from, to) { return k.startsWith(`${from}/`) ? `${to}/${k.slice(from.length + 1)}` : k; }

function renameModules({ config, users, modulesDir, log = () => {} }) {
  const done = [];
  for (const { from, to, oldName, name } of RENAMES) {
    let changed = false;
    const d = config.data;
    const m = d.modules.find((x) => x.id === from);
    if (m && !d.modules.some((x) => x.id === to)) {
      m.id = to;
      if (!m.name || m.name === oldName) m.name = name;
      changed = true;
    }
    const l = (d.links || []).find((x) => x.id === from);
    if (l) {
      if (d.links.some((x) => x.id === to)) d.links = d.links.filter((x) => x.id !== to || x.url || x.token); // the empty default made for the new id
      if (!d.links.some((x) => x.id === to)) { l.id = to; if (!l.name || l.name === oldName) l.name = name; changed = true; }
    }
    if (Array.isArray(d.moduleOrder) && d.moduleOrder.includes(from)) {
      d.moduleOrder = d.moduleOrder.includes(to) ? d.moduleOrder.filter((x) => x !== from) : d.moduleOrder.map((x) => (x === from ? to : x));
      changed = true;
    }
    const tr = d.tileRoles || {};
    for (const k of Object.keys(tr)) if (k.startsWith(`${from}/`)) { tr[renameKey(k, from, to)] = tr[k]; delete tr[k]; changed = true; }
    if ((d.hiddenTiles || []).some((k) => k.startsWith(`${from}/`))) { d.hiddenTiles = d.hiddenTiles.map((k) => renameKey(k, from, to)); changed = true; }
    if (changed) config.save();

    for (const u of users.list()) {
      const h = u.home;
      if (!h || ![...(h.order || []), ...(h.hidden || [])].some((k) => k.startsWith(`${from}/`))) continue;
      users.update(u.username, { home: { order: (h.order || []).map((k) => renameKey(k, from, to)), hidden: (h.hidden || []).map((k) => renameKey(k, from, to)) } });
      changed = true;
    }

    if (modulesDir) {
      const a = path.join(modulesDir, from);
      const b = path.join(modulesDir, to);
      if (fs.existsSync(a) && !fs.existsSync(b)) {
        try { fs.renameSync(a, b); changed = true; } catch (e) { log(JSON.stringify({ event: 'module_rename_failed', from, to, code: e.code })); }
      }
    }
    if (changed) { done.push(`${from}→${to}`); log(JSON.stringify({ event: 'module_renamed', from, to })); }
  }
  return done;
}

module.exports = { renameModules, RENAMES };
