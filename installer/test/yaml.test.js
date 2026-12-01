'use strict';
// Checks tdc-office.yaml against CONTRACT §10 (TDC-Office-Plan). Needs Docker Compose to
// read the file; skips when it isn't installed (e.g. a Windows PC without Docker).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const FILE = path.join(__dirname, '..', 'tdc-office.yaml');
const text = fs.readFileSync(FILE, 'utf8');

function compose(...args) {
  const r = spawnSync('docker', ['compose', '-f', FILE, ...args, 'config', '--format', 'json'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return JSON.parse(r.stdout);
}
const cfg = compose();
const withTunnel = cfg && compose('--profile', 'outside');
const skip = cfg ? false : 'Docker Compose not available';

const MODULES = { 'tdc-daysheet': ['daysheet', '3101'], 'tdc-numbers': ['numbers', '3104'], 'tdc-finder': ['finder', '3102'], 'tdc-insurance': ['insurance', '3108'] };
const mount = (s, target) => (s.volumes || []).find((v) => v.target === target);

test('the three settings are at the top, before any service', () => {
  const top = text.slice(0, text.indexOf('\nservices:'));
  assert.match(top, /device: \/mnt\/POOL\/dental-office-suite/);
  assert.match(top, /port: &port "3443"/);
  assert.match(top, /tz: &tz America\//);
  assert.match(top, /setup_code: &setup_code ""/, 'the setup code ships blank, never a default anyone could look up');
});

test('images are the published ghcr.io ones (CONTRACT §10)', { skip }, () => {
  const want = {
    'tdc-gateway': 'ghcr.io/mullet156/opendental-claude:latest',
    'tdc-dashboard': 'ghcr.io/mullet156/tdc-dental-dashboard:latest',
    'tdc-daysheet': 'ghcr.io/mullet156/tdc-dental-daysheet:latest',
    'tdc-numbers': 'ghcr.io/mullet156/tdc-practice-numbers:latest',
    'tdc-voice': 'ghcr.io/mullet156/tdc-voice-charting:latest',
    'tdc-opendental-demo': 'ghcr.io/mullet156/opendental-demo:latest',
    'tdc-finder': 'ghcr.io/mullet156/tdc-treatment-finder:latest',
    'tdc-insurance': 'ghcr.io/mullet156/tdc-insurance:latest',
  };
  for (const [n, img] of Object.entries(want)) assert.equal(cfg.services[n].image, img, n);
});

test('every part: host network, user 568, no published ports, restarts', { skip }, () => {
  for (const [n, s] of Object.entries(cfg.services)) {
    if (n === 'tdc-setup') continue;
    assert.equal(s.network_mode, 'host', n);
    assert.equal(s.user, '568:568', n);
    assert.ok(!s.ports || s.ports.length === 0, `${n} publishes ports`);
    assert.equal(s.restart, 'unless-stopped', n);
    assert.equal(s.depends_on['tdc-setup'].condition, 'service_completed_successfully', n);
  }
});

test('Dashboard: the port from the top, office network', { skip }, () => {
  const e = cfg.services['tdc-dashboard'].environment;
  assert.equal(e.PORT, '3443');
  assert.equal(e.HOST, '0.0.0.0');
  assert.equal(e.SETUP_CODE, '', 'blank: the Dashboard makes up a code per install');
});

test('data folder layout matches CONTRACT §10', { skip }, () => {
  const s = cfg.services;
  assert.equal(mount(s['tdc-gateway'], '/config').volume.subpath, 'gateway');
  assert.equal(mount(s['tdc-gateway'], '/module-settings').volume.subpath, 'module-settings');
  assert.equal(mount(s['tdc-dashboard'], '/config').volume.subpath, 'dashboard');
  assert.equal(mount(s['tdc-dashboard'], '/module-settings').volume.subpath, 'module-settings');
  // Both read the shared folder from where it's mounted (CONTRACT §8/§10, renamed 2026-11-30).
  assert.equal(s['tdc-dashboard'].environment.MODULE_SETTINGS_DIR, '/module-settings');
  assert.equal(s['tdc-gateway'].environment.TDC_MODULE_SETTINGS_DIR, '/module-settings');
  assert.ok(!mount(s['tdc-dashboard'], '/config').read_only);
  for (const [n, [id, port]] of Object.entries(MODULES)) {
    assert.equal(mount(s[n], '/config').volume.subpath, id, n);
    const shared = mount(s[n], '/config/shared');
    assert.equal(shared.volume.subpath, `module-settings/${id}`, n);
    assert.ok(!shared.read_only, `${n}'s runner must be able to write version.json there (CONTRACT §10, issue #83)`);
    assert.equal(s[n].volumes.length, 2, `${n} must see only its own folders`);
    assert.equal(s[n].environment.PORT, port, n);
  }
  // Only the Dashboard and gateway see the whole modules folder; nobody but the gateway sees gateway/.
  for (const [n, sv] of Object.entries(s)) {
    if (n === 'tdc-setup') continue;
    for (const v of sv.volumes || []) {
      if (v.volume && v.volume.subpath === 'gateway') assert.equal(n, 'tdc-gateway');
      if (v.volume && v.volume.subpath === 'module-settings') assert.ok(['tdc-gateway', 'tdc-dashboard'].includes(n), n);
    }
  }
});

test('tunnel is off by default and reaches nothing but its token folder', { skip }, () => {
  assert.ok(!cfg.services['tdc-tunnel'], 'tunnel must not start without the "outside" profile');
  const t = withTunnel.services['tdc-tunnel'];
  assert.equal(t.volumes.length, 1);
  assert.equal(t.volumes[0].volume.subpath, 'module-settings/tunnel');
  assert.equal(t.volumes[0].read_only, true);
});

test('AUTO_UPDATE is not set, so the Dashboard\'s Updates page decides (CONTRACT §10)', { skip }, () => {
  for (const [n, sv] of Object.entries(cfg.services)) {
    assert.ok(!sv.environment || sv.environment.AUTO_UPDATE === undefined, `${n} sets AUTO_UPDATE`);
  }
});

test('Voice Charting: laid out like the other modules, writes only to test patient 8133', { skip }, () => {
  const v = cfg.services['tdc-voice'];
  assert.equal(v.image, 'ghcr.io/mullet156/tdc-voice-charting:latest');
  assert.equal(v.network_mode, 'host');
  assert.equal(v.user, '568:568');
  assert.equal(v.environment.PORT, '3103');
  assert.equal(v.environment.WRITE_PATNUMS, '8133', 'writes stay on the test patient until Ryan says otherwise');
  assert.equal(v.volumes.length, 2);
  assert.equal(mount(v, '/config').volume.subpath, 'voice');
  const shared = mount(v, '/config/shared');
  assert.equal(shared.volume.subpath, 'module-settings/voice');
  assert.ok(!shared.read_only);
});

test('demo or real is detected, never set: no TDC_STAGE or TDC_DEMO_ONLY in the office file (CONTRACT §1)', { skip }, () => {
  for (const [n, sv] of Object.entries(cfg.services)) {
    const e = sv.environment || {};
    assert.equal(e.TDC_STAGE, undefined, `${n} still sets the retired TDC_STAGE`);
    assert.equal(e.TDC_DEMO_ONLY, undefined, `${n} sets TDC_DEMO_ONLY, which would refuse the practice's real Open Dental`);
  }
});

test('demo Open Dental: this machine only, its own folder, nothing else', { skip }, () => {
  const d = cfg.services['tdc-opendental-demo'];
  assert.equal(d.environment.HOST, '127.0.0.1', 'the demo must never listen on the office network');
  assert.equal(d.environment.PORT, '30223');
  assert.equal(d.volumes.length, 1);
  assert.equal(mount(d, '/config').volume.subpath, 'opendental-demo');
});

test('modules that write to Open Dental stay on test patient 8133 until Ryan says otherwise', { skip }, () => {
  for (const n of ['tdc-voice', 'tdc-insurance']) assert.equal(cfg.services[n].environment.WRITE_PATNUMS, '8133', n);
});
