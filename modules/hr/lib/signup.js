'use strict';
// Sign-up from home. HR makes a one-time link; the new employee fills in their details on their phone; HR
// collects them from the drop box (signup/server.js) and files them. HR only ever calls out: nothing from the
// internet reaches it. What passes through the box is sealed with a key that exists only here and in the link.
// Off until the owner enters the page's address in Settings. When HR and the page run on the same server, HR
// talks to it there (local), not over the internet.
const crypto = require('node:crypto');
const DAYS = 14; const BASE = '/welcome';
const keyFor = (k, what) => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(k, 'base64url'), Buffer.alloc(0), Buffer.from(`hr-signup ${what}`), 32));
function seal(k, id, what, o) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', keyFor(k, what), iv); c.setAAD(Buffer.from(`${what}:${id}`)); return Buffer.concat([iv, c.update(JSON.stringify(o)), c.final(), c.getAuthTag()]).toString('base64url'); }
function open(k, id, what, s) { const b = Buffer.from(String(s), 'base64url'); const d = crypto.createDecipheriv('aes-256-gcm', keyFor(k, what), b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(Buffer.from(`${what}:${id}`)); d.setAuthTag(b.subarray(-16)); return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8')); }
/** https only; plain http only for a test on this same computer. */
function goodUrl(s) { try { const u = new URL(String(s).trim()); const here = ['127.0.0.1', 'localhost'].includes(u.hostname); if (u.protocol !== 'https:' && !(here && u.protocol === 'http:')) return null; if (u.username || u.password || u.search || u.hash || !['/', BASE, `${BASE}/`].includes(u.pathname)) return null; return u.origin; } catch { return null; } }
const suggest = (name) => { const w = String(name).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').split(' ').filter(Boolean); return w.length > 1 ? `${w[0]}${w[w.length - 1][0]}` : w[0] || ''; };

/** apply(personId, answers) files them and returns { ok, title, next } (ok false: ask again). */
function createSignup({ store, apply, practice = () => '', fetch = globalThis.fetch, clock = () => new Date(), log = () => {}, local = '' }) {
  const all = () => store.signups(); const now = () => clock().getTime();
  function keys() { const s = all(); if (!s.keys) { const k = crypto.generateKeyPairSync('ed25519'); s.keys = { pub: k.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), priv: k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64url') }; store.saveSignups(s); } return s.keys; }
  const url = () => (store.settings().signup || {}).url || '';
  async function call(method, what, o, base = local || url()) {
    const path = BASE + what;
    const body = o ? JSON.stringify(o) : ''; const time = String(now()); const key = crypto.createPrivateKey({ key: Buffer.from(keys().priv, 'base64url'), format: 'der', type: 'pkcs8' });
    const sig = crypto.sign(null, Buffer.from(`${method}\n${path}\n${time}\n${crypto.createHash('sha256').update(body).digest('hex')}`), key).toString('base64url');
    const r = await fetch(base + path, { method, redirect: 'error', headers: { 'X-HR-Time': time, 'X-HR-Sig': sig, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body } : {}), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Object.assign(new Error(`The sign-up page answered ${r.status}.`), { status: r.status }); return r.json();
  }
  const update = (id, o) => { const s = all(); const x = s.list.find((q) => q.id === id); if (x) { Object.assign(x, o); store.saveSignups(s); } };
  const forPerson = (pid) => all().list.filter((x) => x.person === pid).map((x) => (x.state === 'open' && x.exp <= now() ? { ...x, state: 'expired' } : x)).pop() || null;
  const link = (x) => `${url()}${BASE}#${x.id}.${x.k}`;
  async function cancel(pid) { const x = forPerson(pid); if (!x || x.state !== 'open') return; update(x.id, { state: 'cancelled', k: null }); try { await call('DELETE', `/box/${x.id}`); } catch { /* it runs out by itself; HR no longer takes it */ } }
  async function invite(person, who) {
    await cancel(person.id); const x = { id: crypto.randomBytes(16).toString('base64url'), k: crypto.randomBytes(32).toString('base64url'), person: person.id, state: 'open', at: clock().toISOString(), by: who.name, exp: now() + DAYS * 864e5 };
    await call('PUT', `/box/${x.id}`, { exp: x.exp, hello: seal(x.k, x.id, 'hello', { office: practice() || 'the office', first: person.name.split(' ')[0], email: person.email || '', phone: person.phone || '', login: suggest(person.name) }) });
    const s = all(); s.list = [...s.list.filter((q) => q.person !== person.id), x].slice(-300); store.saveSignups(s); return x;
  }
  let busy = false;
  /** Collects what came in. Called every few seconds, and does nothing when no link is out. */
  async function poll() {
    if (busy || !url() || !all().list.some((x) => x.state === 'open' && x.exp > now())) return 0; busy = true; let n = 0;
    try {
      const { waiting } = await call('GET', '/box');
      for (const w of Array.isArray(waiting) ? waiting.slice(0, 50) : []) {
        const x = all().list.find((q) => q.id === w.id && q.state === 'open' && q.exp > now()); if (!x) { await call('DELETE', `/box/${w.id}`).catch(() => {}); continue; }
        let a; try { a = open(x.k, x.id, 'form', w.form); } catch { a = null; } if (!a || typeof a !== 'object' || Array.isArray(a)) { await call('PUT', `/box/${x.id}/reply`, { again: true, reply: seal(x.k, x.id, 'reply', { title: 'That didn’t come through. Please try again.' }) }); continue; }
        const r = x.reply ? { ok: true, ...x.reply } : apply(x.person, a, x); if (r.ok && !x.reply) update(x.id, { reply: { title: r.title, next: r.next } }); // filed once, even if the answer below doesn't get out
        await call('PUT', `/box/${x.id}/reply`, { again: !r.ok, reply: seal(x.k, x.id, 'reply', { title: r.title, next: r.next || [] }) });
        if (r.ok) { update(x.id, { state: 'done', k: null, doneAt: clock().toISOString() }); n += 1; }
      }
    } catch (e) { log({ time: clock().toISOString(), event: 'signup_check_failed', code: e.status || e.code || e.name }); } finally { busy = false; } return n;
  }
  return { on: () => Boolean(url()), publicKey: () => keys().pub, invite, cancel, forPerson, link, poll, test: async (u) => { await call('GET', '/box', null, local || u); if (local) { const r = await fetch(`${u}${BASE}/health`, { redirect: 'error', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Object.assign(new Error('not public'), { status: r.status }); } } };
}
module.exports = { createSignup, goodUrl, seal, open, suggest, DAYS };
