#!/usr/bin/env node
'use strict';
// Checks a running tdc-office.yaml stack (demo data): every part's /health,
// and the Dashboard's first page. Built-ins only.
//
//   node test/smoke.js            (waits up to 3 minutes for everything to come up)
const https = require('node:https');
const http = require('node:http');

const DASH_PORT = Number(process.env.DASH_PORT || 3443);
const WAIT_MS = Number(process.env.WAIT_MS || 180000);

function get(url) {
  const lib = url.startsWith('https:') ? https : http;
  return new Promise((resolve, reject) => {
    // The Dashboard uses the office's own certificate, which this test machine doesn't trust.
    // Ask like a browser does, so a fresh Dashboard sends us to its setup page.
    const headers = { accept: 'text/html,application/json', 'sec-fetch-mode': 'navigate' };
    const req = lib.get(url, { rejectUnauthorized: false, timeout: 5000, headers }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

const checks = [
  { name: 'gateway', url: 'http://127.0.0.1:8787/health', ok: (r, j) => r.status === 200 && j.ok !== false },
  { name: 'demo Open Dental', url: 'http://127.0.0.1:30223/health', ok: (r) => r.status === 200 },
  { name: 'daysheet', url: 'http://127.0.0.1:3101/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'finder', url: 'http://127.0.0.1:3102/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'insurance', url: 'http://127.0.0.1:3108/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'hr', url: 'http://127.0.0.1:3111/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'hr-signup', url: 'http://127.0.0.1:3112/welcome', ok: (r) => r.status > 0 && r.status < 500 },
  { name: 'tasks', url: 'http://127.0.0.1:3107/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'lab', url: 'http://127.0.0.1:3105/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'numbers', url: 'http://127.0.0.1:3104/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'planner', url: 'http://127.0.0.1:3103/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'notes', url: 'http://127.0.0.1:3109/health', ok: (r, j) => r.status === 200 && j.ok === true && j.contract === 1 },
  { name: 'speech', url: 'http://127.0.0.1:3110/health', ok: (r, j) => r.status === 200 && j.ok === true && j.status === 'off' },
  { name: 'dashboard', url: `https://127.0.0.1:${DASH_PORT}/health`, ok: (r, j) => r.status === 200 && j.ok === true },
  // A fresh install has no staff yet, so the first page is the setup wizard; once there's
  // an owner it's the login page. Either is a working front door.
  { name: 'dashboard first page', url: `https://127.0.0.1:${DASH_PORT}/`, follow: true,
    ok: (r) => r.status === 200 && /<form/i.test(r.body) },
];

async function run(c) {
  let r = await get(c.url);
  for (let i = 0; c.follow && i < 3 && r.status >= 300 && r.status < 400 && r.headers.location; i++) {
    r = await get(new URL(r.headers.location, c.url).toString());
  }
  let j = {};
  try { j = JSON.parse(r.body); } catch { /* pages aren't JSON */ }
  return { pass: c.ok(r, j), detail: `HTTP ${r.status}` };
}

(async () => {
  const deadline = Date.now() + WAIT_MS;
  const left = new Map(checks.map((c) => [c.name, c]));
  const last = new Map();
  while (left.size && Date.now() < deadline) {
    for (const [name, c] of left) {
      try {
        const res = await run(c);
        last.set(name, res.detail);
        if (res.pass) { console.log(`ok    ${name}`); left.delete(name); }
      } catch (e) { last.set(name, e.message); }
    }
    if (left.size) await new Promise((r) => setTimeout(r, 3000));
  }
  for (const name of left.keys()) console.log(`FAIL  ${name} (${last.get(name) || 'no answer'})`);
  process.exit(left.size ? 1 : 0);
})();
