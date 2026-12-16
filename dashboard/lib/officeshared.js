'use strict';
// Shared office settings (CONTRACT §8 "Shared office settings", Ryan 2026-12-15): what more than one
// module uses is set once in the Dashboard and written into every switched-on module's module.env.
// A line that isn't set is removed, so the module falls back to its own default.

const MANAGED = ['TDC_PRACTICE', 'TDC_TEETH', 'TDC_AI_MODEL', 'TDC_MIC', 'TDC_OFFICE_WORDS', 'FLEX_URL'];

// config: lib/config.js. Returns { LINE: value } for what is set.
function values(config) {
  const out = {};
  const name = String(config.data.practiceName || '').replace(/[\r\n]/g, ' ').trim();
  if (name) out.TDC_PRACTICE = name;
  if (config.teeth()) out.TDC_TEETH = config.teeth();
  if (config.aiModel()) out.TDC_AI_MODEL = config.aiModel();
  if (config.mic()) out.TDC_MIC = config.mic();
  // One line in module.env: the list's lines joined by the two characters \n.
  if (config.officeWords()) out.TDC_OFFICE_WORDS = config.officeWords().split('\n').join('\\n');
  return out;
}

// files: ModuleFiles; modules: config.data.modules; infoOf(id) → { uses }. Built-in demos and switched-off
// modules get nothing. FLEX_URL goes only to modules that use "flex" (CONTRACT §4, §8).
function sync(files, modules, config, infoOf = () => ({ uses: [] })) {
  const all = values(config);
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

module.exports = { MANAGED, values, sync };
