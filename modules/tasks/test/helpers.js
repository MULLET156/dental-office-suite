'use strict';
// Test helpers: call the module the way the Dashboard does (signed, CONTRACT §3), and a made-up
// Full backup shaped like the Hostinger app's export. Invented tasks and initials only.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { tdcSignature } = require('../lib/tdc-verify');
const { createApp } = require('../lib/app');
const { createStore } = require('../lib/store');

const SECRET = crypto.randomBytes(32).toString('hex');

const made = [];
function tmpDir() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-test-')); made.push(d); return d; }
function cleanup() { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); }

/** A running module on a free port. now: the module's "today" (a Date). */
async function startModule({ now, office = 'tz=America/Los_Angeles;days=1,2,3,4' } = {}) {
  const dir = tmpDir();
  const store = createStore({ dir });
  const logs = [];
  const app = createApp({ secret: SECRET, store, log: (l) => logs.push(l), now: now ? () => new Date(now.getTime()) : undefined });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const port = app.server.address().port;
  /** A signed request, as the Dashboard sends it. */
  function call(method, url, { user = 'owner1', name = 'Olive Owner', roles = 'owner', body = null, headers = {}, sign = true } = {}) {
    return new Promise((resolve, reject) => {
      const time = String(Date.now());
      const base = '/m/tasks';
      const h = { ...headers };
      if (sign) {
        Object.assign(h, { 'X-TDC-User': user, 'X-TDC-Name': encodeURIComponent(name), 'X-TDC-Roles': roles, 'X-TDC-Base': base, 'X-TDC-Time': time,
          'X-TDC-Sig': tdcSignature(SECRET, time, method, url, user, roles, base) });
        if (office) h['X-TDC-Office'] = office;
      }
      const data = body === null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
      if (data) { h['Content-Type'] = 'application/json'; h['Content-Length'] = data.length; }
      const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: h, agent: false }, (res) => {
        const chunks = []; res.on('data', (c) => chunks.push(c));
        res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* html */ } resolve({ status: res.statusCode, text, json, headers: res.headers }); });
      });
      req.on('error', reject);
      if (data) req.write(data);
      req.end();
    });
  }
  const api = (op, payload = {}, who = {}) => call('POST', '/api', { ...who, body: { op, ...payload } });
  return { dir, store, port, call, api, logs, close: () => new Promise((r) => app.close(r)) };
}

const STAFF = { user: 'asst1', name: 'Andy Assistant', roles: 'assistant' };

/** A made-up Full backup, as the Hostinger app's Setup › Import & export › Full backup saves it. */
function sampleBackup({ today = '2026-12-10' } = {}) {
  const at = (d, h = 17) => `${d}T${String(h).padStart(2, '0')}:00:00.000Z`;
  const tasks = [
    { id: 't-water', name: 'Flush dental unit waterlines', freq: 'Daily', list: 'daily', order: 1, subs: [{ id: 's1', name: 'Op 1' }, { id: 's2', name: 'Op 2' }] },
    { id: 't-spore', name: 'Spore test the autoclave', freq: 'Weekly', list: 'weekly', order: 2, wday: 1 },
    { id: 't-shock', name: 'Shock treat waterlines', freq: 'Monthly', list: 'monthly', order: 3 },
    { id: 't-eyewash', name: 'Check eyewash station', freq: 'Weekly', list: 'weekly', order: 4 },
    { id: 't-fire', name: 'Inspect fire extinguishers', freq: 'Yearly', list: 'yearly', order: 5, dueBy: '03-15' },
    { id: 't-drill', name: 'Fire drill', freq: 'Quarterly', list: 'quarterly', order: 6, quarters: [1, 3] },
    { id: 't-vents', name: 'Vacuum the vents', freq: 'Downtime', list: 'downtime', order: 7 },
    { id: 't-old', name: 'Old task that is off', freq: 'Monthly', list: 'monthly', order: 8, off: true },
  ];
  const log = [
    { id: 'l1', date: '2026-12-01', initials: 'AB', note: '', at: at('2026-12-01'), by: null, taskId: 't-spore', scope: null },
    { id: 'l2', date: '2026-11-03', initials: 'CD', note: 'All clear', at: at('2026-11-03'), by: null, taskId: 't-shock', scope: null },
    { id: 'l3', date: '2026-12-09', initials: 'AB', note: '', at: at('2026-12-09'), by: null, taskId: null, scope: 'daily', taskIds: ['t-water'] },
    { id: 'l4', date: '2025-03-10', initials: 'EF', note: '', at: at('2025-03-10'), by: null, taskId: 't-fire', scope: null },
  ];
  for (const e of log) {
    const ids = e.taskId ? [e.taskId] : e.taskIds;
    for (const id of ids) { const t = tasks.find((x) => x.id === id); if (!t.lastDone || e.date > t.lastDone.date) t.lastDone = { date: e.date, initials: e.initials, note: e.note, logId: e.id, at: e.at }; }
  }
  return { app: 'TDC Office Tasks', kind: 'backup', version: 1, exportedAt: at(today, 20), tasks,
    settings: { team: ['AB', 'CD', 'EF'], clinic: [1, 2, 3, 4], rules: { Weekly: { soon: 3 } }, resets: {} }, log };
}

module.exports = { SECRET, startModule, STAFF, sampleBackup, tmpDir, cleanup };
