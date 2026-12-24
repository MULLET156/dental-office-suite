'use strict';
// Open Dental, only through the gateway with this module's own key, using the
// shared core/ code (CONTRACT §7). No Open Dental calls are written here: this
// file only picks which core tools the module may use, and trims what comes back
// to what the pages need. Nothing from Open Dental is written to disk.
const crypto = require('node:crypto');
const { createGatewayClient, checkStage } = require('../vendor/opendental-core/gateway-client');
const { buildTools } = require('../vendor/opendental-core/tools');
const { feeSchedFor, feeIn } = require('../vendor/opendental-core/plan-change');
const { buildClinicalTools } = require('../vendor/opendental-core/clinical-tools');

// Reading tools. Some of these are also offered to Claude (see drafting.js).
const READ_TOOLS = new Set([
  'od_search_patients', 'od_get_patient', 'od_get_procedures', 'od_get_treatment_plans',
  'od_lookup_procedure_code', 'od_list_treatment_priorities', 'od_get_procedure_notes',
  'od_get_appointments', // today's patient list (never given to Claude)
  'od_get_tooth_chart', // missing teeth, for partials (Ryan, 2026-12-18; never given to Claude)
]);
// Writing tools. Only writer.js uses these, and only after Confirm. Never given to Claude.
const WRITE_TOOLS = new Set([
  'od_plan_procedure', 'od_create_treatment_plan', 'od_add_to_treatment_plan',
  'od_set_treatment_plan_priorities', 'od_add_group_note', 'od_append_procedure_note',
  'od_chart_procedure', // findings only: write() refuses any status but condition
  // Option B as a Saved plan, and Undo (Ryan, 2026-12-13): only writer.js, after Confirm or Undo.
  'od_save_treatment_plan', 'od_delete_treatment_plan', 'od_remove_planned_procedure',
  'od_update_treatment_plan', // the exam note at the end of the plan note (Ryan, 2026-12-13)
]);

const byName = (list) => new Map(list.map((t) => [t.name, t]));

function patientSummary(p) {
  if (!p || typeof p !== 'object') return null;
  return {
    PatNum: Number(p.PatNum),
    LName: p.LName || '',
    FName: p.FName || '',
    Preferred: p.Preferred || '',
    Birthdate: String(p.Birthdate || '').slice(0, 10),
    PatStatus: p.PatStatus || '',
  };
}

function shortName(p) {
  if (!p) return '';
  // Suite rule: first initial + last name ("F. Last").
  const i = String(p.Preferred || p.FName || '').charAt(0);
  return `${i ? `${i}. ` : ''}${p.LName || ''}`.trim();
}

// Reads give up after 12 s, so a stuck gateway shows a clear message instead of a 45 s wait.
// Writes keep the long wait: a write that gives up early may still have happened.
const READ_TIMEOUT_MS = 12000;
const WRITE_TIMEOUT_MS = 45000;

