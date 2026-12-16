'use strict';
// The speech service: switch the model, transcribe, test clip, and the saved choice comes back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createWhisper } = require('../lib/engine');
const { createService } = require('../lib/service');

const BIN = path.join(__dirname, '..', 'fixtures', 'fake-whisper-server.js');
const MODEL = Buffer.from('made-up speech model');
const MODELS = { fast: { file: 'fast.bin', sha256: crypto.createHash('sha256').update(MODEL).digest('hex'), mb: 1, label: 'Fast' }, accurate: { file: 'acc.bin', sha256: 'f'.repeat(64), mb: 1, label: 'Accurate' } };
const modelFetch = (u, init) => (String(u).startsWith('https://') ? Promise.resolve(new Response(MODEL, { status: 200, headers: { 'content-length': String(MODEL.length) } })) : fetch(u, init));
function wav(seconds = 1) {
  const n = 16000 * seconds; const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}
let port = 21000 + Math.floor(Math.random() * 20000);

async function start(t, dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-'))) {
  const logs = [];
  const engine = createWhisper({ dir: path.join(dataDir, 'models'), bin: process.execPath, binArgs: [BIN], port: port++, threads: 2, fetch: modelFetch, models: MODELS });
  const service = createService({ engine, dataDir, version: '0.1.0', log: (l) => logs.push(l) });
  const server = await service.listen(0);
  t.after(() => { engine.stop(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const ready = async (want = 'ready') => { for (let i = 0; i < 100; i++) { const h = await (await fetch(`${base}/health`)).json(); if (h.status === want || h.status === 'error') return h; await new Promise((r) => setTimeout(r, 100)); } throw new Error('never ready'); };
  return { base, ready, logs, dataDir, service };
}

test('off at first; /model fast downloads and starts; /transcribe turns WAV into text; nothing kept or logged', async (t) => {
  const { base, ready, logs, dataDir } = await start(t);
  const h0 = await (await fetch(`${base}/health`)).json();
  assert.equal(h0.ok, true);
  assert.equal(h0.status, 'off');
  const r = await fetch(`${base}/model`, { method: 'POST', body: JSON.stringify({ choice: 'fast', threads: 2 }) });
  assert.equal(r.status, 202);
  const h = await ready();
  assert.equal(h.status, 'ready', h.error);
  const out = await (await fetch(`${base}/transcribe`, { method: 'POST', body: wav(), headers: { 'content-type': 'audio/wav', 'x-prompt': encodeURIComponent('CEREC, zirconia') } })).json();
  assert.equal(out.text, 'Crown on thirty, phase two.');
  assert.equal((await fetch(`${base}/transcribe`, { method: 'POST', body: 'not audio' })).status, 400);
  assert.ok(!logs.join('\n').includes('Crown'), 'the text is never logged');
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'models')), ['fast.bin'], 'only the model is on disk');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')), { choice: 'fast', threads: 2 });
});

test('a bad choice is refused; a model failing its check shows the reason', async (t) => {
  const { base, ready } = await start(t);
  assert.equal((await fetch(`${base}/model`, { method: 'POST', body: JSON.stringify({ choice: 'loud' }) })).status, 400);
  assert.equal((await fetch(`${base}/model`, { method: 'POST', body: 'nope' })).status, 400);
  await fetch(`${base}/model`, { method: 'POST', body: JSON.stringify({ choice: 'accurate' }) });
  const h = await ready();
  assert.equal(h.status, 'error');
  assert.match(h.error, /failed its check/);
  assert.equal((await fetch(`${base}/transcribe`, { method: 'POST', body: wav() })).status, 503);
});

test('after a restart the saved choice comes back on its own', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-'));
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ choice: 'fast', threads: 2 }));
  const { ready, service } = await start(t, dataDir);
  service.resume();
  assert.equal((await ready()).status, 'ready');
});

test('the runner looks for speech-v releases in dental-office-suite and checks port 3110', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'runner.js'), 'utf8');
  assert.match(src, /'speech-v'/);
  assert.match(src, /env\.PORT \|\| 3110/);
  assert.equal(require('../lib/runner').TAR_PREFIX, 'speech');
});

