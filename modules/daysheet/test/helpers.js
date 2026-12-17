'use strict';
// Test helpers: a fake Open Dental gateway with invented patients, and a way to
// call the module the way the Dashboard does (signed). Fake data only.
const http = require('node:http');
const crypto = require('node:crypto');
const { tdcSignature, tdcSignature2 } = require('../lib/tdc-verify');
const { createApp } = require('../lib/app');
const { createData, settingsFrom } = require('../lib/data');
const { createClient } = require('../vendor/opendental-core/odclient');

const SECRET = crypto.randomBytes(32).toString('hex');
const TODAY = '2026-11-16';
const KEY = 'odg_test_key_for_unit_tests_0001';

// Invented people only. Hygiene codes never appear in unscheduled rows (the gateway leaves them out).
function fakeRows(name, params) {
  const d = params.date || TODAY;
  switch (name) {
    case 'daysheet':
      return [
        { AptNum: 501, AptDateTime: `${d} 08:00:00`, Time: '08:00', Minutes: 60, Status: 'Complete', PatNum: 9001, LName: 'Testerson', FName: 'Alex', Preferred: '', ProvNum: 1, ProvHyg: 3, Provider: 'DOC1', Hygienist: 'HYG1', OpName: 'Hyg 1', IsHygiene: true, IsNewPatient: false, Confirmed: 'Confirmed', Procedures: 'D1110, D0120', ScheduledFee: 180, Age: 41, ProcDescript: 'PerEx, Pro' },
        { AptNum: 502, AptDateTime: `${d} 09:30:00`, Time: '09:30', Minutes: 90, Status: 'Scheduled', PatNum: 9002, LName: 'Sampleton', FName: 'Bea', Preferred: 'B', ProvNum: 1, ProvHyg: 0, Provider: 'DOC1', Hygienist: null, OpName: 'Op 1', IsHygiene: false, IsNewPatient: false, Confirmed: 'Texted', Procedures: 'D2740 #30', ScheduledFee: 1350, Age: 58, ProcDescript: 'Seat crown #30' },
        { AptNum: 503, AptDateTime: `${d} 13:00:00`, Time: '13:00', Minutes: 60, Status: 'Scheduled', PatNum: 9003, LName: 'Mockford', FName: 'Cy', Preferred: '', ProvNum: 2, ProvHyg: 0, Provider: 'DOC2', Hygienist: null, OpName: 'Op 2', IsHygiene: false, IsNewPatient: true, Confirmed: 'Unconfirmed', Procedures: 'D0150, D0210', ScheduledFee: 290, Age: null },
        ...(params.include_broken === 'true' ? [{ AptNum: 504, AptDateTime: `${d} 15:00:00`, Time: '15:00', Minutes: 30, Status: 'Broken', PatNum: 9004, LName: 'Fakely', FName: 'Dee', Preferred: '', ProvNum: 1, ProvHyg: 0, Provider: 'DOC1', Hygienist: null, OpName: 'Op 1', IsHygiene: false, IsNewPatient: false, Confirmed: '', Procedures: 'D2391', ScheduledFee: 210, Age: 33 }] : []),
      ];
    case 'xray_history':
      return [
        { PatNum: 9001, LName: 'Testerson', FName: 'Alex', Category: 'BWX', LastDate: '2025-10-01', Limit: '1 per 12 months', NextCovered: '2026-10-01', CoveredNow: true, AsOf: TODAY },
        { PatNum: 9001, LName: 'Testerson', FName: 'Alex', Category: 'FMX', LastDate: '2024-01-05', Limit: '1 per 5 years', NextCovered: '2029-01-05', CoveredNow: false, AsOf: TODAY },
        { PatNum: 9002, LName: 'Sampleton', FName: 'Bea', Category: 'BWX', LastDate: null, Limit: null, NextCovered: null, CoveredNow: null, AsOf: TODAY },
        { PatNum: 9003, LName: 'Mockford', FName: 'Cy', Category: 'PANO', LastDate: '2021-11-16', Limit: '1 per 5 years', NextCovered: TODAY, CoveredNow: true, AsOf: TODAY },
      ].filter((r) => !params.patients || params.patients.map(Number).includes(r.PatNum));
    case 'unscheduled_treatment': {
      const all = [
        { PatNum: 9002, LName: 'Sampleton', FName: 'Bea', ProcNum: 7001, ProcCode: 'D2950', Descript: 'core buildup', ToothNum: '30', Surf: '', Fee: 320, DateTP: '2025-09-01', Priority: 'Urgent', PatientTotal: 1520, PatientOldestDateTP: '2025-09-01', AsOf: TODAY },
        { PatNum: 9002, LName: 'Sampleton', FName: 'Bea', ProcNum: 7004, ProcCode: 'D2950', Descript: 'core buildup', ToothNum: '19', Surf: '', Fee: 300, DateTP: '2026-10-01', Priority: '2', PatientTotal: 1820, PatientOldestDateTP: '2025-09-01', AsOf: TODAY },
        { PatNum: 9002, LName: 'Sampleton', FName: 'Bea', ProcNum: 7002, ProcCode: 'D2740', Descript: 'crown - porcelain/ceramic', ToothNum: '19', Surf: '', Fee: 1200, DateTP: '2026-10-01', Priority: '', PatientTotal: 1520, PatientOldestDateTP: '2025-09-01', AsOf: TODAY },
        { PatNum: 9005, LName: 'Exampleby', FName: 'Eli', ProcNum: 7003, ProcCode: 'D2392', Descript: 'resin - two surfaces', ToothNum: '3', Surf: 'MO', Fee: 240, DateTP: '2026-06-01', Priority: '', PatientTotal: 240, PatientOldestDateTP: '2026-06-01', AsOf: TODAY },
      ];
      return all.filter((r) => !params.patients || params.patients.map(Number).includes(r.PatNum));
    }
    case 'insurance_remaining': {
      const all = [
        { PatNum: 9001, LName: 'Testerson', FName: 'Alex', Carrier: 'Pretend Mutual', AnnualMax: 1500, Used: 300, Remaining: 1200, BenefitYearStart: '2026-01-01', IsEstimate: true, LastVerified: TODAY, AsOf: TODAY },
        { PatNum: 9002, LName: 'Sampleton', FName: 'Bea', Carrier: 'Imaginary Dental', AnnualMax: 2000, Used: 1068, Remaining: 932, BenefitYearStart: '2026-01-01', IsEstimate: true, LastVerified: '2025-01-15', AsOf: TODAY },
        { PatNum: 9003, LName: 'Mockford', FName: 'Cy', Carrier: 'Nowhere Benefits', AnnualMax: null, Used: 0, Remaining: null, BenefitYearStart: '2026-01-01', IsEstimate: true, AsOf: TODAY },
      ];
      return all.filter((r) => !params.patients || params.patients.map(Number).includes(r.PatNum));
    }
    case 'daysheet_goals':
      return [
        { ProvNum: 1, Provider: 'DOC1', IsHygienist: false, HourlyGoal: 600, Hours: 6, Goal: 3600, ScheduledProduction: 1350 },
        { ProvNum: 3, Provider: 'HYG1', IsHygienist: true, HourlyGoal: 150, Hours: 8, Goal: 1200, ScheduledProduction: 180 },
        { ProvNum: 2, Provider: 'DOC2', IsHygienist: false, HourlyGoal: 0, Hours: 0, Goal: 0, ScheduledProduction: 290 },
      ];
    case 'operatories':
      return [
        { OperatoryNum: 1, OpName: 'Op 1', Abbrev: 'O1', ProvDentist: 1, ProvHygienist: 0, IsHygiene: 0, ClinicNum: 0, IsHidden: 0 },
        { OperatoryNum: 2, OpName: 'Op 2', Abbrev: 'O2', ProvDentist: 2, ProvHygienist: 0, IsHygiene: 0, ClinicNum: 0, IsHidden: 0 },
        { OperatoryNum: 3, OpName: 'Hyg 1', Abbrev: 'H1', ProvDentist: 0, ProvHygienist: 3, IsHygiene: 1, ClinicNum: 0, IsHidden: 0 },
      ];
    case 'lab_cases_open':
      return [
        { LabCaseNum: 801, PatNum: 9002, LName: 'Sampleton', FName: 'Bea', Lab: 'Pretend Lab', ProvNum: 1, DateTimeCreated: '2026-11-01 10:00:00', DateTimeSent: '2026-11-02 10:00:00', DateTimeDue: '2026-11-15 12:00:00', DateTimeRecd: '0001-01-01 00:00:00', AptNum: 502, SeatAppt: `${TODAY} 09:30:00`, AptStatus: 1, Status: 'at_lab', Overdue: 1, SeatRisk: 1, Instructions: 'Shade A2 (fake)' },
        { LabCaseNum: 802, PatNum: 9006, LName: 'Placeholder', FName: 'Flo', Lab: 'In-house mill', ProvNum: 1, DateTimeCreated: '2026-11-10 10:00:00', DateTimeSent: '0001-01-01 00:00:00', DateTimeDue: '2026-11-19 12:00:00', DateTimeRecd: '0001-01-01 00:00:00', AptNum: 610, SeatAppt: '2026-11-20 10:00:00', AptStatus: 1, Status: 'not_sent', Overdue: 0, SeatRisk: 1, Instructions: '' },
        { LabCaseNum: 803, PatNum: 9007, LName: 'Dummer', FName: 'Gus', Lab: 'Pretend Lab', ProvNum: 1, DateTimeCreated: '2026-11-01 10:00:00', DateTimeSent: '2026-11-02 10:00:00', DateTimeDue: '2026-11-12 12:00:00', DateTimeRecd: '2026-11-12 09:00:00', AptNum: 611, SeatAppt: '2026-11-18 10:00:00', AptStatus: 1, Status: 'received_not_checked', Overdue: 0, SeatRisk: 0, Instructions: '' },
      ];
    case 'goals_by_day':
    case 'production_by_day': {
      // Weekdays from..to: two providers' goals, or a day's production.
      const out = [];
      for (let t = Date.parse(params.from + 'T00:00:00Z'); t <= Date.parse(params.to + 'T00:00:00Z'); t += 86400000) {
        const k = new Date(t).toISOString().slice(0, 10);
        const wd = new Date(t).getUTCDay();
        if (wd === 0 || wd === 6) continue;
        if (name === 'production_by_day') out.push({ ProcDate: k, GrossProduction: 4000, ProcCount: 20 });
        else out.push({ Date: k, ProvNum: 1, Provider: 'DOC1', IsHygienist: false, HourlyGoal: 600, Hours: 6, Goal: 3600, ScheduledProduction: k === TODAY ? 1350 : 2500 }, { Date: k, ProvNum: 3, Provider: 'HYG1', IsHygienist: true, HourlyGoal: 150, Hours: 8, Goal: 1200, ScheduledProduction: k === TODAY ? 180 : 900 });
      }
      return out;
    }
    case 'daily_wins':
      return [{ Date: params.date, Production: 5100, NewPatients: 2, ScheduledProcedures: 7, ScheduledAmount: 4350, SameDayProcedures: 1, SameDayAmount: 180 }];
    case 'next_openings':
      return [
        { Kind: 'production', Date: TODAY, Start: '14:00:00', End: '15:00:00', Minutes: 60, OpNum: 1, ProvNum: 1 },
        { Kind: 'production', Date: '2026-11-19', Start: '08:00:00', End: '11:00:00', Minutes: 180, OpNum: 1, ProvNum: 1 },
        { Kind: 'filling', Date: '2026-11-18', Start: '10:00:00', End: '10:30:00', Minutes: 30, OpNum: 2, ProvNum: 2 },
        { Kind: 'hygiene', Date: '2026-11-17', Start: '09:00:00', End: '10:00:00', Minutes: 60, OpNum: 3, ProvNum: 3 },
      ];
    case 'recall_for_patients':
      // 9003 leaves without the next visit booked; the others are booked.
      return params.patients.map(Number).map((n) => ({ PatNum: n, RecallType: 'Prophy', RecallDue: '2027-05-16', NextVisit: n === 9003 ? null : '2027-05-20' }));
    case 'plan_status':
      return [
        { PatNum: 9002, Status: 'schedule', Procedures: 1, Total: 320, Codes: 'D2950', OldestDateTP: '2025-09-01', LastVisit: '2026-01-10' },
        { PatNum: 9002, Status: 'discuss', Procedures: 2, Total: 1500, Codes: 'D2740,D2950', OldestDateTP: '2026-10-01', LastVisit: '2026-01-10' },
        { PatNum: 9003, Status: 'declined', Procedures: 1, Total: 500, Codes: 'D6010', OldestDateTP: '2026-02-01', LastVisit: '2026-03-01' },
      ].filter((r) => params.patients.map(Number).includes(r.PatNum));
    default:
      return null;
  }
}

