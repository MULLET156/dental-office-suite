'use strict';
// Claude model as option buttons (#598, Ryan 2026-12-23: "so it isn't typed in wrong"), and each button follows
// its family's newest model (Ryan 2026-12-24: "we want the model to change as anthropic updates to a new model").
// The office saves a family (sonnet, opus, haiku); the Dashboard writes the newest model of that family that the
// Anthropic key can use as TDC_AI_MODEL, rechecked every 30 minutes (the key's model list is free).
// Fallback IDs from https://platform.claude.com/docs/en/models/overview (read 2026-12-24), used only until the
// key's list has been read once.

const API = 'https://api.anthropic.com/v1';

const FAMILIES = [
  { id: 'sonnet', name: 'Sonnet', line: 'Good for everyday work, lower cost. Suggested.', fallback: 'claude-sonnet-5-6' },
  { id: 'opus', name: 'Opus', line: 'Stronger, about twice the price of Sonnet.', fallback: 'claude-opus-5-6' },
  { id: 'haiku', name: 'Haiku', line: 'Fastest and cheapest, for simple jobs.', fallback: 'claude-haiku-5-5' },
];
const DEFAULT_FAMILY = 'sonnet';

// Anything naming a family ("Opus5.6", "claude-opus-5-6", "opus") → that family; anything else → ''.
function normalize(raw) {
  const m = /(opus|sonnet|haiku)/i.exec(String(raw || ''));
  return m ? m[1].toLowerCase() : '';
}

// "claude-opus-5-6" → "Opus 5.6".
function nameOf(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(String(id || ''));
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : String(id || '');
}

// The newest model of a family in the key's list. Anthropic lists the newest first; plain IDs
// (claude-opus-5-6) are preferred over dated snapshots of the same model.
function newest(family, ids) {
  if (!family || !Array.isArray(ids)) return '';
  const fam = ids.filter((id) => id.startsWith(`claude-${family}-`));
  return fam.find((id) => /^claude-[a-z]+-\d+(-\d{1,2})?$/.test(id)) || fam[0] || '';
}

// The models this key can use, newest first, cached 30 minutes. null = couldn't ask (no key, offline, error).
class KeyModels {
  constructor({ fetchImpl = globalThis.fetch, now = () => Date.now(), ttlMs = 30 * 60 * 1000 } = {}) {
    this.fetchImpl = fetchImpl; this.now = now; this.ttlMs = ttlMs; this.cache = null;
  }
  async get(key) {
    if (!key) return null;
    const tag = require('node:crypto').createHash('sha256').update(key).digest('hex').slice(0, 16);
    if (this.cache && this.cache.tag === tag && this.now() - this.cache.at < this.ttlMs) return this.cache.ids;
    let ids = null;
    try {
      const res = await this.fetchImpl(`${API}/models?limit=100`, { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(5000) });
      if (res.status === 200) {
        const body = await res.json();
        const data = (body?.data || []).filter((m) => m && m.id);
        if (data.every((m) => m.created_at)) data.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        ids = data.map((m) => String(m.id));
      }
    } catch { /* offline: keep what was known */ }
    this.cache = { tag, at: this.now(), ids };
    return ids;
  }
}

// The buttons: one per family this key can use (all of them when the list is unknown), with the model it uses now.
function choices(resolved, keyIds) {
  return FAMILIES.filter((f) => !keyIds || newest(f.id, keyIds))
    .map((f) => ({ ...f, now: (keyIds && newest(f.id, keyIds)) || resolved[f.id] || f.fallback }));
}

// Why the saved family won't work, or ''. keyIds null = can't tell.
function problem(family, keyIds) {
  if (!keyIds) return '';
  const f = family || DEFAULT_FAMILY;
  if (newest(f, keyIds)) return '';
  return `The Anthropic key can't use any ${f[0].toUpperCase()}${f.slice(1)} model, so Claude calls fail. Pick one below.`;
}

module.exports = { FAMILIES, DEFAULT_FAMILY, normalize, nameOf, newest, KeyModels, choices, problem };
