#!/usr/bin/env node
'use strict';
// Goes through the Dashboard's setup wizard like a person would, on the DEMO Open Dental
// only, then checks the suite works end to end:
//   setup code -> owner -> practice -> "Try it with the demo database" -> modules on
//   -> the gateway reports "demo" -> each module got its keys and opens through the Dashboard.
// Built-ins only. Invented owner, invented practice, the throwaway CI setup code.
//
//   node test/wizard.js        (after test/smoke.js has passed)
const https = require('node:https');
const http = require('node:http');

const DASH = `https://127.0.0.1:${Number(process.env.DASH_PORT || 3443)}`;
const CODE = process.env.SETUP_CODE || 'ci-setup-code-0001';
const OWNER = { username: 'ci-owner', password: 'ci-Owner-passw0rd-1' };
const MODULES = ['daysheet', 'numbers', 'voice'];
const WAIT_MS = Number(process.env.WAIT_MS || 150000);

let cookie = '';
function req(url, { form } = {}) {
  const u = new URL(url);
  const lib = u.protocol === 'https:' ? https : http;
  const body = form ? new URLSearchParams(form).toString() : null;
  const headers = { accept: 'text/html,application/json', 'sec-fetch-mode': 'navigate' };
  if (u.origin === DASH) { headers.origin = DASH; if (cookie) headers.cookie = cookie; }
  if (body) { headers['content-type'] = 'application/x-www-form-urlencoded'; headers['content-length'] = Buffer.byteLength(body); }
  return new Promise((resolve, reject) => {
    const r = lib.request(u, { method: body ? 'POST' : 'GET', headers, rejectUnauthorized: false, timeout: 10000 }, (res) => {
      const set = res.headers['set-cookie'];
      if (set && u.origin === DASH) cookie = set.map((c) => c.split(';')[0]).join('; ');
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location || '', text }));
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

async function post(path, form, name) {
  const r = await req(DASH + path, { form });
  // Every wizard step answers with a redirect onward; an error sends you back to the same page.
  if (r.status === 303 || r.status === 302) {
    if (r.location.includes('error') || r.location === path) return fail(name, `sent back to ${r.location}`);
    return ok(name);
  }
  fail(name, `HTTP ${r.status}`);
}

async function until(name, check) {
  const end = Date.now() + WAIT_MS;
  let last = '';
  while (Date.now() < end) {
    try { const why = await check(); if (why === true) return ok(name); last = why; } catch (e) { last = e.message; }
    await sleep(3000);
  }
  fail(name, last || 'gave up');
}

(async () => {
  await req(`${DASH}/setup`);
  await post('/setup', { code: CODE, name: 'CI Owner', username: OWNER.username, password: OWNER.password, password2: OWNER.password }, 'setup code + owner account');
  await post('/settings/wizard/practice', { practiceName: 'Demo Dental (CI)', tz: 'America/Los_Angeles', days: 'mon,tue,wed,thu' }, 'wizard: practice');
  await post('/settings/wizard/opendental', { mode: 'demo', password: OWNER.password }, 'wizard: Try it with the demo database');
  await post('/settings/wizard/modules', { on: MODULES.join(',') }, 'wizard: modules on');

  await until('gateway says "opendental": "demo"', async () => {
    const j = json((await req('http://127.0.0.1:8787/health')).text);
    return j.opendental === 'demo' || `opendental: ${j.opendental}`;
  });
  await until('Dashboard shows the Demo data badge (/api/nav demo)', async () => {
    const r = await req(`${DASH}/api/nav`);
    return json(r.text).demo === true || `HTTP ${r.status}, demo: ${json(r.text).demo}`;
  });
  // A module answers its pages only with the Dashboard's signature (its MODULE_SECRET) and
  // reaches the demo only with its GATEWAY_KEY, both made by the wizard + gateway above.
  for (const id of MODULES) {
    await until(`module ${id} opens through the Dashboard with its own keys`, async () => {
      const r = await req(`${DASH}/m/${id}/`);
      if (r.status !== 200) return `HTTP ${r.status}`;
      const text = r.text.replace(/<[^>]+>/g, ' ');
      if (/not set up|isn.t connected|only works with demo|stopped|switched off/i.test(text)) return 'page says it is not ready';
      return true;
    });
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log(`FAIL  ${e.message}`); process.exit(1); });
