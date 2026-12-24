'use strict';
// Checks tdc-office.yaml against CONTRACT §10 (plan/). Needs Docker Compose to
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
const skip = cfg ? false : 'Docker Compose not available';

const MODULES = { 'daysheet': ['daysheet', '3101'], 'numbers': ['numbers', '3104'], 'finder': ['finder', '3102'], 'insurance': ['insurance', '3108'], 'lab': ['lab', '3105'], 'notes': ['notes', '3109'], 'tasks': ['tasks', '3107'], 'hr': ['hr', '3111'] };
const mount = (s, target) => (s.volumes || []).find((v) => v.target === target);

test('the three settings are at the top, before any service', () => {
  const top = text.slice(0, text.indexOf('\nservices:'));
  assert.match(top, /device: \/mnt\/POOL\/dental-office-suite/);
  assert.match(top, /port: &port "3443"/);
  assert.match(top, /tz: &tz America\//);
  assert.match(top, /setup_code: &setup_code ""/, 'the setup code ships blank, never a default anyone could look up');
});

test('parts are named plainly, without "tdc-" (Ryan, 2026-12-05): dashboard, gateway, daysheet, lab...', { skip }, () => {
  for (const n of Object.keys(cfg.services)) assert.ok(!n.startsWith('tdc-'), `${n} still starts with tdc-`);
});

test('images are the published ghcr.io ones (CONTRACT §10)', { skip }, () => {
  const want = {
    'gateway': 'ghcr.io/mullet156/opendental-claude:latest',
    'dashboard': 'ghcr.io/mullet156/dental-office-suite/dashboard:latest',
    'daysheet': 'ghcr.io/mullet156/dental-office-suite/daysheet:latest',
    'numbers': 'ghcr.io/mullet156/dental-office-suite/numbers:latest',
    'planner': 'ghcr.io/mullet156/dental-office-suite/planner:latest',
    'notes': 'ghcr.io/mullet156/dental-office-suite/notes:latest',
    'speech': 'ghcr.io/mullet156/dental-office-suite/speech:latest',
    'opendental-demo': 'ghcr.io/mullet156/opendental-demo:latest',
    'finder': 'ghcr.io/mullet156/dental-office-suite/finder:latest',
    'insurance': 'ghcr.io/mullet156/dental-office-suite/insurance:latest',
    'lab': 'ghcr.io/mullet156/dental-office-suite/lab:latest',
    'tasks': 'ghcr.io/mullet156/dental-office-suite/tasks:latest',
    'hr': 'ghcr.io/mullet156/dental-office-suite/hr:latest',
  };
  for (const [n, img] of Object.entries(want)) assert.equal(cfg.services[n].image, img, n);
});

test('every part: host network, user 568, no published ports, restarts', { skip }, () => {
  for (const [n, s] of Object.entries(cfg.services)) {
    if (n === 'setup') continue;
    // The sign-up page alone is on its own network, published on the NAS's loopback only (#589).
    if (n !== 'hr-signup') assert.equal(s.network_mode, 'host', n);
    assert.equal(s.user, '568:568', n);
    if (n !== 'hr-signup') assert.ok(!s.ports || s.ports.length === 0, `${n} publishes ports`);
    assert.equal(s.restart, 'unless-stopped', n);
    assert.equal(s.depends_on['setup'].condition, 'service_completed_successfully', n);
  }
});

test('Dashboard: the port from the top, office network', { skip }, () => {
  const e = cfg.services['dashboard'].environment;
  assert.equal(e.PORT, '3443');
  assert.equal(e.HOST, '0.0.0.0');
  assert.equal(e.SETUP_CODE, '', 'blank: the Dashboard makes up a code per install');
});

test('data folder layout matches CONTRACT §10', { skip }, () => {
  const s = cfg.services;
  assert.equal(mount(s['gateway'], '/config').volume.subpath, 'gateway');
  assert.equal(mount(s['gateway'], '/module-settings').volume.subpath, 'module-settings');
  assert.equal(mount(s['dashboard'], '/config').volume.subpath, 'dashboard');
  assert.equal(mount(s['dashboard'], '/module-settings').volume.subpath, 'module-settings');
  // Both read the shared folder from where it's mounted (CONTRACT §8/§10, renamed 2026-11-30).
  assert.equal(s['dashboard'].environment.MODULE_SETTINGS_DIR, '/module-settings');
  assert.equal(s['gateway'].environment.TDC_MODULE_SETTINGS_DIR, '/module-settings');
  assert.ok(!mount(s['dashboard'], '/config').read_only);
  for (const [n, [id, port]] of Object.entries(MODULES)) {
    assert.equal(mount(s[n], '/config').volume.subpath, id, n);
    const shared = mount(s[n], '/config/shared');
    assert.equal(shared.volume.subpath, `module-settings/${id}`, n);
    assert.ok(!shared.read_only, `${n}'s runner must be able to write version.json there (CONTRACT §10, issue #83)`);
    // HR Portal also shares one small folder with its sign-up page (modules/hr/signup, #587).
    const extra = n === 'hr' ? ['hr-signup'] : [];
    assert.deepEqual(s[n].volumes.slice(2).map((v) => v.volume && v.volume.subpath), extra, `${n} must see only its own folders`);
    assert.equal(s[n].environment.PORT, port, n);
  }
  // The sign-up page faces the internet: it sees only its own small folder, nothing else.
  assert.deepEqual(s['hr-signup'].volumes.map((v) => v.volume && v.volume.subpath), ['hr-signup']);
  // Only the Dashboard and gateway see the whole modules folder; nobody but the gateway sees gateway/.
  for (const [n, sv] of Object.entries(s)) {
    if (n === 'setup') continue;
    for (const v of sv.volumes || []) {
      if (v.volume && v.volume.subpath === 'gateway') assert.equal(n, 'gateway');
      if (v.volume && v.volume.subpath === 'module-settings') assert.ok(['gateway', 'dashboard'].includes(n), n);
    }
  }
});

test('Cloudflare Tunnel only for the sign-up page: off, inside its network (#589, Ryan 2026-12-23)', { skip }, () => {
  const all = compose('--profile', 'forms');
  const users = Object.entries(all.services).filter(([, s]) => /cloudflared/.test(s.image || '')).map(([n]) => n);
  assert.deepEqual(users, ['forms-tunnel'], 'only forms-tunnel may run cloudflared');
  assert.ok(!cfg.services['forms-tunnel'], 'forms-tunnel must be off by default (profile)');
  const ft = all.services['forms-tunnel'];
  assert.equal(ft.network_mode, 'service:hr-signup', 'the tunnel must see only the sign-up page');
  assert.ok(!(ft.volumes || []).length, 'the tunnel gets no folders');
  assert.ok(!/^[A-Za-z0-9_=-]{40,}$/.test(ft.environment.TUNNEL_TOKEN), 'no real token in the file');
  const hs = cfg.services['hr-signup'];
  assert.notEqual(hs.network_mode, 'host', 'the sign-up page is not on the NAS network');
  assert.equal(hs.ports.length, 1);
  assert.equal(hs.ports[0].host_ip, '127.0.0.1');
});

test('AUTO_UPDATE is not set, so the Dashboard\'s Updates page decides (CONTRACT §10)', { skip }, () => {
  for (const [n, sv] of Object.entries(cfg.services)) {
    assert.ok(!sv.environment || sv.environment.AUTO_UPDATE === undefined, `${n} sets AUTO_UPDATE`);
  }
});

test('Treatment Planner (was Voice Charting): laid out like the other modules', { skip }, () => {
  assert.ok(!cfg.services['voice'], 'voice is planner now');
  const v = cfg.services['planner'];
  assert.equal(v.image, 'ghcr.io/mullet156/dental-office-suite/planner:latest');
  assert.equal(v.network_mode, 'host');
  assert.equal(v.user, '568:568');
  assert.equal(v.environment.PORT, '3103');
  assert.equal(v.volumes.length, 2);
  assert.equal(mount(v, '/config').volume.subpath, 'planner');
  const shared = mount(v, '/config/shared');
  assert.equal(shared.volume.subpath, 'module-settings/planner');
  assert.ok(!shared.read_only);
});

test('speech service: 127.0.0.1:3110, its own folders; setup moves voice folders and the mic models once', { skip }, () => {
  const v = cfg.services['speech'];
  assert.equal(v.network_mode, 'host');
  assert.equal(v.user, '568:568');
  assert.equal(v.environment.PORT, '3110');
  assert.equal(mount(v, '/config').volume.subpath, 'speech');
  assert.equal(mount(v, '/config/shared').volume.subpath, 'module-settings/speech');
  const setup = cfg.services['setup'].command.join('\n');
  assert.match(setup, /"voice planner" "module-settings\/voice module-settings\/planner"/);
  assert.match(setup, /mv planner\/data\/models speech\/data\/models/);
});

test('setup on an office that ran Voice Charting: its folders become planner, the mic models go to speech, nothing lost', { skip: skip || process.platform === 'win32' || process.getuid?.() !== 0 ? 'needs docker compose and root (Linux CI)' : false }, () => {
  const { execFileSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdc-setup-'));
  fs.mkdirSync(path.join(dir, 'voice', 'data', 'models'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'voice', 'data', 'history.json'), '[]');
  fs.writeFileSync(path.join(dir, 'voice', 'data', 'models', 'ggml-base.en-q5_1.bin'), 'model');
  fs.mkdirSync(path.join(dir, 'module-settings', 'voice'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'module-settings', 'voice', 'module.env'), 'MODULE_SECRET=made-up\n');
  // compose writes $ as $$; the shell gets one $.
  const script = cfg.services['setup'].command.join('\n').replace(/\$\$/g, '$').replace('cd /data', `cd ${dir}`);
  execFileSync('/bin/sh', ['-c', script]);
  execFileSync('/bin/sh', ['-c', script]); // twice: the second run changes nothing
  assert.ok(!fs.existsSync(path.join(dir, 'voice')));
  assert.equal(fs.readFileSync(path.join(dir, 'planner', 'data', 'history.json'), 'utf8'), '[]');
  assert.equal(fs.readFileSync(path.join(dir, 'module-settings', 'planner', 'module.env'), 'utf8'), 'MODULE_SECRET=made-up\n');
  assert.equal(fs.readFileSync(path.join(dir, 'speech', 'data', 'models', 'ggml-base.en-q5_1.bin'), 'utf8'), 'model');
  assert.ok(fs.existsSync(path.join(dir, 'module-settings', 'speech')));
});

test('demo or real is detected, never set: no TDC_STAGE or TDC_DEMO_ONLY in the office file (CONTRACT §1)', { skip }, () => {
  for (const [n, sv] of Object.entries(cfg.services)) {
    const e = sv.environment || {};
    assert.equal(e.TDC_STAGE, undefined, `${n} still sets the retired TDC_STAGE`);
    assert.equal(e.TDC_DEMO_ONLY, undefined, `${n} sets TDC_DEMO_ONLY, which would refuse the practice's real Open Dental`);
  }
});

test('demo Open Dental: this machine only, its own folder, nothing else', { skip }, () => {
  const d = cfg.services['opendental-demo'];
  assert.equal(d.environment.HOST, '127.0.0.1', 'the demo must never listen on the office network');
  assert.equal(d.environment.PORT, '30223');
  assert.equal(d.volumes.length, 1);
  assert.equal(mount(d, '/config').volume.subpath, 'opendental-demo');
});

test("Treatment Planner, Insurance and the Daysheet may write to any patient, set in the file so an image default can't take it back", { skip }, () => {
  for (const n of ['planner', 'insurance', 'daysheet']) assert.equal(cfg.services[n].environment.WRITE_PATNUMS, 'all', n);
});