function createOd({ url, key, fetch, now = () => Date.now(), readTimeoutMs = READ_TIMEOUT_MS }) {
  const client = createGatewayClient({ url, key, fetch, timeoutMs: readTimeoutMs });
  const writeClient = createGatewayClient({ url, key, fetch, timeoutMs: WRITE_TIMEOUT_MS });
  // One set of tools for the life of the process, so their small caches
  // (procedure codes, priority names) are shared. Memory only.
  const reads = byName([...buildTools(client), ...buildClinicalTools(client, { allowChartChanges: false })]);
  const writes = byName(buildClinicalTools(writeClient, { allowChartChanges: true }));

  async function read(name, args = {}) {
    if (!READ_TOOLS.has(name)) throw new Error(`Not a reading tool: ${name}`);
    return reads.get(name).run(args);
  }
  async function write(name, args) {
    if (!WRITE_TOOLS.has(name)) throw new Error(`Not a writing tool: ${name}`);
    // Charting a procedure complete would post a fee; Treatment Planner only charts findings.
    if (name === 'od_chart_procedure' && (!args || args.status !== 'condition')) throw new Error('Treatment Planner charts findings (conditions) only.');
    return writes.get(name).run(args);
  }

  // Short memory-only cache for patient names (tiles and history must answer fast).
  const names = new Map();
  const NAME_TTL = 15 * 60 * 1000;
  function remember(p) { if (p && p.PatNum) names.set(Number(p.PatNum), { name: shortName(p), at: now() }); }
  function cachedName(patNum) {
    const hit = names.get(Number(patNum));
    if (!hit || now() - hit.at > NAME_TTL) { names.delete(Number(patNum)); return null; }
    return hit.name;
  }

  async function getPatient(patNum) {
    const r = await read('od_get_patient', { pat_num: Number(patNum) });
    const p = patientSummary(r.results);
    remember(p);
    return p;
  }

  async function searchPatients(q) {
    q = String(q || '').trim();
    if (!q) return [];
    if (/^\d{1,9}$/.test(q)) {
      try { const p = await getPatient(Number(q)); return p ? [p] : []; } catch (e) { if (e.status === 404 || e.code === 'not_found') return []; throw e; }
    }
    let last; let first;
    if (q.includes(',')) [last, first] = q.split(',').map((s) => s.trim());
    else {
      const parts = q.split(/\s+/);
      if (parts.length > 1) { first = parts[0]; last = parts.slice(1).join(' '); } else last = q;
    }
    const args = { max_rows: 25 };
    if (last) args.last_name = last;
    if (first) args.first_name = first;
    const r = await read('od_search_patients', args);
    const rows = (Array.isArray(r.results) ? r.results : []).map(patientSummary).filter(Boolean);
    rows.forEach(remember);
    return rows;
  }

  let pri = null;
  async function priorities() {
    if (!pri || now() - pri.at > 10 * 60 * 1000) {
      const r = await read('od_list_treatment_priorities', {});
      pri = {
        at: now(),
        list: (r.results?.priorities || []).map((d) => ({ name: String(d.name), defNum: Number(d.DefNum) })),
        // The office's diagnosis list (Open Dental definitions, category Diagnosis); "None" isn't one.
        dx: (r.results?.diagnoses || []).map((d) => ({ name: String(d.name), defNum: Number(d.DefNum) })).filter((d) => d.defNum > 0 && !/^none$/i.test(d.name)),
      };
    }
    return pri.list;
  }

  async function diagnoses() { await priorities(); return pri.dx; }

  // The office's procedure buttons (Connector report `procedure_buttons`), kept 15 minutes.
  // Office settings only. Empty when the gateway can't give them (older gateway, demo).
  let btn = { at: 0, list: [] };
  async function procedureButtons() {
    if (!btn.at || now() - btn.at > 15 * 60 * 1000) {
      let list = [];
      try { const r = await client.runReport('procedure_buttons', {}); list = Array.isArray(r.rows) ? r.rows : []; } catch { list = []; }
      btn = { at: now(), list };
    }
    return btn.list;
  }

  /** Exact procedure code lookup: { ProcCode, Descript, TreatArea } or null. */
  async function lookupCode(code) {
    const c = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9.\-]{1,15}$/.test(c)) return null;
    const r = await read('od_lookup_procedure_code', { query: c, max_rows: 5 });
    const hit = (r.results || []).find((x) => String(x.ProcCode).toUpperCase() === c);
    return hit ? { ProcCode: hit.ProcCode, CodeNum: Number(hit.CodeNum) || 0, Descript: hit.Descript || hit.AbbrDesc || '', TreatArea: String(hit.TreatArea || '') } : null;
  }

  /**
   * The fee Open Dental will put on each planned code for this patient (Ryan, 2026-12-23): the
   * core's own feeSchedFor + feeIn (patient's schedule, else primary insurance plan's, else the
   * provider's). { from, byCode: { D2740: 1572 } } or null when it can't be read (opendental-claude #162).
   * Fee rows are cached 15 minutes, memory only.
   */
  const feeCache = new Map();
  async function planFees(patNum, codes, provNum = 0) {
    let sched;
    try { sched = await feeSchedFor(client, Number(patNum), Number(provNum) || 0); } catch { return null; }
    if (!sched) return null;
    const byCode = {};
    for (const code of [...new Set(codes.map((c) => String(c || '').toUpperCase()).filter(Boolean))]) {
      const info = await lookupCode(code).catch(() => null);
      if (!info || !info.CodeNum) continue;
      const key = `${sched.feeSched}:${info.CodeNum}:${Number(provNum) || 0}`;
      const hit = feeCache.get(key);
      if (hit && now() - hit.at < 15 * 60 * 1000) { if (hit.amount !== null) byCode[code] = hit.amount; continue; }
      let amount = null;
      try { amount = await feeIn(client, sched.feeSched, info.CodeNum, Number(provNum) || 0, 0); } catch { return null; }
      feeCache.set(key, { amount, at: now() });
      if (amount !== null) byCode[code] = amount;
    }
    return { from: sched.from, byCode };
  }

  async function report(name, params, opts) { return client.runReport(name, params, opts); }

  function reset() { names.clear(); pri = null; feeCache.clear(); }
  return { client, read, write, getPatient, searchPatients, priorities, diagnoses, procedureButtons, lookupCode, planFees, report, cachedName, remember, reset, health: () => client.health(), checkStage: (stage) => checkStage(client, stage) };
}

