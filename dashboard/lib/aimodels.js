'use strict';
// Claude model as option buttons (#598, Ryan 2026-12-23: "so it isn't typed in wrong").
// Names and prices from https://platform.claude.com/docs/en/models/overview (read 2026-12-24).
// The key's own list (GET /v1/models, free) decides which buttons show; this list is the fallback.

const API = 'https://api.anthropic.com/v1';

const MODELS = [
  { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6', line: 'Good for everyday work, lower cost. Suggested.' },
  { id: 'claude-opus-5-6', name: 'Opus 5.6', line: 'Stronger, about twice the price of Sonnet.' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', line: 'Fastest and cheapest, for simple jobs.' },
];

// "Opus5.6", "opus 5.6", "Claude Opus 5.6", "claude-opus-5.6" → "claude-opus-5-6". Anything else is
// cleaned of odd characters and kept as typed (an older saved ID such as claude-sonnet-5-5 stays).
function normalize(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /^(?:claude[\s_-]*)?(opus|sonnet|haiku|fable|mythos)[\s_-]*(\d+)(?:[.\s_-]+(\d+))?$/i.exec(s);
  if (m) return `claude-${m[1].toLowerCase()}-${m[2]}${m[3] ? `-${m[3]}` : ''}`;
  return s.replace(/[^A-Za-z0-9._:@/-]/g, '').slice(0, 80);
}

const nameOf = (id) => MODELS.find((m) => m.id === id)?.name
  || (/^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id) ? (([, f, a, b]) => `${f[0].toUpperCase()}${f.slice(1)} ${a}${b ? `.${b}` : ''}`)(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id)) : id);

// The models this key can use, cached 30 minutes. null = couldn't ask (no key, offline, error).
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
        ids = (body?.data || []).map((m) => String(m.id || '')).filter(Boolean);
      }
    } catch { /* offline: the fallback list shows */ }
    this.cache = { tag, at: this.now(), ids };
    return ids;
  }
  forget() { this.cache = null; }
}

// The buttons to show: the suggested models this key can use (all of them when the key's list is
// unknown), plus the saved one if it isn't among them, so it is never hidden.
function choices(saved, keyIds) {
  const list = MODELS.filter((m) => !keyIds || keyIds.includes(m.id)).map((m) => ({ ...m }));
  if (saved && !list.some((m) => m.id === saved)) list.push({ id: saved, name: nameOf(saved), line: 'Saved earlier.', extra: true });
  return list;
}

// Why the saved model won't work, or '' when it looks fine. keyIds null = can't tell.
function problem(saved, keyIds) {
  if (!saved) return '';
  if (!/^claude-[a-z0-9-]+$/.test(saved)) return `The Claude model "${saved}" isn't a model name, so Claude calls fail. Pick one below.`;
  if (keyIds && !keyIds.includes(saved)) return `This key can't use the Claude model "${saved}", so Claude calls fail. Pick one below.`;
  return '';
}

module.exports = { MODELS, normalize, nameOf, KeyModels, choices, problem };
