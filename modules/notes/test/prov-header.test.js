'use strict';
// X-TDC-Prov from the Dashboard (CONTRACT §3, #210): trusted only with a good X-TDC-Sig2.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { verifyTdcRequest, tdcSignature } = require('../lib/tdc-verify');

const SECRET = 'made-up-secret';
function req({ prov, sig2Prov = prov, badSig2 = false }) {
  const time = String(Date.now());
  const h = { 'x-tdc-time': time, 'x-tdc-user': 'drsmith', 'x-tdc-roles': 'doctor', 'x-tdc-base': '/m/notes', 'x-tdc-sig': tdcSignature(SECRET, time, 'GET', '/unsigned', 'drsmith', 'doctor', '/m/notes') };
  if (prov !== undefined) {
    h['x-tdc-prov'] = prov;
    const msg = [time, 'GET', '/unsigned', 'drsmith', 'doctor', '/m/notes', sig2Prov].join('\n');
    h['x-tdc-sig2'] = badSig2 ? '0'.repeat(64) : crypto.createHmac('sha256', SECRET).update(msg).digest('hex');
  }
  return { method: 'GET', url: '/unsigned', headers: h };
}

test('provider header: used only with a good Sig2; empty means "not a provider"; none means the old list', () => {
  assert.equal(verifyTdcRequest(SECRET, req({ prov: '3' })).prov, 3);
  assert.equal(verifyTdcRequest(SECRET, req({ prov: '3', badSig2: true })).prov, null);
  assert.equal(verifyTdcRequest(SECRET, req({ prov: '3', sig2Prov: '4' })).prov, null, 'signature for another provider');
  const empty = verifyTdcRequest(SECRET, req({ prov: '' }));
  assert.equal(empty.prov, null);
  assert.equal(empty.provSigned, true);
  const old = verifyTdcRequest(SECRET, req({}));
  assert.equal(old.prov, null);
  assert.equal(old.provSigned, false);
});
