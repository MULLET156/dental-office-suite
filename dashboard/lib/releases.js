'use strict';
// Which parts have a newer release (Dashboard #55, "Update all"). The same check each part's runner
// makes (GitHub's latest regular release), asked only while someone has Settings → Updates open,
// and kept 30 minutes so the office stays far under GitHub's limits.

// The suite's own parts live in one repo (dental-office-suite, Ryan 2026-12-12), tagged
// "<part>-v<version>"; the others have a repo each, tagged "v<version>".
const SUITE = 'MULLET156/dental-office-suite';
const SUITE_PARTS = ['dashboard', 'daysheet', 'finder', 'planner', 'notes', 'speech', 'numbers', 'insurance', 'lab'];
const REPOS = {
  ...Object.fromEntries(SUITE_PARTS.map((id) => [id, SUITE])),
  gateway: 'MULLET156/opendental-claude',
  supply: 'MULLET156/TDC-Supply-Room',
  tasks: 'MULLET156/TDC-Office-Tasks',
};
const CACHE_MS = 30 * 60 * 1000;

function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(Number);
  const pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

class Releases {
  constructor({ fetchImpl = globalThis.fetch, now = () => Date.now(), api = 'https://api.github.com', timeoutMs = 6000 } = {}) {
    Object.assign(this, { fetchImpl, now, api, timeoutMs });
    this.cache = new Map();
  }

  // The newest regular release's version ("1.2.3"), or null if it can't be told.
  async latest(id) {
    const repo = REPOS[id];
    if (!repo) return null;
    const hit = this.cache.get(id);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.version;
    let version = null;
    const opts = { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'tdc-dashboard' }, signal: AbortSignal.timeout(this.timeoutMs) };
    try {
      if (repo === SUITE) {
        // One list for the whole suite, kept for every part's check in the same 30 minutes.
        const list = await this.suiteList(opts);
        const prefix = `${id}-v`;
        for (const rel of list || []) {
          const v = String(rel.tag_name || '').slice(prefix.length);
          if (String(rel.tag_name || '').startsWith(prefix) && !rel.prerelease && !rel.draft && /^\d+\.\d+\.\d+$/.test(v) && (!version || compareVersions(v, version) > 0)) version = v;
        }
      } else {
        const res = await this.fetchImpl(`${this.api}/repos/${repo}/releases/latest`, opts);
        if (res.ok) {
          const rel = await res.json();
          const v = String(rel.tag_name || '').replace(/^v/, '');
          if (!rel.prerelease && !rel.draft && /^\d+\.\d+\.\d+$/.test(v)) version = v;
        }
      }
    } catch { version = null; }
    // A failed check is remembered for 5 minutes only.
    this.cache.set(id, { at: version ? this.now() : this.now() - CACHE_MS + 5 * 60 * 1000, version });
    return version;
  }

  async suiteList(opts) {
    if (this.list && this.now() - this.list.at < 60 * 1000) return this.list.rels;
    // Every page (newest first, 100 a page, at most 10): a part that hasn't released lately is
    // past page 1 once the suite has more than 100 releases (2026-12-15).
    let rels = [];
    for (let page = 1; page <= 10; page++) {
      const res = await this.fetchImpl(`${this.api}/repos/${SUITE}/releases?per_page=100&page=${page}`, opts);
      if (!res.ok) { if (page === 1) rels = null; break; }
      const got = await res.json();
      rels.push(...got);
      if (got.length < 100) break;
    }
    this.list = { at: this.now(), rels };
    return rels;
  }
}

module.exports = { Releases, REPOS, compareVersions };
