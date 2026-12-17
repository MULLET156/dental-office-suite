'use strict';
// CONTRACT §3 signature:
// HMAC-SHA256(MODULE_SECRET, time \n method \n pathAndQuery \n user \n roles \n base), hex.
const crypto = require('node:crypto');

const MAX_SKEW_MS = 30 * 1000;

function signature(secret, { time, method, pathAndQuery, user, roles, base }) {
  const msg = [String(time), String(method).toUpperCase(), pathAndQuery, user, roles, base].join('\n');
  // The key is the MODULE_SECRET text exactly as written in .env (the hex
  // string itself, not decoded bytes) — the plain reading of CONTRACT §3.
  return crypto.createHmac('sha256', String(secret)).update(msg, 'utf8').digest('hex');
}

// CONTRACT §3 X-TDC-Sig2 (#210): the same six lines plus prov, same key.
function signature2(secret, { time, method, pathAndQuery, user, roles, base, prov }) {
  const msg = [String(time), String(method).toUpperCase(), pathAndQuery, user, roles, base, prov].join('\n');
  return crypto.createHmac('sha256', String(secret)).update(msg, 'utf8').digest('hex');
}

// Builds the X-TDC-* headers for one request to a module. prov: the login's ProvNum, '' when none.
function signedHeaders(secret, { method, pathAndQuery, user, name, roles, base, prov = '', now = Date.now() }) {
  const rolesStr = Array.isArray(roles) ? roles.join(',') : String(roles);
  const time = String(now);
  return {
    'x-tdc-user': user,
    'x-tdc-name': encodeHeader(name),
    'x-tdc-roles': rolesStr,
    'x-tdc-base': base,
    'x-tdc-time': time,
    'x-tdc-sig': signature(secret, { time, method, pathAndQuery, user, roles: rolesStr, base }),
    'x-tdc-prov': String(prov == null ? '' : prov),
    'x-tdc-sig2': signature2(secret, { time, method, pathAndQuery, user, roles: rolesStr, base, prov: String(prov == null ? '' : prov) }),
  };
}

// Header values must be plain ASCII. Display names with accents (José) are
// percent-encoded; modules can show them with decodeURIComponent().
function encodeHeader(s) {
  return /^[\x20-\x7e]*$/.test(s) ? s : encodeURIComponent(s);
}

// The check a module runs (the same code is in examples/hello-module). With { withProv: true } it
// returns { prov } ('' = no provider, also when X-TDC-Sig2 is missing or wrong), else true/false.
function verify(secret, req, now = Date.now(), { withProv = false } = {}) {
  const h = req.headers;
  const time = h['x-tdc-time'];
  const sig = h['x-tdc-sig'];
  if (!time || !sig || !/^\d{1,16}$/.test(time) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (Math.abs(now - Number(time)) > MAX_SKEW_MS) return false;
  const expected = signature(secret, {
    time, method: req.method, pathAndQuery: req.url,
    user: h['x-tdc-user'] || '', roles: h['x-tdc-roles'] || '', base: h['x-tdc-base'] || '',
  });
  const ok = crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  if (!withProv) return ok;
  if (!ok) return false;
  const prov = h['x-tdc-prov'] || '';
  const sig2 = h['x-tdc-sig2'];
  if (!/^\d{0,10}$/.test(prov) || typeof sig2 !== 'string' || !/^[0-9a-f]{64}$/.test(sig2)) return { prov: '' };
  const exp2 = signature2(secret, { time, method: req.method, pathAndQuery: req.url, user: h['x-tdc-user'] || '', roles: h['x-tdc-roles'] || '', base: h['x-tdc-base'] || '', prov });
  return { prov: crypto.timingSafeEqual(Buffer.from(sig2, 'hex'), Buffer.from(exp2, 'hex')) ? prov : '' };
}

function newSecret() { return crypto.randomBytes(32).toString('hex'); }
const SECRET_RE = /^[0-9a-f]{64,}$/;

module.exports = { signature, signature2, signedHeaders, verify, newSecret, SECRET_RE, MAX_SKEW_MS };
