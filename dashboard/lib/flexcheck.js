'use strict';
// Flex reach test (#358). Many office routers don't answer for public names that point to an inside address
// (toledodc.myflex.app → 192.168.1.x, "DNS rebinding protection"), while browsers look it up over secure DNS.
// So when this server's DNS doesn't know the name, look it up over public DNS (Cloudflare, DNS over HTTPS) and,
// if that gives an inside address, connect there with the real name for the certificate. Built-ins only.
const https = require('node:https');
const net = require('node:net');

function isPrivate(ip) {
  return /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);
}

async function publicLookup(host, fetchFn = fetch) {
  const r = await fetchFn(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
  const j = await r.json();
  const a = (j.Answer || []).find((x) => x.type === 1 && net.isIPv4(x.data));
  return a ? a.data : null;
}

function getVia(url, ip, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.get({ host: u.hostname, servername: u.hostname, port: u.port || 443, path: '/', timeout: timeoutMs,
      lookup: (h, o, cb) => (o && o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
    req.on('error', reject);
  });
}

function reason(e) {
  const c = e && (e.cause?.code || e.code || e.name);
  return c === 'TimeoutError' ? 'no answer within 6 seconds (is the Flex computer on, and on the office network?)'
    : c === 'ENOTFOUND' || c === 'EAI_AGAIN' ? 'the address isn\'t known (check the spelling)'
      : c === 'ECONNREFUSED' ? 'the Flex computer refused the connection (is Flex running, and is the port right?)'
        : /CERT|SSL|TLS/i.test(String(c)) ? 'its security certificate isn\'t accepted' : 'couldn\'t connect';
}

// → { ok, text }. Never logs or returns the address.
async function check(url, { fetchFn = fetch, lookupFn = publicLookup, viaFn = getVia } = {}) {
  const t0 = Date.now();
  try {
    const r = await fetchFn(url + '/', { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(6000) });
    const ok = r.status > 0 && r.status < 500;
    return { ok, text: ok ? `answered in ${Date.now() - t0} ms` : `answered ${r.status}` };
  } catch (e) {
    const c = e && (e.cause?.code || e.code);
    if (c !== 'ENOTFOUND' && c !== 'EAI_AGAIN') return { ok: false, text: reason(e) };
    let ip = null;
    try { ip = await lookupFn(new URL(url).hostname); } catch { /* public DNS unreachable too */ }
    if (!ip) return { ok: false, text: reason(e) };
    if (!isPrivate(ip)) return { ok: false, text: 'this server\'s DNS doesn\'t know the address, and public DNS points it outside the office' };
    const t1 = Date.now();
    try {
      const st = await viaFn(url, ip, 6000);
      const ok = st > 0 && st < 500;
      return { ok, dns: true, text: ok ? `answered in ${Date.now() - t1} ms. The office router doesn't look the name up, so the server used public DNS; browsers aren't affected` : `answered ${st}` };
    } catch (e2) { return { ok: false, text: reason(e2) }; }
  }
}

module.exports = { check, isPrivate, publicLookup };
