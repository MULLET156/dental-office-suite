'use strict';
// Shared office settings (CONTRACT §8 "Shared office settings", Ryan 2026-12-15): what more than one
// module uses is set once in the Dashboard and written into every switched-on module's module.env.
// A line that isn't set is removed, so the module falls back to its own default.

const MANAGED = ['TDC_PRACTICE', 'TDC_TEETH', 'TDC_AI_MODEL', 'TDC_MIC', 'TDC_OFFICE_WORDS', 'FLEX_URL'];

// Tooth numbers follow Open Dental (CONTRACT §8, #436; Ryan 2026-12-16): 'fdi' when the gateway's office.json
// says FDI, else 'universal' (unreadable, haderup and palmer too). No switch anywhere.
function teethFrom(files) {
  const o = files && typeof files.officeInfo === 'function' ? files.officeInfo() : null;
  return o && o.teeth === 'fdi' ? 'fdi' : 'universal';
}

// config: lib/config.js; files: ModuleFiles (for gateway/office.json). Returns { LINE: value } for what is set.
function values(config, files) {
  const out = {};
  const name = String(config.data.practiceName || '').replace(/[\r\n]/g, ' ').trim();
  if (name) out.TDC_PRACTICE = name;
  out.TDC_TEETH = teethFrom(files);
  if (config.aiModelId()) out.TDC_AI_MODEL = config.aiModelId(); // newest of the office's family (Ryan 2026-12-24)
  if (config.mic()) out.TDC_MIC = config.mic();
  // One line in module.env: the list's lines joined by the two characters \n.
  if (config.officeWords()) out.TDC_OFFICE_WORDS = config.officeWords().split('\n').join('\\n');
  return out;
}

// files: ModuleFiles; modules: config.data.modules; infoOf(id) → { uses }. Built-in demos and switched-off
// modules get nothing. FLEX_URL goes only to modules that use "flex" (CONTRACT §4, §8).
function sync(files, modules, config, infoOf = () => ({ uses: [] })) {
  const all = values(config, files);
  for (const mod of modules) {
    if (mod.builtIn) continue;
    const on = mod.enabled !== false;
    const want = { ...all };
    if (config.flexUrl() && (infoOf(mod.id).uses || []).includes('flex')) want.FLEX_URL = config.flexUrl();
    const have = files.read(mod.id);
    const changes = {};
    for (const k of MANAGED) {
      const v = on ? want[k] : undefined;
      if (v && have.get(k) !== v) changes[k] = v;
      else if (!v && have.has(k)) changes[k] = null;
    }
    if (Object.keys(changes).length) files.update(mod.id, changes);
  }
}

module.exports = { teethFrom, MANAGED, values, sync };
