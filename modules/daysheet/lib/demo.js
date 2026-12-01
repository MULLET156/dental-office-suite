'use strict';
/**
 * Demo or real Open Dental (CONTRACT §1, Ryan 2026-11-30).
 *
 * The gateway's /health says "opendental": "demo" | "real" | "not-set" (detected by the
 * gateway, never typed). Older gateways only say "stage" ("design" = demo, "live" = real)
 * and "fake"; both are read during the switch-over.
 *
 * TDC_DEMO_ONLY=on (laptops, tests, CI): anything but "demo" stops patient pages, so a test
 * setup can never touch real patients. Unset (the office): demo or real both work; the
 * Dashboard's header shows a "Demo data" badge for demo (CONTRACT §6), not the Daysheet.
 * Old setting: TDC_STAGE=design counts as TDC_DEMO_ONLY=on, TDC_STAGE=live as unset.
 */

const ON = new Set(['on', 'true', 'yes', '1']);

/** true when this copy must only ever see the demo Open Dental. */
function demoOnlyFrom(env = process.env) {
  const v = String(env.TDC_DEMO_ONLY || '').trim().toLowerCase();
  if (v) return ON.has(v);
  return String(env.TDC_STAGE || '').trim().toLowerCase() === 'design';
}

/** What the gateway is connected to: "demo", "real" or "not-set". */
function openDentalKind(h) {
  if (h && typeof h.opendental === 'string' && ['demo', 'real', 'not-set'].includes(h.opendental)) return h.opendental;
  if (h && (h.fake === true || h.stage === 'design')) return 'demo';
  return 'real';
}

const configError = (message) => Object.assign(new Error(message), { code: 'config' });

/** Ask the gateway; throw (code "config") when this copy mustn't serve patient pages. */
async function checkOpenDental(client, demoOnly) {
  const h = await client.health();
  const kind = openDentalKind(h);
  if (kind === 'not-set') throw configError('The gateway is not connected to an Open Dental yet (Dashboard → Settings → Connections).');
  if (demoOnly && kind !== 'demo') throw configError('This copy only works with the demo Open Dental (TDC_DEMO_ONLY=on), but the gateway is connected to a real one. Refusing to serve patient pages.');
  return { health: h, kind };
}

module.exports = { demoOnlyFrom, openDentalKind, checkOpenDental };