test('the runner finds its newest release from its tags, whatever the suite has (2026-12-15)', async () => {
  const { partReleases } = require('../lib/runner');
  const asked = [];
  const fake = async (url) => {
    asked.push(url);
    if (url.includes('/git/matching-refs/tags/speech-v')) return { ok: true, status: 200, json: async () => ['0.1.0', '0.9.0', '0.10.0', '0.11.0'].map((v) => ({ ref: `refs/tags/speech-v${v}` })) };
    if (url.endsWith('/releases/tags/speech-v0.11.0')) return { ok: true, status: 200, json: async () => ({ tag_name: 'speech-v0.11.0', prerelease: true }) };
    if (url.endsWith('/releases/tags/speech-v0.10.0')) return { ok: true, status: 200, json: async () => ({ tag_name: 'speech-v0.10.0', assets: [] }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const f = partReleases(fake, 'https://api.github.com', 'MULLET156/dental-office-suite', 'speech-v');
  const res = await f('https://api.github.com/repos/MULLET156/dental-office-suite/releases/latest', {});
  assert.equal(res.status, 200);
  assert.equal((await res.json()).tag_name, 'v0.10.0', '0.10 beats 0.9; the 0.11 pre-release is skipped');
  assert.equal(asked.filter((u) => u.startsWith('https://api.github.com')).length, 3);
});

test('the runner finds updates on github.com without the API, so the office never runs out of API calls (2026-12-16)', async () => {
  const { partReleases } = require('../lib/runner');
  const asked = [];
  const refs = ['0.1.0', '0.9.0', '0.10.0', '0.11.0'].map((v) => `0000 refs/tags/speech-v${v}\n0000 refs/tags/speech-v${v}^{}\n`).join('') + '0000 refs/tags/notes-v9.9.9\n';
  const page = (tag, built) => (built ? `<a href="/MULLET156/dental-office-suite/releases/download/${tag}/speech-${tag.slice(8)}.tar.gz">x</a><a href="/MULLET156/dental-office-suite/releases/download/${tag}/SHA256SUMS">y</a>` : '<p>No assets</p>');
  const fake = async (url) => {
    asked.push(url);
    if (url.startsWith('https://api.github.com')) return { ok: false, status: 403, json: async () => ({ message: 'API rate limit exceeded' }) };
    if (url.endsWith('.git/info/refs?service=git-upload-pack')) return { ok: true, status: 200, text: async () => refs };
    if (url.endsWith('/releases/expanded_assets/speech-v0.11.0')) return { ok: true, status: 200, text: async () => page('speech-v0.11.0', false) };
    if (url.endsWith('/releases/expanded_assets/speech-v0.10.0')) return { ok: true, status: 200, text: async () => page('speech-v0.10.0', true) };
    if (url.endsWith('/releases/expanded_assets/speech-v0.9.0')) return { ok: true, status: 200, text: async () => page('speech-v0.9.0', true) };
    return { ok: false, status: 404, text: async () => '' };
  };
  const f = partReleases(fake, 'https://api.github.com', 'MULLET156/dental-office-suite', 'speech-v');
  const res = await f('https://api.github.com/repos/MULLET156/dental-office-suite/releases/latest', {});
  assert.equal(res.status, 200);
  const rel = await res.json();
  assert.equal(rel.tag_name, 'v0.10.0', '0.11 is still being built (no downloads), so 0.10');
  assert.deepEqual(rel.assets.map((a) => a.name).sort(), ['SHA256SUMS', 'speech-0.10.0.tar.gz']);
  assert.equal(rel.assets.find((a) => a.name === 'SHA256SUMS').browser_download_url, 'https://github.com/MULLET156/dental-office-suite/releases/download/speech-v0.10.0/SHA256SUMS');
  assert.ok(!asked.some((u) => u.startsWith('https://api.github.com')), 'no API call at all');
  const pinned = await f('https://api.github.com/repos/MULLET156/dental-office-suite/releases/tags/v0.9.0', {});
  assert.equal((await pinned.json()).tag_name, 'v0.9.0', 'a pinned version or roll-back also works without the API');
});
