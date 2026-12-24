'use strict';
// Tiny browser stand-in for the install tests: one cookie jar for the Dashboard, the
// Dashboard's own certificate accepted (the test machine doesn't trust the office CA).
// Built-ins only.
const https = require('node:https');
const http = require('node:http');

const DASH = `https://127.0.0.1:${Number(process.env.DASH_PORT || 3443)}`;
const WAIT_MS = Number(process.env.WAIT_MS || 150000);
let cookie = '';

/** GET (or POST a form / a multipart body) like a browser page visit. */
function req(url, { form, multipart } = {}) {
  const u = new URL(url);
  const lib = u.protocol === 'https:' ? https : http;
  let body = null;
  const headers = { accept: 'text/html,application/json', 'sec-fetch-mode': 'navigate' };
  if (u.origin === DASH) { headers.origin = DASH; if (cookie) headers.cookie = cookie; }
  if (form) { body = Buffer.from(new URLSearchParams(form).toString()); headers['content-type'] = 'application/x-www-form-urlencoded'; }
  if (multipart) {
    const b = `----tdc-installer-test-${Date.now()}`;
    const chunks = [];
    for (const [name, v] of Object.entries(multipart)) {
      if (v && typeof v === 'object' && v.filename) {
        chunks.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${name}"; filename="${v.filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(v.data), Buffer.from('\r\n'));
      } else {
        chunks.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${v}\r\n`));
      }
    }
    chunks.push(Buffer.from(`--${b}--\r\n`));
    body = Buffer.concat(chunks);
    headers['content-type'] = `multipart/form-data; boundary=${b}`;
  }
  if (body) headers['content-length'] = body.length;
  return new Promise((resolve, reject) => {
    const r = lib.request(u, { method: body ? 'POST' : 'GET', headers, rejectUnauthorized: false, timeout: 20000 }, (res) => {
      const set = res.headers['set-cookie'];
      if (set && u.origin === DASH) cookie = set.map((c) => c.split(';')[0]).join('; ');
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(parts);
        resolve({ status: res.statusCode, location: res.headers.location || '', headers: res.headers, raw, text: raw.toString('utf8') });
      });
    });
    r.on('timeout', () => r.destroy(new Error('timed out')));
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

const json = (t) => { try { return JSON.parse(t); } catch { return {}; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = false;
const ok = (name) => console.log(`ok    ${name}`);
const fail = (name, why) => { failed = true; console.log(`FAIL  ${name} (${why})`); };
const anyFailed = () => failed;

/** Keep trying `check` (returns true, or a reason) until it passes or time runs out. */
async function until(name, check) {
  const end = Date.now() + WAIT_MS;
  let last = '';
  while (Date.now() < end) {
    try { const why = await check(); if (why === true) return ok(name); last = why; } catch (e) { last = e.message; }
    await sleep(3000);
  }
  fail(name, last || 'gave up');
}

/** A Dashboard form post (an object, or [name, value] pairs for repeated fields): success is a redirect onward, not back to an error. */
async function post(path, form, name) {
  const r = await req(DASH + path, { form });
  if (r.status === 303 || r.status === 302) {
    if (r.location.includes('error') || r.location === path) return fail(name, `sent back to ${r.location}`);
    return ok(name);
  }
  fail(name, `HTTP ${r.status}`);
}

/** The gateway on the demo, the badge on, and each module opening through the Dashboard. */
async function checkSuiteWorks(modules, label = '') {
  await until(`${label}gateway says "opendental": "demo"`, async () => {
    const j = json((await req('http://127.0.0.1:8787/health')).text);
    return j.opendental === 'demo' || `opendental: ${j.opendental}`;
  });
  await until(`${label}Dashboard shows the Demo data badge (/api/nav demo)`, async () => {
    const r = await req(`${DASH}/api/nav`);
    return json(r.text).demo === true || `HTTP ${r.status}, demo: ${json(r.text).demo}`;
  });
  // A module answers its pages only with the Dashboard's signature (its MODULE_SECRET) and
  // reaches the demo only with its GATEWAY_KEY, both made automatically.
  for (const id of modules) {
    await until(`${label}module ${id} opens through the Dashboard with its own keys`, async () => {
      let r = await req(`${DASH}/m/${id}/`);
      // A module may send its front page on to another of its own pages (HR Portal: your own page first).
      const to = r.headers && r.headers.location ? new URL(r.headers.location, `${DASH}/m/${id}/`) : null;
      if (r.status >= 300 && r.status < 400 && to && to.origin === DASH && to.pathname.startsWith(`/m/${id}/`)) r = await req(to.href);
      if (r.status !== 200) return `HTTP ${r.status}`;
      const text = r.text.replace(/<[^>]+>/g, ' ');
      if (/not set up|isn.t connected|only works with demo|stopped|switched off/i.test(text)) return 'page says it is not ready';
      return true;
    });
  }
  // HR Portal's sign-up page listens once HR (switched on) has written its public key (#587).
  if (modules.includes('hr')) {
    await until(`${label}HR Portal's sign-up page answers (local only)`, async () => {
      const r = await req('http://127.0.0.1:3112/welcome/health');
      return (r.status > 0 && r.status < 500) || `HTTP ${r.status}`;
    });
  }
}

const CI = {
  code: process.env.SETUP_CODE || 'ci-setup-code-0001',
  owner: { name: 'CI Owner', username: 'ci-owner', password: 'ci-Owner-passw0rd-1' },
  practice: 'Demo Dental (CI)',
  passphrase: 'ci only backup passphrase words',
  // The right shape for an OpenAI key, but not a real one: nothing calls OpenAI in the test.
  fakeAiKey: 'sk-ci-fake-not-a-real-key-0000000000000000',
  modules: ['daysheet', 'finder', 'numbers', 'planner', 'notes', 'insurance', 'lab', 'tasks', 'hr'],
};

module.exports = { DASH, req, json, sleep, ok, fail, anyFailed, until, post, checkSuiteWorks, CI };