/**
 * A pretend gateway with invented people. opendental: "demo" | "real" | "not-set" (what new
 * gateways report, CONTRACT §1), or null to act like an older gateway that only says stage/fake.
 */
function startFakeGateway({ opendental = 'demo', stage = 'design', fake = true, port = 0 } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      if (server.delayMs) await new Promise((r) => setTimeout(r, server.delayMs));
      const url = new URL(req.url, 'http://gw');
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (url.pathname === '/health') return send(200, { ok: true, version: '0.24.0', ...(server.opendental ? { opendental: server.opendental } : {}), stage: server.stage, fake: server.fake });
      if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { error: { message: 'bad key' } });
      // Gateway action plan_xray (opendental-claude 0.37): D0272 is "already planned", others unknown.
      if (req.method === 'POST' && url.pathname === '/v1/actions/plan_xray') {
        const b = JSON.parse(body || '{}');
        server.actions = [...(server.actions || []), b];
        if (!['D0272', 'D0274', 'D0210'].includes(b.code)) return send(403, { error: { message: 'code not on the office x-ray list' } });
        if (b.code === 'D0272') return send(409, { error: { message: 'already planned' } });
        return send(200, { ok: true, ProcNum: 1, AptNum: b.AptNum, procCode: b.code });
      }
      const m = url.pathname.match(/^\/v1\/reports\/([a-z0-9_]+)$/);
      if (!m) return send(403, { error: { message: 'not allowed' } });
      const params = (body && JSON.parse(body).params) || {};
      calls.push({ report: m[1], params });
      const rows = fakeRows(m[1], params);
      if (!rows) return send(403, { error: { message: 'not allowed for this key' } });
      return send(200, { report: m[1], count: rows.length, truncated: false, rows });
    });
  });
  server.opendental = opendental;
  server.stage = stage;
  server.fake = fake;
  server.calls = calls;
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function startModule({ gateway, gatewayUrl, demoOnly = true, today = TODAY, wrapClient = null, tileMs, env = null, flexUrl = null } = {}) {
  const logs = [];
  const url = gatewayUrl || `http://127.0.0.1:${gateway.address().port}`;
  const client = wrapClient ? wrapClient(createClient({ gatewayUrl: url, gatewayKey: KEY, timeoutMs: 20000 })) : undefined;
  const data = createData({ gatewayUrl: url, gatewayKey: KEY, demoOnly, client, ...(env ? { settings: settingsFrom(env) } : {}) });
  const app = createApp({ secret: SECRET, data, log: (o) => logs.push(JSON.stringify(o)), today: () => today, hour: () => 8, ...(tileMs ? { tileMs } : {}), ...(flexUrl !== null ? { flexUrl: () => flexUrl } : {}) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  return { app, data, logs, port: app.address().port };
}

function call(port, method, pathAndQuery, { user = 'jtester', name = 'Jo Tester', roles = 'front', base = '/m/daysheet', sign = true, time = Date.now(), headers: extra = {}, form = null, prov = null } = {}) {
  const headers = { ...extra };
  const body = form ? new URLSearchParams(form).toString() : null;
  if (body) { headers['content-type'] = 'application/x-www-form-urlencoded'; headers['content-length'] = Buffer.byteLength(body); }
  if (sign) {
    headers['x-tdc-user'] = user; headers['x-tdc-name'] = name; headers['x-tdc-roles'] = roles; headers['x-tdc-base'] = base;
    headers['x-tdc-time'] = String(time);
    headers['x-tdc-sig'] = tdcSignature(SECRET, String(time), method, pathAndQuery, user, roles, base);
    if (prov !== null) { // the login's provider (CONTRACT §3, #210), signed with X-TDC-Sig2
      headers['x-tdc-prov'] = String(prov);
      headers['x-tdc-sig2'] = tdcSignature2(SECRET, String(time), method, pathAndQuery, user, roles, base, String(prov));
    }
  }
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: pathAndQuery, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* html */ } resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    req.on('error', reject);
    req.end(body || undefined);
  });
}

const close = (s) => new Promise((r) => s.close(r));

module.exports = { SECRET, TODAY, KEY, startFakeGateway, startModule, call, close };
