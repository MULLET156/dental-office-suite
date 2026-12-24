'use strict';
// What the Dashboard writes for this module (CONTRACT §8): MODULE_SECRET, HR_KEY, TDC_PRACTICE, and for law updates
// ANTHROPIC_API_KEY and TDC_AI_MODEL, in
// /config/shared/module.env, re-read every 30 seconds. On a laptop they come from .env.
// The secret and the key are never logged or printed.
const fs = require('node:fs'); const { parseEnv } = require('./env');
function createModuleSettings({ env = process.env, file = null, everyMs = 30000, onChange = () => {} } = {}) {
  let last; let cur = {}; let timer = null;
  function refresh() {
    let text = null; if (file) { try { text = fs.readFileSync(file, 'utf8'); } catch { text = null; } }
    if (text === last) return false;
    const first = last === undefined; last = text; const v = text === null ? {} : parseEnv(text); const pick = (k) => String(v[k] || env[k] || '').trim();
    cur = { ai: pick('ANTHROPIC_API_KEY'), model: pick('TDC_AI_MODEL'), secret: pick('MODULE_SECRET'), key: pick('HR_KEY'), practice: pick('TDC_PRACTICE').slice(0, 80) };
    if (!first) onChange(); return true;
  }
  refresh();
  return { get: () => cur, secret: () => cur.secret, key: () => cur.key, practice: () => cur.practice, ai: () => cur.ai, model: () => cur.model, refresh,
    start() { if (file && !timer) { timer = setInterval(refresh, everyMs); timer.unref(); } return this; }, stop() { clearInterval(timer); timer = null; } };
}
module.exports = { createModuleSettings };
