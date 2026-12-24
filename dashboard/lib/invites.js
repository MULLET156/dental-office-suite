'use strict';
// One-time invite links (CONTRACT #580, Ryan OK 2026-12-23, option A): an owner or admin makes a link for a
// new person; it works once, runs out after 72 hours, can be cancelled, and only its SHA-256 is kept. The new
// person makes their own login with it; the login starts switched OFF until an owner or admin approves it
// (Ryan 2026-12-23: "no login is ever made in the suite without approval"). Never an owner or admin role.
const crypto = require('node:crypto');

const DAY = 24 * 60 * 60000;
const TTL = 3 * DAY;
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const INVITE_ROLES = ['doctor', 'hygienist', 'assistant', 'front'];

class Invites {
  constructor(config, now = () => Date.now()) { this.config = config; this.now = now; }
  all() { if (!Array.isArray(this.config.data.invites)) this.config.data.invites = []; return this.config.data.invites; }
  // Open invites, newest first; ran-out and used ones are dropped after a day.
  list() {
    const t = this.now();
    const keep = this.all().filter((i) => i.expires > t - DAY);
    if (keep.length !== this.all().length) { this.config.data.invites = keep; this.config.save(); }
    return keep.filter((i) => !i.usedAt && i.expires > t).sort((a, b) => b.made - a.made);
  }
  make({ name, roles, kind, ref }, by) {
    const cleanName = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!cleanName) throw new Error('Type their name.');
    const r = [...new Set([].concat(roles || []).filter((x) => INVITE_ROLES.includes(x)))];
    if (!r.length) throw new Error('Pick at least one role (not owner or admin).');
    const token = crypto.randomBytes(24).toString('base64url');
    const inv = {
      id: crypto.randomBytes(6).toString('hex'), hash: sha(token), name: cleanName, roles: r,
      kind: ['prn', 'temp'].includes(kind) ? kind : '', ref: /^[a-f0-9]{20}$/.test(ref || '') ? ref : null,
      by: String(by || ''), made: this.now(), expires: this.now() + TTL, usedAt: null,
    };
    // A new link for the same HR record replaces the old one.
    if (inv.ref) for (const o of this.all()) if (o.ref === inv.ref && !o.usedAt) o.expires = 0;
    this.all().push(inv);
    this.config.save();
    return { invite: inv, token };
  }
  find(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
    const h = sha(token);
    const i = this.all().find((x) => x.hash === h);
    return i && !i.usedAt && i.expires > this.now() ? i : null;
  }
  use(inv, username) { inv.usedAt = this.now(); inv.usedBy = username; this.config.save(); }
  cancel(id) { const i = this.all().find((x) => x.id === id); if (!i) return false; i.expires = 0; this.config.save(); return true; }
}

module.exports = { Invites, INVITE_ROLES, TTL };