/**
 * Demo or real Open Dental (CONTRACT §1, 2026-11-30): the gateway's /health says
 * "opendental": "demo" | "real" | "not-set". During the switch-over older gateways
 * only say "stage" ("design" = demo, "live" = real) or "fake": true (demo).
 */
function openDentalKind(h) {
  if (!h || typeof h !== 'object') return 'not-set';
  if (['demo', 'real', 'not-set'].includes(h.opendental)) return h.opendental;
  if (h.fake === true || h.stage === 'design') return 'demo';
  if (h.stage === 'live') return 'real';
  return 'not-set';
}

/**
 * The gateway connection, rebuilt when the Dashboard changes GATEWAY_KEY or
 * GATEWAY_URL in module.env (CONTRACT §8), so the new key works without a
 * restart. Until a key is set, every call fails with code "not_configured".
 */
// The shared core keeps the office's procedure codes (and priorities) in memory with no expiry,
// so codes added in Open Dental later (e.g. N2740, 2026-12-11) were never seen. Rebuilding the
// client every 15 minutes picks them up; Settings → Save rebuilds it at once.
const REFRESH_MS = 15 * 60 * 1000;

function createSwitchableOd({ getUrl, getKey, fetch, now, refreshMs = REFRESH_MS }) {
  let inner = null;
  let builtFor = '';
  let builtAt = 0;
  const clock = () => (typeof now === 'function' ? now() : Date.now());
  function current() {
    const url = getUrl() || 'http://127.0.0.1:8787';
    const key = getKey();
    if (!key) {
      inner = null; builtFor = '';
      throw Object.assign(new Error('This module has no gateway key yet. Ryan: switch Treatment Planner on in Dashboard → Settings → Modules; the gateway then adds its key (on a laptop: GATEWAY_KEY in .env).'), { code: 'not_configured' });
    }
    const id = crypto.createHash('sha256').update(`${url}\n${key}`).digest('hex');
    if (!inner || builtFor !== id || clock() - builtAt > refreshMs) { inner = createOd({ url, key, fetch, now }); builtFor = id; builtAt = clock(); }
    return inner;
  }
  const call = (name) => (...args) => {
    let od;
    try { od = current(); } catch (e) { return Promise.reject(e); }
    return od[name](...args);
  };
  return {
    read: call('read'), write: call('write'), getPatient: call('getPatient'), searchPatients: call('searchPatients'),
    priorities: call('priorities'), diagnoses: call('diagnoses'), procedureButtons: call('procedureButtons'), lookupCode: call('lookupCode'), planFees: call('planFees'), report: call('report'), health: call('health'), checkStage: call('checkStage'),
    cachedName: (n) => (inner ? inner.cachedName(n) : null),
    /** Forget everything remembered from Open Dental (names, codes, priorities). */
    reset() { inner = null; builtFor = ''; },
    remember: (p) => inner && inner.remember(p),
    configured: () => !!getKey(),
  };
}

module.exports = { createOd, createSwitchableOd, openDentalKind, READ_TOOLS, WRITE_TOOLS, patientSummary, shortName };
