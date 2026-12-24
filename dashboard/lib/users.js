'use strict';
// Staff accounts. Passwords and PINs are hashed with scrypt; the plain
// values are never stored or logged.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { JsonFile } = require('./store');

const scrypt = promisify(crypto.scrypt);
const ROLES = ['owner', 'admin', 'doctor', 'hygienist', 'assistant', 'front'];
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };
const USERNAME_RE = /^[a-z][a-z0-9._-]{1,31}$/;
const PIN_RE = /^\d{4,6}$/;
// No minimum length (Ryan, 2026-12-16: "remove the 10 characters limit for passwords"); only not empty.
// Wrong-password lockout (lib/limiter.js) and the PIN lock still apply.
const MIN_PASSWORD = 1;

const cleanKind = (k) => (['prn', 'temp'].includes(k) ? k : '');

async function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(secret).normalize('NFKC'), salt, SCRYPT.keylen,
    { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifySecret(secret, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(String(secret).normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length,
    { N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

// Used when a login names an unknown user, so the response takes about as
// long as a real check and doesn't reveal which usernames exist.
let dummyHash = null;
async function burnTime(secret) {
  if (!dummyHash) dummyHash = await hashSecret('not-a-real-password');
  await verifySecret(secret, dummyHash);
}

function cleanRoles(roles) {
  const list = Array.isArray(roles) ? roles : String(roles || '').split(',');
  return ROLES.filter((r) => list.map((x) => String(x).trim()).includes(r));
}

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return 'Type a password.';
  if (pw.length > 200) return 'Password is too long.';
  return null;
}

class Users {
  constructor(file) {
    this.store = new JsonFile(file, { version: 1, users: [] });
  }

  list() { return this.store.load().users; }
  count() { return this.list().length; }
  get(username) {
    const u = String(username || '').trim().toLowerCase();
    return this.list().find((x) => x.username === u) || null;
  }
  activeOwners() { return this.list().filter((u) => !u.disabled && u.roles.includes('owner')); }

  // password: typed by an owner/admin, or startingHash: the office's starting password (a hash, Ryan
  // 2026-12-23); with the starting password the person picks their own at first login (mustChange).
  async create({ username, name, roles, password, pin, startingHash = null, kind = '', pending = false, ref = null, firstStop = null }) {
    username = String(username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(username)) throw new UserError('Login name must be 2–32 characters: lowercase letters, numbers, dot, dash or underscore, starting with a letter.');
    if (this.get(username)) throw new UserError('That login name is already taken.');
    if (username === 'dashboard') throw new UserError('That login name is reserved.');
    const cleanName = String(name || '').trim().slice(0, 80);
    if (!cleanName) throw new UserError('Please enter a display name.');
    const r = cleanRoles(roles);
    if (!r.length) throw new UserError('Pick at least one role.');
    const useStarting = !password && typeof startingHash === 'string' && startingHash.startsWith('scrypt$');
    if (!useStarting) {
      const pwErr = checkPassword(password);
      if (pwErr) throw new UserError(startingHash === null && !password ? 'Type a starting password, or set the office starting password first.' : pwErr);
    }
    if (pin && !PIN_RE.test(pin)) throw new UserError('PIN must be 4 to 6 digits.');
    const now = new Date().toISOString();
    const user = {
      username, name: cleanName, roles: r, kind: cleanKind(kind), mustChange: useStarting,
      // From an invite (#580): off until an owner or admin approves; ref = the HR record; firstStop = where they land first.
      ...(pending ? { pending: true } : {}), ...(/^[a-f0-9]{20}$/.test(ref || '') ? { ref } : {}), ...(firstStop ? { firstStop } : {}),
      passwordHash: useStarting ? startingHash : await hashSecret(password),
      pinHash: pin ? await hashSecret(pin) : null,
      disabled: !!pending, createdAt: now, updatedAt: now,
    };
    this.list().push(user);
    this.store.save();
    return user;
  }

  update(username, changes) {
    const user = this.get(username);
    if (!user) throw new UserError('No such user.');
    if ('name' in changes) {
      const n = String(changes.name || '').trim().slice(0, 80);
      if (!n) throw new UserError('Please enter a display name.');
      user.name = n;
    }
    if ('roles' in changes) {
      const r = cleanRoles(changes.roles);
      if (!r.length) throw new UserError('Pick at least one role.');
      user.roles = r;
    }
    if ('disabled' in changes) { user.disabled = !!changes.disabled; if (!user.disabled) delete user.pending; }
    if ('firstStop' in changes) { if (changes.firstStop) user.firstStop = changes.firstStop; else delete user.firstStop; }
    // Archived (Ryan 2026-12-23): can't log in, off the login list, in People's Archived section.
    if ('archived' in changes) { user.archived = !!changes.archived; if (user.archived) user.disabled = true; }
    // Works: regular, PRN or temp (Ryan 2026-12-23).
    if ('kind' in changes) user.kind = cleanKind(changes.kind);
    // Which modules this person can open (#210; Ryan 2026-12-17). null = their roles decide (as before).
    if ('modules' in changes) {
      const m = changes.modules;
      user.modules = Array.isArray(m) ? [...new Set(m.filter((x) => /^[a-z][a-z0-9-]{0,30}$/.test(x)))].sort() : null;
    }
    // The Open Dental provider this login is (Ryan, 2026-12-16; CONTRACT §3 X-TDC-Prov, #210). null = not a provider.
    if ('prov' in changes) {
      const v = changes.prov == null || changes.prov === '' ? null : Number(changes.prov);
      if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= 1e9)) throw new UserError('Pick the provider.');
      user.prov = v;
    }
    // Calm home (2026-12-12): this person's tile order and hidden tiles ("<module>/<tile>").
    if ('home' in changes) {
      const keys = (v) => (Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === 'string' && /^[a-z0-9-]+\/[A-Za-z0-9_-]+$/.test(k)))].slice(0, 60) : []);
      user.home = changes.home ? { order: keys(changes.home.order), hidden: keys(changes.home.hidden) } : null;
    }
    user.updatedAt = new Date().toISOString();
    this.store.save();
    return user;
  }

  async setPassword(username, password) {
    const user = this.get(username);
    if (!user) throw new UserError('No such user.');
    const err = checkPassword(password);
    if (err) throw new UserError(err);
    user.passwordHash = await hashSecret(password);
    user.mustChange = false; // their own password now (or one typed for them)
    user.updatedAt = new Date().toISOString();
    this.store.save();
  }

  async setPin(username, pin) {
    const user = this.get(username);
    if (!user) throw new UserError('No such user.');
    if (pin && !PIN_RE.test(pin)) throw new UserError('PIN must be 4 to 6 digits.');
    user.pinHash = pin ? await hashSecret(pin) : null;
    user.updatedAt = new Date().toISOString();
    this.store.save();
  }

  remove(username) {
    const list = this.list();
    const i = list.findIndex((u) => u.username === username);
    if (i < 0) throw new UserError('No such user.');
    list.splice(i, 1);
    this.store.save();
  }

  async checkPassword(username, password) {
    const user = this.get(username);
    if (!user || user.disabled) { await burnTime(password); return null; }
    return (await verifySecret(password, user.passwordHash)) ? user : null;
  }

  async checkPin(username, pin) {
    const user = this.get(username);
    if (!user || user.disabled || !user.pinHash) return false;
    return verifySecret(pin, user.pinHash);
  }
}

class UserError extends Error {}

module.exports = { Users, UserError, ROLES, hashSecret, verifySecret, cleanRoles, USERNAME_RE, PIN_RE, MIN_PASSWORD };
